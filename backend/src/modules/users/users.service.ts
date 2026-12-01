import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { randomInt } from "crypto";
import { MailService } from "../mail/mail.service";
import { NotificationsService } from "../notifications/notifications.service";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit-logs/audit-logs.service";
import {
  assertBranchInScope,
  BRANCH_BRIEF_SELECT,
  branchFilter,
  type OwnerScope,
} from "../../common/utils/partner-scope";

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private mailService: MailService,
    private notificationsService: NotificationsService,
  ) {}

  /** Mật khẩu tạm 10 ký tự dễ đọc (bỏ 0/O, 1/l/I) */
  private genTempPassword() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    return Array.from({ length: 10 }, () => chars[randomInt(chars.length)]).join("");
  }

  /**
   * Chủ đối tác (hoặc quản trị với nhân viên hệ thống) cấp lại mật khẩu cho nhân viên:
   * sinh mật khẩu tạm, bắt đổi ở lần đăng nhập tới, gửi email + thông báo cho nhân viên.
   * Mật khẩu tạm trả về đúng 1 lần để người cấp đưa trực tiếp nếu email không tới.
   */
  async resetStaffPassword(id: string, actorId: string, scope: OwnerScope = null) {
    const user = await this.prisma.user.findFirst({
      where: { id, role: scope ? "PARTNER" : "STAFF", ownerPartnerId: scope },
      select: { id: true, email: true, fullName: true, status: true },
    });
    if (!user) throw new NotFoundException("Không tìm thấy tài khoản nhân viên");
    if (user.id.toLowerCase() === actorId.toLowerCase()) {
      throw new BadRequestException("Hãy dùng chức năng Đổi mật khẩu cho tài khoản của chính bạn");
    }

    const temporaryPassword = this.genTempPassword();
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(temporaryPassword, 10), mustChangePassword: true },
    });

    const business = scope
      ? (await this.prisma.partner.findUnique({ where: { id: scope }, select: { businessName: true } }))
          ?.businessName
      : null;
    const emailSent = await this.mailService.sendStaffPasswordReset({
      email: user.email,
      fullName: user.fullName,
      temporaryPassword,
      businessName: business ?? "GymMaster Pro",
    });
    await this.notificationsService.create({
      userId: user.id,
      type: "SYSTEM",
      title: "Mật khẩu của bạn đã được cấp lại 🔑",
      content: "Chủ phòng gym vừa cấp lại mật khẩu. Đăng nhập bằng mật khẩu tạm mới rồi đổi sang mật khẩu của bạn.",
      link: "/change-password",
    });
    await this.auditService.log({
      userId: actorId,
      action: "USER_PASSWORD_RESET",
      entity: "User",
      entityId: user.id,
      metadata: { email: user.email, emailSent, by: scope ? "partner-owner" : "admin" },
    });

    return {
      message: emailSent
        ? "Đã cấp lại mật khẩu và gửi mật khẩu tạm qua email nhân viên"
        : "Đã cấp lại mật khẩu — chưa gửi được email, hãy đưa mật khẩu tạm trực tiếp cho nhân viên",
      temporaryPassword,
      emailSent,
    };
  }

  /**
   * Nhân viên đối tác quên mật khẩu (đang đăng nhập nhưng không nhớ mật khẩu hiện tại)
   * → nhờ chủ đối tác cấp lại. Giới hạn 1 yêu cầu / 30 phút để không làm phiền chủ.
   */
  async requestPasswordResetFromOwner(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, fullName: true, email: true, role: true, ownerPartnerId: true },
    });
    if (!user || user.role !== "PARTNER" || !user.ownerPartnerId) {
      throw new BadRequestException("Chỉ nhân viên phòng gym đối tác dùng được chức năng này");
    }
    const partner = await this.prisma.partner.findUnique({
      where: { id: user.ownerPartnerId },
      select: { userId: true },
    });
    if (!partner?.userId) throw new NotFoundException("Không tìm thấy chủ phòng gym");

    const recent = await this.prisma.notification.findFirst({
      where: {
        userId: partner.userId,
        referenceType: "STAFF_PASSWORD_HELP",
        referenceId: user.id,
        createdAt: { gte: new Date(Date.now() - 30 * 60_000) },
      },
      select: { id: true },
    });
    if (recent) {
      throw new HttpException(
        "Bạn vừa gửi yêu cầu, chủ phòng gym đã nhận được. Vui lòng chờ thêm ít phút.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    // Tham chiếu không cố định theo thời gian để mỗi lần nhờ (sau 30 phút) vẫn tạo thông báo mới
    await this.prisma.notification.create({
      data: {
        userId: partner.userId,
        type: "SYSTEM",
        title: "Nhân viên cần cấp lại mật khẩu 🔑",
        content: `${user.fullName} (${user.email}) quên mật khẩu và nhờ bạn cấp lại. Vào Tài khoản nhân viên → Cấp lại mật khẩu.`,
        link: "/partner/staff",
        referenceType: "STAFF_PASSWORD_HELP",
        referenceId: user.id,
      },
    });
    await this.auditService.log({
      userId: user.id,
      action: "USER_PASSWORD_HELP_REQUEST",
      entity: "User",
      entityId: user.id,
    });
    return { message: "Đã gửi yêu cầu tới chủ phòng gym. Chủ phòng gym sẽ cấp mật khẩu tạm mới cho bạn." };
  }

  /**
   * Nhân viên theo phạm vi: hệ thống = role STAFF của Gym Master;
   * đối tác = tài khoản PARTNER gắn ownerPartnerId (nhân viên của phòng đó).
   */
  async findStaff(search?: string, scope: OwnerScope = null) {
    const term = search?.trim();
    // Chủ đối tác chọn 1 cơ sở ở header → chỉ nhân viên của cơ sở đó
    const branchId = await branchFilter(this.prisma, scope);
    return this.prisma.user.findMany({
      where: {
        role: scope ? "PARTNER" : "STAFF",
        ownerPartnerId: scope,
        ...(branchId ? { branchId } : {}),
        ...(term
          ? {
              OR: [
                { fullName: { contains: term } },
                { email: { contains: term } },
                { phone: { contains: term } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        status: true,
        createdAt: true,
        jobTitle: true,
        branchId: true,
        branch: { select: BRANCH_BRIEF_SELECT },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  /** Chủ đối tác sửa họ tên, SĐT, chức vụ, cơ sở của nhân viên (email đăng nhập giữ nguyên) */
  async updateStaff(
    id: string,
    dto: { fullName?: string; phone?: string | null; jobTitle?: string | null; branchId?: string | null },
    actorId: string,
    scope: OwnerScope,
  ) {
    if (!scope) throw new NotFoundException("Không tìm thấy tài khoản nhân viên");
    const user = await this.prisma.user.findFirst({
      where: { id, role: "PARTNER", ownerPartnerId: scope },
      select: { id: true, email: true },
    });
    if (!user) throw new NotFoundException("Không tìm thấy tài khoản nhân viên");

    const data: Prisma.UserUncheckedUpdateInput = {};
    if (dto.fullName !== undefined) data.fullName = dto.fullName.trim();
    if (dto.jobTitle !== undefined) data.jobTitle = dto.jobTitle?.trim() || null;
    if (dto.phone !== undefined) {
      const phone = dto.phone?.trim() || null;
      if (phone) {
        const dup = await this.prisma.user.findFirst({
          where: { phone, id: { not: id } },
          select: { id: true },
        });
        if (dup) throw new ConflictException("Số điện thoại này đã được sử dụng");
      }
      data.phone = phone;
    }
    const nextBranch = await assertBranchInScope(this.prisma, scope, dto.branchId);
    if (nextBranch !== undefined) data.branchId = nextBranch;

    const updated = await this.prisma.user.update({
      where: { id },
      data,
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        jobTitle: true,
        branchId: true,
        branch: { select: BRANCH_BRIEF_SELECT },
      },
    });
    await this.auditService.log({
      userId: actorId,
      action: "USER_UPDATE",
      entity: "User",
      entityId: id,
      metadata: { email: user.email, fields: Object.keys(data) },
    });
    return { message: "Đã cập nhật thông tin nhân viên", user: updated };
  }

  /** Chủ đối tác chuyển nhân viên sang cơ sở khác (null = quản lý chung toàn doanh nghiệp) */
  async updateStaffBranch(id: string, branchId: string | null, actorId: string, scope: OwnerScope) {
    if (!scope) throw new NotFoundException("Không tìm thấy tài khoản nhân viên");
    const user = await this.prisma.user.findFirst({
      where: { id, role: "PARTNER", ownerPartnerId: scope },
      select: { id: true, email: true, branchId: true },
    });
    if (!user) throw new NotFoundException("Không tìm thấy tài khoản nhân viên");
    const next = (await assertBranchInScope(this.prisma, scope, branchId ?? null)) ?? null;
    const updated = await this.prisma.user.update({
      where: { id },
      data: { branchId: next },
      select: {
        id: true,
        email: true,
        fullName: true,
        branchId: true,
        branch: { select: BRANCH_BRIEF_SELECT },
      },
    });
    await this.auditService.log({
      userId: actorId,
      action: "USER_UPDATE",
      entity: "User",
      entityId: id,
      metadata: { email: user.email, branchId: next, previousBranchId: user.branchId },
    });
    return { message: "Đã cập nhật cơ sở làm việc", user: updated };
  }

  async updateStaffStatus(
    id: string,
    status: "ACTIVE" | "INACTIVE",
    actorId: string,
    scope: OwnerScope = null,
  ) {
    const user = await this.prisma.user.findFirst({
      where: { id, role: scope ? "PARTNER" : "STAFF", ownerPartnerId: scope },
      select: { id: true, status: true, email: true },
    });
    if (!user)
      throw new NotFoundException("Không tìm thấy tài khoản nhân viên");

    const updated = await this.prisma.user.update({
      where: { id },
      data: { status },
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

    await this.auditService.log({
      userId: actorId,
      action: "USER_UPDATE",
      entity: "User",
      entityId: id,
      metadata: {
        email: user.email,
        status,
        previousStatus: user.status,
      },
    });

    return {
      message:
        status === "ACTIVE"
          ? "Đã kích hoạt tài khoản nhân viên"
          : "Đã khóa tài khoản nhân viên",
      user: updated,
    };
  }

  async findAll() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        status: true,
        avatarUrl: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOne(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        status: true,
        avatarUrl: true,
        trainer: true,
        createdAt: true,
      },
    });
  }
}
