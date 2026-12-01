import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  NotFoundException,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcryptjs";
import * as crypto from "crypto";
import { Prisma } from "@prisma/client";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit-logs/audit-logs.service";
import { MailService } from "../mail/mail.service";
import { MAIL_EVENTS } from "../mail/mail.events";
import { NotificationsService } from "../notifications/notifications.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";
import { MemberRegisterDto } from "./dto/member-register.dto";
import { VerifyMemberRegisterDto } from "./dto/verify-member-register.dto";
import { PartnerRegisterDto } from "./dto/partner-register.dto";
import { uniqueReferralCode } from "../../common/utils/referral-code";
import { assertBranchInScope } from "../../common/utils/partner-scope";
import type { GoogleProfile } from "./google.strategy";
import { UserRole, UserStatus } from "../../common/constants/db-enums";
import { CreateStaffAccountDto } from "../users/dto/create-staff-account.dto";

/** Thời hạn của mã xác minh email (phút) */
const VERIFY_CODE_TTL_MINUTES = 10;
/** Khoảng nghỉ tối thiểu giữa 2 lần gửi mã (giây) — chống spam, đã có @Throttle bổ sung */
const RESEND_COOLDOWN_SECONDS = 60;
/** Số lần nhập sai tối đa trước khi xoá yêu cầu và bắt xin mã mới */
const MAX_CODE_ATTEMPTS = 5;
/** Giữ lại yêu cầu đã hết hạn thêm bao lâu thì dọn (giờ) — dọn mỗi lần có yêu cầu mới */
const EXPIRED_CLEANUP_GRACE_HOURS = 6;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private auditService: AuditService,
    private mailService: MailService,
    private eventEmitter: EventEmitter2,
    private notificationsService: NotificationsService,
  ) {}

  async validateUser(email: string, pass: string): Promise<any> {
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return null;
    }

    const isMatch = await bcrypt.compare(pass, user.passwordHash);
    if (!isMatch) {
      return null;
    }

    const { passwordHash, ...result } = user;
    return result;
  }

  async login(loginDto: LoginDto, ip?: string) {
    const user = await this.validateUser(loginDto.email, loginDto.password);
    if (!user) {
      throw new UnauthorizedException("Email hoặc mật khẩu không chính xác");
    }

    if (user.status !== "ACTIVE") {
      throw new UnauthorizedException("Tài khoản của bạn đã bị vô hiệu hóa");
    }

    const payload = { sub: user.id, email: user.email, role: user.role };
    const accessToken = this.jwtService.sign(payload);

    // If the user is linked to a member profile, attach its id
    let memberId: string | null = null;
    if (user.role === "MEMBER") {
      const member = await this.prisma.member.findUnique({
        where: { userId: user.id },
        select: { id: true, code: true },
      });
      if (member) memberId = member.id;
    }

    // Nhật ký hoạt động: đăng nhập thành công
    await this.auditService.log({
      userId: user.id,
      action: "AUTH_LOGIN",
      entity: "Auth",
      entityId: user.id,
      metadata: { email: user.email, role: user.role },
      ip,
    });

    return {
      message: "Đăng nhập thành công",
      accessToken,
      memberId,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        avatarUrl: user.avatarUrl,
        // Nhân viên của phòng gym đối tác (không phải chủ) — frontend ẩn mục quản lý nhân viên
        partnerStaff: user.role === UserRole.PARTNER && Boolean(user.ownerPartnerId),
        // Chức vụ nhân viên đối tác — hiển thị cạnh vai trò trên header
        jobTitle: user.jobTitle ?? null,
        // Tài khoản cấp mật khẩu tạm (PT, đối tác, nhân viên) — frontend bắt đổi ngay
        mustChangePassword: user.mustChangePassword,
      },
    };
  }

  // ==============================================================
  //  ĐĂNG KÝ HỘI VIÊN TỰ PHỤC VỤ — 2 BƯỚC, XÁC MINH EMAIL
  // ==============================================================

  /**
   * Bước 1 — nhận thông tin đăng ký, lưu tạm và gửi mã 6 số về email của hội viên.
   *
   * CHƯA tạo User/Member: dữ liệu nằm ở bảng `EmailVerification` cho tới khi bước 2
   * xác minh thành công. Nhờ vậy:
   *   - hệ thống chứng minh được hội viên thực sự sở hữu email đó;
   *   - email bị người khác nhập "để đụng" vẫn có thể đăng ký lại bình thường;
   *   - không sinh tài khoản rác trong bảng User.
   *
   * Nếu gửi email lỗi (SMTP sai, mạng chặn) thì xoá luôn yêu cầu và ném lỗi —
   * không để lại trạng thái nửa vời.
   */
  async requestMemberRegistrationCode(dto: MemberRegisterDto, ip?: string) {
    const email = this.normalizeEmail(dto.email);
    await this.assertEmailAvailable(email);
    await this.assertPhoneAvailable(dto.phone?.trim() ?? "");

    // Kiểm tra sớm mã giới thiệu (nếu có) để báo lỗi ngay ở bước 1
    const refCodeStep1 = dto.referralCode?.trim().toUpperCase();
    if (refCodeStep1) {
      const referrerStep1 = await this.prisma.member.findUnique({
        where: { referralCode: refCodeStep1 },
        select: { id: true },
      });
      if (!referrerStep1) {
        throw new BadRequestException(
          "Mã giới thiệu không tồn tại. Bỏ trống nếu bạn không có mã.",
        );
      }
    }

    // Dọn yêu cầu cũ đã hết hạn từ lâu (nếu không bảng sẽ phình vô hạn)
    await this.prisma.emailVerification.deleteMany({
      where: {
        expiresAt: {
          lt: new Date(Date.now() - EXPIRED_CLEANUP_GRACE_HOURS * 3600_000),
        },
      },
    });

    const code = this.generateCode();
    const [codeHash, passwordHash] = await Promise.all([
      bcrypt.hash(code, 10),
      bcrypt.hash(dto.password, 10),
    ]);
    const expiresAt = this.codeExpiry();

    // Ghi đè yêu cầu đang chờ của email này (nếu có) — mỗi email chỉ nên có
    // đúng một mã còn hiệu lực, tránh tồn đọng nhiều bản ghi cùng lúc.
    await this.prisma.emailVerification.deleteMany({ where: { email } });
    await this.prisma.emailVerification.create({
      data: {
        email,
        fullName: dto.fullName.trim(),
        phone: dto.phone.trim(),
        passwordHash,
        codeHash,
        gender: dto.gender || "MALE",
        dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
        address: dto.address?.trim() || null,
        emergencyContact: dto.emergencyContact?.trim() || null,
        expiresAt,
      },
    });

    try {
      await this.mailService.sendMemberVerificationCode({
        email,
        fullName: dto.fullName,
        code,
        expiresInMinutes: VERIFY_CODE_TTL_MINUTES,
      });
    } catch (e) {
      // Không gửi được mã thì không giữ yêu cầu — người dùng phải đăng ký lại từ đầu
      await this.prisma.emailVerification.deleteMany({ where: { email } });
      this.logger.warn(
        `Gửi mã xác minh thất bại cho ${email}: ${e instanceof Error ? e.message : e}`,
      );
      throw e;
    }

    await this.auditService.log({
      action: "MEMBER_REGISTER_CODE_SENT",
      entity: "EmailVerification",
      metadata: { email, expiresAt: expiresAt.toISOString() },
      ip,
    });

    return {
      message: "Mã xác minh đã được gửi về email của bạn",
      email,
      expiresInSeconds: VERIFY_CODE_TTL_MINUTES * 60,
      resendAfterSeconds: RESEND_COOLDOWN_SECONDS,
    };
  }

  /**
   * Gửi lại mã xác minh cho yêu cầu đăng ký đang chờ — hội viên không cần nhập lại
   * mật khẩu. Mã cũ mất hiệu lực ngay khi mã mới được sinh.
   */
  async resendMemberVerificationCode(emailInput: string, ip?: string) {
    const email = this.normalizeEmail(emailInput);
    const pending = await this.prisma.emailVerification.findFirst({
      where: { email },
    });

    if (!pending) {
      throw new NotFoundException(
        "Không tìm thấy yêu cầu đăng ký đang chờ. Vui lòng điền lại thông tin để nhận mã mới.",
      );
    }

    const waitedSeconds = Math.floor(
      (Date.now() - pending.lastSentAt.getTime()) / 1000,
    );
    if (waitedSeconds < RESEND_COOLDOWN_SECONDS) {
      throw new HttpException(
        `Vui lòng chờ ${RESEND_COOLDOWN_SECONDS - waitedSeconds} giây nữa rồi gửi lại mã.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const code = this.generateCode();
    const codeHash = await bcrypt.hash(code, 10);
    const expiresAt = this.codeExpiry();

    await this.prisma.emailVerification.update({
      where: { id: pending.id },
      data: { codeHash, expiresAt, lastSentAt: new Date(), attempts: 0 },
    });

    try {
      await this.mailService.sendMemberVerificationCode({
        email,
        fullName: pending.fullName,
        code,
        expiresInMinutes: VERIFY_CODE_TTL_MINUTES,
      });
    } catch (e) {
      this.logger.warn(
        `Gửi lại mã xác minh thất bại cho ${email}: ${e instanceof Error ? e.message : e}`,
      );
      throw e;
    }

    await this.auditService.log({
      action: "MEMBER_REGISTER_CODE_RESENT",
      entity: "EmailVerification",
      metadata: { email },
      ip,
    });

    return {
      message: "Đã gửi lại mã xác minh mới",
      email,
      expiresInSeconds: VERIFY_CODE_TTL_MINUTES * 60,
      resendAfterSeconds: RESEND_COOLDOWN_SECONDS,
    };
  }

  /**
   * Bước 2 — kiểm tra mã 6 số, nếu đúng thì tạo User (role MEMBER) + hồ sơ Member
   * + thông báo chào mừng, rồi xoá yêu cầu đăng ký.
   *
   * Quy tắc bảo mật:
   *   - mã chỉ lưu dạng bcrypt hash, so khớp bằng `bcrypt.compare` (timing-safe);
   *   - sai quá MAX_CODE_ATTEMPTS lần → xoá yêu cầu, buộc xin mã mới;
   *   - hết hạn → xoá yêu cầu;
   *   - kiểm tra lại email còn trống ngay trước lúc tạo (tránh đua điều kiện).
   */
  async confirmMemberRegistration(dto: VerifyMemberRegisterDto, ip?: string) {
    const email = this.normalizeEmail(dto.email);
    const pending = await this.prisma.emailVerification.findFirst({
      where: { email },
    });

    if (!pending) {
      throw new BadRequestException(
        "Không tìm thấy yêu cầu đăng ký đang chờ. Vui lòng đăng ký lại để nhận mã xác minh.",
      );
    }

    if (pending.expiresAt.getTime() < Date.now()) {
      await this.prisma.emailVerification.delete({ where: { id: pending.id } });
      throw new BadRequestException(
        "Mã xác minh đã hết hạn. Vui lòng đăng ký lại để nhận mã mới.",
      );
    }

    if (pending.attempts >= MAX_CODE_ATTEMPTS) {
      await this.prisma.emailVerification.delete({ where: { id: pending.id } });
      throw new BadRequestException(
        "Bạn đã nhập sai mã quá nhiều lần. Vui lòng đăng ký lại để nhận mã xác minh mới.",
      );
    }

    const isMatch = await bcrypt.compare(dto.code, pending.codeHash);
    if (!isMatch) {
      const attempts = pending.attempts + 1;
      await this.prisma.emailVerification.update({
        where: { id: pending.id },
        data: { attempts },
      });

      const remaining = MAX_CODE_ATTEMPTS - attempts;
      await this.auditService.log({
        action: "MEMBER_REGISTER_CODE_INVALID",
        entity: "EmailVerification",
        entityId: pending.id,
        metadata: { email, attempts, remaining },
        ip,
      });

      throw new BadRequestException(
        remaining > 0
          ? `Mã xác minh không đúng. Bạn còn ${remaining} lần thử.`
          : "Mã xác minh không đúng. Bạn đã hết lượt thử, vui lòng đăng ký lại.",
      );
    }

    // Email có thể đã bị dùng trong lúc chờ mã (đăng ký ở tab khác / bằng tài khoản cũ)
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      await this.prisma.emailVerification.delete({ where: { id: pending.id } });
      throw new ConflictException("Email này đã được sử dụng");
    }

    // Tương tự, số điện thoại có thể bị người khác đăng ký trong lúc chờ mã
    const phoneTaken = await this.prisma.user.findUnique({
      where: { phone: pending.phone },
      select: { id: true, fullName: true },
    });
    if (phoneTaken) {
      await this.prisma.emailVerification.delete({ where: { id: pending.id } });
      throw new ConflictException(
        `Số điện thoại này đã được dùng cho tài khoản "${phoneTaken.fullName}". Mỗi số điện thoại chỉ được đăng ký 1 hội viên.`,
      );
    }

    // Mã giới thiệu: kiểm tra lại ở bước xác nhận (trước khi tạo thật)
    const refCode = dto.referralCode?.trim().toUpperCase() || null;
    let referrer: { id: string; fullName: string } | null = null;
    if (refCode) {
      referrer = await this.prisma.member.findUnique({
        where: { referralCode: refCode },
        select: { id: true, fullName: true },
      });
      if (!referrer) {
        throw new BadRequestException(
          "Mã giới thiệu không tồn tại. Bỏ trống nếu bạn không có mã.",
        );
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash: pending.passwordHash,
          fullName: pending.fullName,
          phone: pending.phone,
          role: UserRole.MEMBER,
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          role: true,
          status: true,
          createdAt: true,
        },
      });

      const member = await tx.member.create({
        data: {
          userId: user.id,
          code: await this.nextMemberCode(tx),
          fullName: pending.fullName,
          email,
          phone: pending.phone,
          gender: pending.gender,
          dateOfBirth: pending.dateOfBirth,
          address: pending.address,
          emergencyContact: pending.emergencyContact,
          referralCode: await uniqueReferralCode(tx),
          referredById: referrer?.id ?? null,
        },
        select: {
          id: true,
          code: true,
          fullName: true,
          email: true,
          phone: true,
          status: true,
        },
      });

      // Báo cho người giới thiệu biết có người dùng mã của mình
      if (referrer) {
        await tx.notification.create({
          data: {
            memberId: referrer.id,
            title: "Có người dùng mã giới thiệu của bạn!",
            content: `${pending.fullName} đã đăng ký hội viên bằng mã ${refCode}. Khi họ kích hoạt gói tập đầu tiên, bạn được cộng thêm 7 ngày tập.`,
            type: "SYSTEM",
            link: "/member/referral",
          },
        });
      }

      await tx.notification.create({
        data: {
          memberId: member.id,
          title: "Chào mừng bạn đến với GymMaster Pro 💪",
          content: `Xin chào ${pending.fullName}! Tài khoản hội viên của bạn đã được xác minh email và tạo thành công. Hãy chọn một gói tập phù hợp để bắt đầu hành trình fitness của mình.`,
          type: "SYSTEM",
          link: "/member/membership",
        },
      });

      // Đã xác minh xong — không giữ lại mật khẩu/mã trong bảng chờ
      await tx.emailVerification.delete({ where: { id: pending.id } });

      return { user, member };
    });

    await this.auditService.log({
      userId: result.user.id,
      action: "MEMBER_REGISTER",
      entity: "Member",
      entityId: result.member.id,
      metadata: {
        email: result.user.email,
        memberCode: result.member.code,
        emailVerified: true,
      },
      ip,
    });

    // Email chào mừng (Nhóm B — nền): phát event KHÔNG await, MailListener xử lý.
    // Đăng ký đã thành công ở bước này — email fail không được ảnh hưởng kết quả.
    this.eventEmitter.emit(MAIL_EVENTS.MEMBER_REGISTERED, {
      userId: result.user.id,
      email: result.user.email,
      fullName: result.user.fullName,
      memberCode: result.member.code,
    });

    // Báo tổ quản trị: có hội viên mới đăng ký (chuông admin)
    await this.notificationsService.notifyAdmins({
      type: "SYSTEM",
      title: "Hội viên mới đã đăng ký 🙌",
      content: `${result.member.fullName} (${result.member.code}) vừa xác minh email và tạo tài khoản — ${result.user.email}.`,
      link: `/admin/members/${result.member.id}`,
      referenceType: "MEMBER_REGISTERED",
      referenceId: result.member.id,
    });

    return {
      message: "Tạo tài khoản hội viên thành công",
      user: result.user,
      member: result.member,
    };
  }

  // ---- Tiện ích riêng cho luồng đăng ký hội viên ----

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  /** Mã 6 chữ số sinh bằng crypto (Number.random không đủ đồng nhất cho mã bảo mật) */
  private generateCode(): string {
    return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  }

  private codeExpiry(): Date {
    return new Date(Date.now() + VERIFY_CODE_TTL_MINUTES * 60_000);
  }

  private async assertEmailAvailable(email: string): Promise<void> {
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException("Email này đã được sử dụng");
    }
  }

  /**
   * Chặn trùng số điện thoại — 1 số chỉ 1 tài khoản (khớp ràng buộc @unique
   * trên User.phone). Số điện thoại là định danh liên hệ để gửi thông báo /
   * khôi phục tài khoản, nên 2 hội viên dùng chung 1 số sẽ gây nhầm lẫn.
   */
  private async assertPhoneAvailable(phone: string): Promise<void> {
    if (!phone) return;
    const owner = await this.prisma.user.findUnique({
      where: { phone },
      select: { id: true, fullName: true },
    });
    if (owner) {
      throw new ConflictException(
        `Số điện thoại này đã được dùng cho tài khoản "${owner.fullName}". Mỗi số điện thoại chỉ được đăng ký 1 hội viên.`,
      );
    }
  }

  async createStaffAccount(
    dto: CreateStaffAccountDto,
    actorId: string,
    ownerPartnerId: string | null = null,
  ) {
    const email = this.normalizeEmail(dto.email);
    const phone = dto.phone?.trim() || null;
    const duplicate = await this.prisma.user.findFirst({
      where: {
        OR: [{ email }, ...(phone ? [{ phone }] : [])],
      },
      select: { email: true, phone: true },
    });
    if (duplicate) {
      throw new ConflictException(
        duplicate.email === email
          ? "Email này đã được sử dụng"
          : "Số điện thoại này đã được sử dụng",
      );
    }

    // Nhân viên đối tác: gắn cơ sở làm việc (kiểm tra thuộc doanh nghiệp). Bỏ trống = quản lý chung.
    const branchId = ownerPartnerId
      ? ((await assertBranchInScope(this.prisma, ownerPartnerId, dto.branchId ?? null)) ?? null)
      : null;

    // Chủ đặt mật khẩu ngay → đăng nhập được luôn, không gửi email.
    // Không đặt → sinh mật khẩu tạm, gửi email, bắt đổi ở lần đăng nhập đầu (nhân viên đối tác).
    const ownPassword = dto.password?.trim() ? dto.password : null;
    const temporaryPassword = ownPassword ?? crypto.randomBytes(18).toString("base64url");
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);
    const fullName = dto.fullName?.trim() || email.split("@")[0];
    const staff = await this.prisma
      .$transaction(async (tx) => {
        return tx.user.create({
          data: {
            email,
            fullName,
            phone,
            passwordHash,
            // Nhân viên của phòng gym đối tác dùng vai trò PARTNER, gắn với đối tác chủ quản
            role: ownerPartnerId ? UserRole.PARTNER : UserRole.STAFF,
            ownerPartnerId,
            branchId,
            jobTitle: ownerPartnerId ? dto.jobTitle?.trim() || null : null,
            status: "ACTIVE",
            provider: "LOCAL",
            // Nhân viên đối tác nhận mật khẩu tạm qua email → đổi ở lần đăng nhập đầu
            mustChangePassword: Boolean(ownerPartnerId) && !ownPassword,
          },
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
            role: true,
            status: true,
          },
        });
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          throw new ConflictException(
            "Email hoặc số điện thoại này đã được sử dụng",
          );
        }
        throw error;
      });

    if (!ownPassword) {
      try {
        await this.mailService.sendStaffAccountInvite({
          email,
          fullName: staff.fullName,
          temporaryPassword,
        });
      } catch (error) {
        await this.prisma.user.delete({ where: { id: staff.id } });
        throw error;
      }
    }

    await this.auditService.log({
      userId: actorId,
      action: "USER_CREATE",
      entity: "User",
      entityId: staff.id,
      metadata: {
        email,
        role: ownerPartnerId ? UserRole.PARTNER : UserRole.STAFF,
        ownerPartnerId,
      },
    });

    return {
      message: ownPassword
        ? "Đã tạo tài khoản nhân viên. Nhân viên đăng nhập bằng email và mật khẩu vừa đặt."
        : "Đã tạo tài khoản nhân viên và gửi mật khẩu tạm thời qua email.",
      user: staff,
    };
  }

  /** Sinh mã hội viên dạng MEM-0001, bỏ qua mã đã tồn tại (không đụng khi xoá hội viên) */
  private async nextMemberCode(tx: Prisma.TransactionClient): Promise<string> {
    const count = await tx.member.count();
    for (let i = 1; i <= 500; i++) {
      const code = `MEM-${String(count + i).padStart(4, "0")}`;
      const exists = await tx.member.findUnique({
        where: { code },
        select: { id: true },
      });
      if (!exists) return code;
    }
    return `MEM-${Date.now().toString().slice(-8)}`;
  }

  // ==============================================================
  //  QUÊN MẬT KHẨU — 2 BƯỚC QUA EMAIL (tái dùng hạ tầng SMTP Kỳ 12)
  // ==============================================================

  /**
   * Bước 1 — gửi mã 6 số về email đã đăng ký.
   * Cố ý trả cùng thông điệp dù email tồn tại hay không để chống dò tài khoản,
   * nhưng vẫn chỉ gửi mail khi user thật sự tồn tại.
   */
  async requestPasswordReset(emailInput: string, ip?: string) {
    const email = this.normalizeEmail(emailInput);
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, fullName: true },
    });

    if (user) {
      const pending = await this.prisma.passwordReset.findFirst({
        where: { email },
      });
      if (pending) {
        const waited = Math.floor(
          (Date.now() - pending.lastSentAt.getTime()) / 1000,
        );
        if (waited < RESEND_COOLDOWN_SECONDS) {
          throw new HttpException(
            `Vui lòng chờ ${RESEND_COOLDOWN_SECONDS - waited} giây nữa rồi gửi lại mã.`,
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }

      const code = this.generateCode();
      const codeHash = await bcrypt.hash(code, 10);
      const expiresAt = this.codeExpiry();

      await this.prisma.passwordReset.deleteMany({ where: { email } });
      await this.prisma.passwordReset.create({
        data: { email, codeHash, expiresAt },
      });

      try {
        await this.mailService.sendPasswordResetCode({
          email,
          fullName: user.fullName,
          code,
          expiresInMinutes: VERIFY_CODE_TTL_MINUTES,
        });
      } catch (e) {
        await this.prisma.passwordReset.deleteMany({ where: { email } });
        this.logger.warn(
          `Gửi mã đặt lại mật khẩu thất bại cho ${email}: ${e instanceof Error ? e.message : e}`,
        );
        throw e;
      }

      await this.auditService.log({
        userId: user.id,
        action: "PASSWORD_RESET_REQUEST",
        entity: "Auth",
        entityId: user.id,
        metadata: { email },
        ip,
      });
    }

    return {
      message:
        "Nếu email này đã đăng ký tài khoản, mã đặt lại mật khẩu đã được gửi về hộp thư của bạn",
      email,
      expiresInSeconds: VERIFY_CODE_TTL_MINUTES * 60,
      resendAfterSeconds: RESEND_COOLDOWN_SECONDS,
    };
  }

  /**
   * Bước 2 — nhập mã 6 số + mật khẩu mới. Sai quá 5 lần hoặc hết hạn thì
   * xoá yêu cầu, buộc xin mã mới.
   */
  async resetPassword(
    emailInput: string,
    code: string,
    newPassword: string,
    ip?: string,
  ) {
    const email = this.normalizeEmail(emailInput);
    const pending = await this.prisma.passwordReset.findFirst({
      where: { email },
    });

    if (!pending) {
      throw new BadRequestException(
        "Không tìm thấy yêu cầu đặt lại mật khẩu. Vui lòng gửi mã mới.",
      );
    }

    if (pending.expiresAt.getTime() < Date.now()) {
      await this.prisma.passwordReset.delete({ where: { id: pending.id } });
      throw new BadRequestException(
        "Mã đặt lại mật khẩu đã hết hạn. Vui lòng gửi mã mới.",
      );
    }

    if (pending.attempts >= MAX_CODE_ATTEMPTS) {
      await this.prisma.passwordReset.delete({ where: { id: pending.id } });
      throw new BadRequestException(
        "Bạn đã nhập sai mã quá nhiều lần. Vui lòng gửi mã mới.",
      );
    }

    const isMatch = await bcrypt.compare(code, pending.codeHash);
    if (!isMatch) {
      const attempts = pending.attempts + 1;
      await this.prisma.passwordReset.update({
        where: { id: pending.id },
        data: { attempts },
      });
      const remaining = MAX_CODE_ATTEMPTS - attempts;
      throw new BadRequestException(
        remaining > 0
          ? `Mã đặt lại mật khẩu không đúng. Bạn còn ${remaining} lần thử.`
          : "Mã đặt lại mật khẩu không đúng. Bạn đã hết lượt thử, vui lòng gửi mã mới.",
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (!user) {
      await this.prisma.passwordReset.delete({ where: { id: pending.id } });
      throw new BadRequestException("Tài khoản không còn tồn tại.");
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
      }),
      this.prisma.passwordReset.delete({ where: { id: pending.id } }),
    ]);

    await this.auditService.log({
      userId: user.id,
      action: "PASSWORD_RESET_SUCCESS",
      entity: "Auth",
      entityId: user.id,
      metadata: { email },
      ip,
    });

    return {
      message:
        "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.",
    };
  }

  // ==============================================================
  //  ĐĂNG NHẬP BẰNG GOOGLE (OAuth 2.0)
  // ==============================================================

  /**
   * Đăng nhập / đăng ký bằng tài khoản Google.
   *
   * 3 trường hợp:
   *   1. Đã từng đăng nhập Google (khớp providerId) → đăng nhập thẳng.
   *   2. Email đã có tài khoản LOCAL (đăng ký mật khẩu trước đó) → liên kết
   *      provider Google vào tài khoản đó (email đã được Google xác minh nên an toàn).
   *   3. Email hoàn toàn mới → tạo User (role MEMBER) + hồ sơ Member + thông báo
   *      chào mừng, tương tự luồng verify email thành công.
   *
   * Trả về cùng shape với login() thường để frontend dùng chung saveSession().
   */
  async googleLogin(profile: GoogleProfile, ip?: string) {
    if (!profile.email) {
      throw new BadRequestException("Tài khoản Google không có địa chỉ email");
    }
    const email = this.normalizeEmail(profile.email);

    let user = await this.prisma.user.findUnique({ where: { email } });

    if (user && user.providerId && user.providerId !== profile.providerId) {
      throw new BadRequestException(
        "Email này đã liên kết với một tài khoản Google khác",
      );
    }

    if (!user) {
      user = await this.createMemberFromGoogle(email, profile);
    } else if (!user.providerId) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          provider: "GOOGLE",
          providerId: profile.providerId,
          avatarUrl: user.avatarUrl || profile.avatarUrl || null,
        },
      });
    }

    if (user.status !== "ACTIVE") {
      throw new UnauthorizedException("Tài khoản của bạn đã bị vô hiệu hóa");
    }

    const payload = { sub: user.id, email: user.email, role: user.role };
    const accessToken = this.jwtService.sign(payload);

    let memberId: string | null = null;
    if (user.role === "MEMBER") {
      const member = await this.prisma.member.findUnique({
        where: { userId: user.id },
        select: { id: true, code: true },
      });
      if (member) memberId = member.id;
    }

    await this.auditService.log({
      userId: user.id,
      action: "AUTH_LOGIN",
      entity: "Auth",
      entityId: user.id,
      metadata: { email: user.email, role: user.role, provider: "GOOGLE" },
      ip,
    });

    return {
      message: "Đăng nhập bằng Google thành công",
      accessToken,
      memberId,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        avatarUrl: user.avatarUrl,
        // Nhân viên của phòng gym đối tác (không phải chủ) — frontend ẩn mục quản lý nhân viên
        partnerStaff: user.role === UserRole.PARTNER && Boolean(user.ownerPartnerId),
        // Chức vụ nhân viên đối tác — hiển thị cạnh vai trò trên header
        jobTitle: user.jobTitle ?? null,
        // Tài khoản cấp mật khẩu tạm (PT, đối tác, nhân viên) — frontend bắt đổi ngay
        mustChangePassword: user.mustChangePassword,
      },
    };
  }

  /**
   * Tạo tài khoản hội viên từ profile Google (lần đầu đăng nhập).
   * Mật khẩu random bcrypt — tài khoản này đăng nhập bằng Google, không dùng mật khẩu.
   */
  private async createMemberFromGoogle(email: string, profile: GoogleProfile) {
    const passwordHash = await bcrypt.hash(
      crypto.randomBytes(32).toString("hex"),
      10,
    );

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName: profile.fullName,
          role: UserRole.MEMBER,
          avatarUrl: profile.avatarUrl || null,
          provider: "GOOGLE",
          providerId: profile.providerId,
        },
      });

      const member = await tx.member.create({
        data: {
          userId: created.id,
          code: await this.nextMemberCode(tx),
          fullName: profile.fullName,
          email,
          phone: `G-${profile.providerId.slice(0, 15)}`,
          referralCode: await uniqueReferralCode(tx),
        },
        select: { id: true, code: true },
      });

      await tx.notification.create({
        data: {
          memberId: member.id,
          title: "Chào mừng bạn đến với GymMaster Pro 💪",
          content: `Xin chào ${profile.fullName}! Tài khoản hội viên của bạn đã được tạo qua đăng nhập Google. Hãy chọn một gói tập phù hợp để bắt đầu hành trình fitness của mình.`,
          type: "SYSTEM",
          link: "/member/membership",
        },
      });

      return { user: created, member };
    });

    await this.auditService.log({
      userId: user.user.id,
      action: "MEMBER_REGISTER",
      entity: "Member",
      metadata: { email, provider: "GOOGLE", emailVerified: true },
    });

    // Báo tổ quản trị: hội viên mới đăng nhập Google (chuông admin)
    await this.notificationsService.notifyAdmins({
      type: "SYSTEM",
      title: "Hội viên mới đã đăng ký 🙌",
      content: `${profile.fullName} (${user.member.code}) vừa tạo tài khoản qua đăng nhập Google — ${email}.`,
      link: `/admin/members/${user.member.id}`,
      referenceType: "MEMBER_REGISTERED",
      referenceId: user.member.id,
    });

    return user.user;
  }

  /** Chỉ ADMIN gọi (xem AuthController.register) — actorId ghi vào audit log */
  async register(registerDto: RegisterDto, actorId?: string) {
    const existing = await this.prisma.user.findUnique({
      where: { email: registerDto.email },
    });

    if (existing) {
      throw new ConflictException("Email này đã được sử dụng");
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(registerDto.password, salt);

    const user = await this.prisma.user.create({
      data: {
        email: registerDto.email,
        passwordHash,
        fullName: registerDto.fullName,
        phone: registerDto.phone,
        role: (registerDto.role as UserRole) || UserRole.MEMBER,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        createdAt: true,
      },
    });

    await this.auditService.log({
      userId: actorId ?? user.id,
      action: "USER_CREATE",
      entity: "User",
      entityId: user.id,
      metadata: { email: user.email, role: user.role },
    });

    return {
      message: "Tạo tài khoản thành công",
      user,
    };
  }

  /**
   * Đăng ký đối tác phòng gym: tạo tài khoản User (role PARTNER) + hồ sơ Partner (PENDING).
   * Chủ phòng gym điền thông tin doanh nghiệp và tài khoản để đăng ký hợp tác; sau đó admin
   * duyệt trong /admin/partners. Tài khoản mới có status ACTIVE để có thể đăng nhập trước
   * khi được phê duyệt; Partner profile mang trạng thái PENDING.
   */
  async registerPartner(dto: PartnerRegisterDto, ip?: string) {
    const email = this.normalizeEmail(dto.email);
    const existing = await this.prisma.user.findUnique({
      where: { email },
    });
    if (existing) {
      throw new ConflictException("Email này đã được sử dụng");
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.password, salt);
    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName: dto.ownerName,
        phone: dto.phone,
        role: UserRole.PARTNER,
        status: UserStatus.ACTIVE,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        createdAt: true,
      },
    });

    const partner = await this.prisma.partner.create({
      data: {
        userId: user.id,
        businessName: dto.businessName,
        taxCode: dto.taxCode?.trim() || null,
        phone: dto.phone?.trim() || null,
        email: email,
        address: dto.address?.trim() || null,
        status: "PENDING",
      },
    });

    await this.auditService.log({
      userId: user.id,
      action: "PARTNER_REGISTER",
      entity: "Partner",
      entityId: partner.id,
      metadata: { email, businessName: dto.businessName },
      ip,
    });

    // Báo tổ quản trị để hồ sơ đối tác mới xuất hiện trong chuông thông báo.
    await this.notificationsService.notifyAdmins({
      type: "SYSTEM",
      title: "Có yêu cầu đăng ký đối tác mới",
      content: `${dto.businessName} — chủ doanh nghiệp ${dto.ownerName} vừa gửi hồ sơ đăng ký đối tác.`,
      link: `/admin/partners/${partner.id}`,
      referenceType: "PARTNER_REGISTERED",
      referenceId: partner.id,
    });

    return {
      message: "Đã gửi yêu cầu đăng ký đối tác phòng gym, chờ admin duyệt",
      partner: {
        id: partner.id,
        businessName: partner.businessName,
        status: partner.status,
      },
      user: { id: user.id, email: user.email, role: user.role },
    };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        status: true,
        avatarUrl: true,
        mustChangePassword: true,
        trainer: {
          select: {
            id: true,
            specialization: true,
            rating: true,
          },
        },
        createdAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException("Không tìm thấy thông tin người dùng");
    }

    return user;
  }
}
