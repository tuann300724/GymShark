import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import * as bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import {
  MemberStatus,
  PackageType,
  PaymentMethod,
  UserRole,
  UserStatus,
} from "../../common/constants/db-enums";
import { uniqueReferralCode } from "../../common/utils/referral-code";
import { PrismaService } from "../../prisma/prisma.service";
import {
  assertBranchInScope,
  assertInScope,
  BRANCH_BRIEF_SELECT,
  branchFilter,
  branchForCreate,
  ownerWhere,
  resolveOwnerScope,
  type ScopeActor,
} from "../../common/utils/partner-scope";
import { AuditService } from "../audit-logs/audit-logs.service";
import { NotificationsService } from "../notifications/notifications.service";
import { MemberService } from "../member/member.service";
import { PaymentsService } from "../payments/payments.service";
import { UpdateMemberDto } from "./dto/update-member.dto";
import { CreateMemberDto } from "./dto/create-member.dto";
import { RegisterCardDto } from "./dto/register-card.dto";
import { ChangePackageDto } from "./dto/change-package.dto";

export interface MemberListQuery {
  search?: string;
  status?: string;
  membershipStatus?: string;
  packageId?: string;
  page?: number;
  limit?: number;
  sort?: string;
}

/** Người thực hiện (lễ tân / quản trị) — lấy từ request.user do JwtStrategy.validate() gắn vào */
export interface StaffActor {
  id: string;
  role: string;
}

/** Phương thức lễ tân có thể xác nhận thủ công tại quầy */
const MANUAL_PAYMENT_METHODS: PaymentMethod[] = [
  PaymentMethod.CASH,
  PaymentMethod.BANK_TRANSFER,
];

@Injectable()
export class MembersService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private memberService: MemberService,
    private paymentsService: PaymentsService,
    private notificationsService: NotificationsService,
  ) {}

  /**
   * Danh sách hội viên với tìm kiếm, lọc, sắp xếp và phân trang.
   * Trả về { data, total, page, limit } để frontend render bảng quản trị.
   */
  async findAll(query: MemberListQuery = {}, actor?: ScopeActor) {
    const scope = await resolveOwnerScope(this.prisma, actor);
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    // Đối tác chỉ thấy hội viên của phòng mình; hệ thống chỉ thấy hội viên Gym Master
    const where: Prisma.MemberWhereInput = { ...ownerWhere(scope) };
    // Hội viên tập được mọi cơ sở → chỉ lọc khi chủ đối tác chọn cơ sở (nhân viên vẫn thấy toàn bộ)
    const homeBranchId = await branchFilter(this.prisma, scope, { applyLock: false });
    if (homeBranchId) where.homeBranchId = homeBranchId;

    if (query.search) {
      const q = query.search.trim();
      if (q) {
        // Tìm KHÔNG phân biệt HOA/thường và DẤU tiếng Việt (collation Latin1_General_100_CI_AI):
        // "pham" => "Phạm", "le hoang anh" => "Lê Hoàng Anh", "Nguyen Anh Tuan" => "nguyen anh tuan".
        // Lưu ý: collation Vietnamese_* KHÔNG dùng được (ê/ứ không khớp) — đã test thực tế.
        // Prisma không hỗ trợ COLLATE nên phải query thô; vẫn parameterized (không injection).
        const like = `%${q.replace(/[\\%_[\]]/g, (c) => `\\${c}`)}%`;
        const rows = await this.prisma.$queryRaw<{ id: string }[]>`
          SELECT [id]
          FROM [Member]
          WHERE [fullName] COLLATE Latin1_General_100_CI_AI LIKE ${like} COLLATE Latin1_General_100_CI_AI ESCAPE '\\'
             OR [email]    COLLATE Latin1_General_100_CI_AI LIKE ${like} COLLATE Latin1_General_100_CI_AI ESCAPE '\\'
             OR [phone]    COLLATE Latin1_General_100_CI_AI LIKE ${like} COLLATE Latin1_General_100_CI_AI ESCAPE '\\'
             OR [code]     COLLATE Latin1_General_100_CI_AI LIKE ${like} COLLATE Latin1_General_100_CI_AI ESCAPE '\\'
        `;
        // id IN () với mảng rỗng => Prisma tự trả về rổng (đúng nghĩa "không khớp ai")
        where.id = { in: rows.map((r) => r.id) };
      }
    }

    if (query.status && query.status !== "ALL") {
      where.status = query.status as MemberStatus;
    }

    const msWhere: Prisma.MembershipWhereInput = {};
    if (query.membershipStatus && query.membershipStatus !== "ALL") {
      msWhere.status = query.membershipStatus as any;
    }
    if (query.packageId && query.packageId !== "ALL") {
      msWhere.packageId = query.packageId;
    }
    if (Object.keys(msWhere).length > 0) {
      where.memberships = { some: msWhere };
    }

    let orderBy: Prisma.MemberOrderByWithRelationInput = { createdAt: "desc" };
    if (query.sort) {
      const dir = query.sort.startsWith("-") ? "desc" : "asc";
      const field = query.sort.replace(/^-/, "");
      const sortMap: Record<string, Prisma.MemberOrderByWithRelationInput> = {
        name: { fullName: dir },
        code: { code: dir },
        joinedAt: { joinedAt: dir },
        createdAt: { createdAt: dir },
      };
      if (sortMap[field]) orderBy = sortMap[field];
    }

    const [rows, total] = await Promise.all([
      this.prisma.member.findMany({
        where,
        include: {
          user: { select: { id: true, email: true, status: true } },
          homeBranch: { select: BRANCH_BRIEF_SELECT },
          memberships: {
            include: {
              package: { select: { id: true, name: true, durationDays: true } },
              payments: {
                where: { status: "PENDING" },
                select: { id: true, status: true },
                take: 1,
              },
            },
            orderBy: { createdAt: "desc" },
            take: 3,
          },
          // Chỉ lấy trạng thái duyệt ảnh mới nhất — không kéo vector/ảnh về danh sách
          faceEmbeddings: {
            select: { status: true },
            orderBy: { consentAt: "desc" },
            take: 1,
          },
        },
        orderBy,
        skip,
        take: limit,
      }),
      this.prisma.member.count({ where }),
    ]);

    return {
      data: rows.map(({ faceEmbeddings, ...m }) => ({
        ...m,
        faceStatus: faceEmbeddings[0]?.status ?? "NONE",
      })),
      total,
      page,
      limit,
    };
  }

  async findOne(id: string, actor?: ScopeActor) {
    const scope = await resolveOwnerScope(this.prisma, actor);
    const member = await this.prisma.member.findUnique({
      where: { id },
      include: {
        homeBranch: { select: BRANCH_BRIEF_SELECT },
        user: {
          select: {
            id: true,
            email: true,
            role: true,
            status: true,
            avatarUrl: true,
          },
        },
        memberships: {
          include: { package: true, payments: true },
          orderBy: { createdAt: "desc" },
        },
        payments: {
          orderBy: { createdAt: "desc" },
          take: 50,
        },
        checkIns: {
          orderBy: { checkInTime: "desc" },
          take: 30,
        },
        schedules: {
          include: { trainer: { include: { user: true } }, room: true },
          orderBy: { startTime: "desc" },
          take: 20,
        },
      },
    });
    if (!member) throw new NotFoundException("Không tìm thấy hội viên");
    if (scope && !member.ownerPartnerId) {
      return this.communityViewForPartner(member, scope);
    }
    assertInScope(member.ownerPartnerId, scope, "Không tìm thấy hội viên");

    // Thống kê chuyên cần cho tab Attendance
    const [totalVisits, lastVisitRow, doneRows] = await Promise.all([
      this.prisma.checkIn.count({ where: { memberId: id } }),
      this.prisma.checkIn.findFirst({
        where: { memberId: id },
        orderBy: { checkInTime: "desc" },
        select: { checkInTime: true },
      }),
      this.prisma.checkIn.findMany({
        where: { memberId: id, checkOutTime: { not: null } },
        select: { checkInTime: true, checkOutTime: true },
      }),
    ]);

    let avgDuration = 0;
    if (doneRows.length > 0) {
      const totalMinutes = doneRows.reduce(
        (sum, r) =>
          sum +
          Math.max(
            1,
            Math.round(
              (r.checkOutTime!.getTime() - r.checkInTime.getTime()) / 60000,
            ),
          ),
        0,
      );
      avgDuration = Math.round(totalMinutes / doneRows.length);
    }

    return {
      ...member,
      memberships: await Promise.all(
        member.memberships.map(async (m) => ({ ...m, usage: await this.membershipUsage(id, m) })),
      ),
      attendanceStats: {
        totalVisits,
        lastVisit: lastVisitRow?.checkInTime ?? null,
        avgDuration,
      },
    };
  }

  /**
   * Đối tác (chủ/nhân viên) xem hồ sơ hội viên CỘNG ĐỒNG — chế độ chỉ đọc.
   * Chỉ mở khi hội viên đang có gói còn hiệu lực (đủ điều kiện tập tại phòng) hoặc
   * đã từng tập tại phòng này. Ẩn hoá đơn/thanh toán với Gym Master, lịch PT và
   * lượt tập ở phòng khác; thống kê chuyên cần chỉ tính tại phòng đối tác.
   */
  private async communityViewForPartner(member: any, partnerId: string) {
    const now = new Date();
    const activeMemberships = member.memberships.filter(
      (m: any) =>
        m.status === "ACTIVE" &&
        new Date(m.startDate) <= now &&
        new Date(m.endDate) >= now,
    );
    const visitsHere = await this.prisma.checkIn.findMany({
      where: { memberId: member.id, partnerId },
      orderBy: { checkInTime: "desc" },
      take: 30,
    });
    if (activeMemberships.length === 0 && visitsHere.length === 0) {
      throw new NotFoundException("Không tìm thấy hội viên");
    }

    const [totalVisits, doneRows] = await Promise.all([
      this.prisma.checkIn.count({ where: { memberId: member.id, partnerId } }),
      this.prisma.checkIn.findMany({
        where: { memberId: member.id, partnerId, checkOutTime: { not: null } },
        select: { checkInTime: true, checkOutTime: true },
      }),
    ]);
    const avgDuration = doneRows.length
      ? Math.round(
          doneRows.reduce(
            (sum, r) =>
              sum +
              Math.max(1, Math.round((r.checkOutTime!.getTime() - r.checkInTime.getTime()) / 60000)),
            0,
          ) / doneRows.length,
        )
      : 0;

    // Chỉ hiển thị thẻ (gói, thời hạn, mức dùng) — bỏ giá tiền & giao dịch thanh toán
    const memberships = await Promise.all(
      member.memberships
        .filter((m: any) => m.status === "ACTIVE" || m.status === "EXPIRED")
        .slice(0, 5)
        .map(async (m: any) => ({
          id: m.id,
          status: m.status,
          startDate: m.startDate,
          endDate: m.endDate,
          freezeStartedAt: m.freezeStartedAt,
          freezeEndsAt: m.freezeEndsAt,
          package: {
            id: m.package.id,
            name: m.package.name,
            type: m.package.type,
            durationDays: m.package.durationDays,
            visitLimit: m.package.visitLimit,
            gymTierAccess: m.package.gymTierAccess,
          },
          payments: [],
          usage: await this.membershipUsage(member.id, m),
        })),
    );

    return {
      id: member.id,
      code: member.code,
      fullName: member.fullName,
      phone: member.phone,
      email: member.email,
      gender: member.gender,
      dateOfBirth: member.dateOfBirth,
      address: member.address,
      status: member.status,
      joinedAt: member.joinedAt,
      createdAt: member.createdAt,
      ownerPartnerId: null,
      homeBranch: member.homeBranch,
      user: member.user
        ? { id: member.user.id, email: member.user.email, avatarUrl: member.user.avatarUrl }
        : null,
      memberships,
      payments: [],
      schedules: [],
      checkIns: visitsHere,
      attendanceStats: {
        totalVisits,
        lastVisit: visitsHere[0]?.checkInTime ?? null,
        avgDuration,
      },
      communityView: true,
    };
  }

  /**
   * Mức sử dụng của thẻ — đếm đúng như luồng check-in (checkins.service):
   * - Gói lượt (CREDIT_BASED): lượt đã dùng kể từ ngày bắt đầu / tổng lượt của gói
   * - Gói tháng có giới hạn lượt: lượt trong tháng hiện tại (giờ VN) / giới hạn tháng
   * - Gói tháng không giới hạn: chỉ tính theo ngày (UNLIMITED)
   */
  private async membershipUsage(
    memberId: string,
    m: { startDate: Date; endDate: Date; status: string; package: { type: string; visitLimit: number | null } },
  ) {
    const limit = m.package.visitLimit ?? 0;
    if (m.package.type === PackageType.CREDIT_BASED && limit > 0) {
      const used = await this.prisma.checkIn.count({
        where: { memberId, checkInTime: { gte: m.startDate, lte: m.endDate } },
      });
      return { mode: "CREDIT" as const, total: limit, used: Math.min(used, limit) };
    }
    if (m.package.type === PackageType.FIXED_TERM && limit > 0) {
      const now = new Date();
      const vn = new Date(now.getTime() + 7 * 60 * 60 * 1000);
      const monthStart = new Date(
        Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), 1) - 7 * 60 * 60 * 1000,
      );
      const from = new Date(Math.max(monthStart.getTime(), m.startDate.getTime()));
      const used =
        m.status === "ACTIVE"
          ? await this.prisma.checkIn.count({
              where: { memberId, checkInTime: { gte: from, lte: now } },
            })
          : 0;
      return { mode: "MONTHLY_CAP" as const, total: limit, used: Math.min(used, limit) };
    }
    return { mode: "UNLIMITED" as const, total: null, used: null };
  }

  /** Admin cập nhật hồ sơ / trạng thái hội viên */
  async update(id: string, dto: UpdateMemberDto, actorId?: string, actor?: ScopeActor) {
    const scope = await resolveOwnerScope(this.prisma, actor);
    const member = await this.prisma.member.findUnique({ where: { id } });
    if (!member) throw new NotFoundException("Không tìm thấy hội viên");
    assertInScope(member.ownerPartnerId, scope, "Không tìm thấy hội viên");

    const data: Prisma.MemberUpdateInput = {};
    if (dto.fullName !== undefined) data.fullName = dto.fullName;
    if (dto.phone !== undefined) data.phone = dto.phone;
    // Email là danh tính đăng nhập — chuẩn hoá theo chuẩn của luồng đăng ký
    // (auth.service.normalizeEmail) để không sinh bản ghi "hệ và không hệ".
    if (dto.email !== undefined) data.email = dto.email.trim().toLowerCase();
    if (dto.gender !== undefined) data.gender = dto.gender;
    if (dto.dateOfBirth !== undefined)
      data.dateOfBirth = new Date(dto.dateOfBirth);
    if (dto.address !== undefined) data.address = dto.address;
    if (dto.emergencyContact !== undefined)
      data.emergencyContact = dto.emergencyContact;
    if (dto.notes !== undefined) data.notes = dto.notes;
    if (dto.status !== undefined) data.status = dto.status;
    const nextBranch = await assertBranchInScope(this.prisma, scope, dto.homeBranchId);
    if (nextBranch !== undefined) {
      data.homeBranch = nextBranch ? { connect: { id: nextBranch } } : { disconnect: true };
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException("Không có dữ liệu nào để cập nhật");
    }

    // Email là danh tính đăng nhập — chặn email đã thuộc một tài khoản khác
    // trước khi ghi, để không vấp ràng buộc duy nhất của User.email giữa chừng.
    if (dto.email !== undefined && member.userId) {
      const owner = await this.prisma.user.findUnique({
        where: { email: data.email as string },
        select: { id: true },
      });
      if (owner && owner.id !== member.userId) {
        throw new ConflictException(
          "Email này đã được sử dụng cho tài khoản khác",
        );
      }
    }

    // Đồng bộ trạng thái tài khoản đăng nhập (nếu có) — khóa member = khóa luôn login
    if (dto.status && member.userId) {
      const userStatusMap: Record<MemberStatus, UserStatus | undefined> = {
        ACTIVE: UserStatus.ACTIVE,
        INACTIVE: UserStatus.INACTIVE,
        SUSPENDED: UserStatus.SUSPENDED,
        EXPIRED: undefined,
      };
      const userStatus = userStatusMap[dto.status];
      if (userStatus) {
        await this.prisma.$transaction(async (tx) => {
          await tx.user.update({
            where: { id: member.userId! },
            // Cập nhật email của hồ sơ phải đổi luôn email đăng nhập,
            // nếu không sẽ lệch giữa Member.email và User.email.
            data: {
              status: userStatus,
              ...(dto.email !== undefined
                ? { email: data.email as string }
                : {}),
            },
          });
          await tx.member.update({ where: { id }, data });
        });
        await this.notifyStatus(member.id, member.fullName, dto.status);
        const updated = await this.prisma.member.findUnique({ where: { id } });
        await this.auditService.log({
          userId: actorId,
          action: "MEMBER_UPDATE",
          entity: "Member",
          entityId: id,
          metadata: {
            fields: Object.keys(data),
            status: dto.status,
            statusChanged: true,
          },
        });
        return { message: "Cập nhật hội viên thành công", member: updated };
      }
    }

    // Nhánh chung: cũng phải đồng bộ email sang tài khoản đăng nhập (nếu có)
    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedMember = await tx.member.update({ where: { id }, data });
      if (dto.email !== undefined && member.userId) {
        await tx.user.update({
          where: { id: member.userId },
          data: { email: data.email as string },
        });
      }
      return updatedMember;
    });

    if (dto.status) {
      await this.notifyStatus(member.id, member.fullName, dto.status);
    }

    await this.auditService.log({
      userId: actorId,
      action: "MEMBER_UPDATE",
      entity: "Member",
      entityId: id,
      metadata: {
        fields: Object.keys(data),
        status: dto.status ?? null,
        statusChanged: !!dto.status,
      },
    });

    return { message: "Cập nhật hội viên thành công", member: updated };
  }

  private async notifyStatus(
    memberId: string,
    fullName: string,
    status: MemberStatus,
  ) {
    const title =
      status === "SUSPENDED"
        ? "Tài khoản của bạn đã bị tạm khóa ⛔"
        : status === "INACTIVE"
          ? "Tài khoản của bạn đã bị vô hiệu hóa ⛔"
          : "Tài khoản của bạn đã được kích hoạt ✅";

    const content =
      status === "SUSPENDED"
        ? `Hội viên ${fullName}: thẻ tập đã bị tạm khóa bởi quản trị viên. Liên hệ lễ tân để biết thêm chi tiết.`
        : status === "INACTIVE"
          ? `Hội viên ${fullName}: tài khoản đã bị vô hiệu hóa. Liên hệ lễ tân để biết thêm chi tiết.`
          : `Chào mừng trở lại ${fullName}! Tài khoản của bạn đã được kích hoạt lại.`;

    await this.notificationsService.create({
      memberId,
      title,
      content,
      type: "SYSTEM",
      link: "/member",
    });
  }

  /** Lịch sử HLV phụ trách của hội viên (cho tab Trainer trên hồ sơ member) */
  async getTrainers(memberId: string, actor?: ScopeActor) {
    const scope = await resolveOwnerScope(this.prisma, actor);
    const member = await this.prisma.member.findUnique({
      where: { id: memberId },
    });
    if (!member) throw new NotFoundException("Không tìm thấy hội viên");
    assertInScope(member.ownerPartnerId, scope, "Không tìm thấy hội viên");

    return this.prisma.trainerMember.findMany({
      where: { memberId },
      include: {
        trainer: {
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                phone: true,
                avatarUrl: true,
                email: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  // ---------------------------------------------------------------------------
  // Đăng ký hội viên mới tại quầy (lễ tân / quản trị)
  // ---------------------------------------------------------------------------

  /**
   * Đối tác tạo hội viên riêng nhưng email/SĐT đã thuộc hội viên Gym Master → báo rõ để
   * lễ tân check-in theo gói nền tảng (tính hoa hồng), không tạo hồ sơ trùng hay
   * chuyển hội viên nền tảng sang sổ riêng của phòng.
   */
  private assertNotPlatformMember(
    member: { code: string; ownerPartnerId: string | null } | null,
    scope: string | null,
  ) {
    if (scope && member && !member.ownerPartnerId) {
      throw new ConflictException(
        `Người này đã là hội viên Gym Master (mã ${member.code}). Hãy check-in theo gói Gym Master thay vì tạo hội viên riêng.`,
      );
    }
  }

  /**
   * Hội viên riêng của phòng gym đối tác: CHỈ tạo hồ sơ Member (không User, không mật khẩu).
   * Hội viên đến phòng nói tên / quét khuôn mặt để check-in — không dùng nền tảng web Gym Master.
   */
  private async createPartnerMember(dto: CreateMemberDto, actor: StaffActor, scope: string) {
    const fullName = dto.fullName.trim();
    const phone = dto.phone.trim();
    const email = dto.email?.trim().toLowerCase() || null;

    // Người đã là hội viên Gym Master thì check-in theo gói Gym Master, không tạo hồ sơ riêng
    const platformUser = await this.prisma.user.findFirst({
      where: { OR: [{ phone }, ...(email ? [{ email }] : [])] },
      select: { member: { select: { code: true, ownerPartnerId: true } } },
    });
    this.assertNotPlatformMember(platformUser?.member ?? null, scope);

    const duplicate = await this.prisma.member.findFirst({
      where: { ownerPartnerId: scope, phone },
      select: { code: true, fullName: true },
    });
    if (duplicate) {
      throw new ConflictException(
        `Số điện thoại này đã có hội viên "${duplicate.fullName}" (${duplicate.code}) tại phòng của bạn.`,
      );
    }

    // Cơ sở đăng ký: chọn trong form, mặc định cơ sở đang làm việc (header / nhân viên / duy nhất)
    const homeBranchId = await branchForCreate(this.prisma, scope, dto.homeBranchId);
    const member = await this.prisma.member.create({
      data: {
        ownerPartnerId: scope,
        homeBranchId,
        userId: null,
        code: await this.genMemberCode(),
        fullName,
        email,
        phone,
        gender: dto.gender,
        dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
        address: dto.address?.trim() || null,
        emergencyContact: dto.emergencyContact?.trim() || null,
      },
      select: { id: true, code: true, fullName: true, email: true, phone: true, status: true },
    });

    await this.auditService.log({
      userId: actor.id,
      action: "MEMBER_CREATE",
      entity: "Member",
      entityId: member.id,
      metadata: { memberCode: member.code, fullName, phone, via: "partner", noAccount: true },
    });

    // Hội viên riêng là việc kinh doanh riêng của đối tác — không báo đội ngũ Gym Master

    return { message: "Đã tạo hội viên mới", member, user: null };
  }

  /**
   * Tạo hội viên mới tại quầy: tạo tài khoản (User) để hội viên đăng nhập + hồ sơ (Member).
   * Không truyền mật khẩu → hệ thống sinh mật khẩu tạm, trả về 1 lần cho lễ tân đưa hội viên.
   */
  async create(dto: CreateMemberDto, actor: StaffActor) {
    const scope = await resolveOwnerScope(this.prisma, actor);
    // Phòng gym đối tác: hội viên chỉ cần hồ sơ + khuôn mặt, không tạo tài khoản đăng nhập
    if (scope) return this.createPartnerMember(dto, actor, scope);

    if (!dto.email?.trim()) throw new BadRequestException("Email là bắt buộc");
    const email = dto.email.trim().toLowerCase();
    const fullName = dto.fullName.trim();
    const phone = dto.phone.trim();

    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, member: { select: { code: true, ownerPartnerId: true } } },
    });
    if (existing) {
      this.assertNotPlatformMember(existing.member, scope);
      throw new ConflictException("Email này đã được sử dụng");
    }

    // Số điện thoại trùng: 1 số chỉ được gắn với 1 tài khoản. Kiểm tra sớm ở đây
    // để lễ tân thấy thông báo rõ ràng, thay vì lỗi Prisma P2002 khi insert.
    const phoneOwner = await this.prisma.user.findUnique({
      where: { phone },
      select: {
        id: true,
        fullName: true,
        member: { select: { code: true, ownerPartnerId: true } },
      },
    });
    if (phoneOwner) {
      this.assertNotPlatformMember(phoneOwner.member, scope);
      throw new ConflictException(
        `Số điện thoại này đã được dùng cho tài khoản "${phoneOwner.fullName}". Mỗi số điện thoại chỉ được đăng ký 1 hội viên.`,
      );
    }

    const typedPassword = dto.password?.trim() || "";
    const isTempPassword = !typedPassword;
    const rawPassword = isTempPassword ? this.genTempPassword() : typedPassword;
    const passwordHash = await bcrypt.hash(rawPassword, 10);

    const memberCode = await this.genMemberCode();

    const { user, member } = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName,
          phone,
          role: UserRole.MEMBER,
        },
        select: { id: true, email: true, fullName: true, status: true },
      });

      const createdMember = await tx.member.create({
        data: {
          ownerPartnerId: scope,
          userId: createdUser.id,
          code: memberCode,
          fullName,
          email,
          phone,
          gender: dto.gender,
          dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
          address: dto.address?.trim() || null,
          emergencyContact: dto.emergencyContact?.trim() || null,
          referralCode: await uniqueReferralCode(tx),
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

      return { user: createdUser, member: createdMember };
    });

    await this.notificationsService.create({
      memberId: member.id,
      title: "Chào mừng đến với GymMaster 🎉",
      content:
        "Tài khoản hội viên của bạn đã được tạo tại quầy. Hãy đăng nhập để xem thẻ tập, lịch tập và đăng ký khuôn mặt nhận diện nhanh tại quầy.",
      type: "SYSTEM",
      link: "/member",
    });

    await this.auditService.log({
      userId: actor.id,
      action: "MEMBER_CREATE",
      entity: "Member",
      entityId: member.id,
      metadata: {
        memberCode: member.code,
        fullName,
        email,
        phone,
        via: "admin",
        tempPassword: isTempPassword,
      },
    });

    // Báo tổ quản trị: có hội viên mới tạo tại quầy (loại lễ tân vừa tạo)
    await this.notificationsService.notifyAdmins(
      {
        type: "SYSTEM",
        title: "Hội viên mới được tạo tại quầy 🙌",
        content: `${member.fullName} (${member.code}) vừa được lễ tân tạo tài khoản — ${email}.`,
        link: `/admin/members/${member.id}`,
        referenceType: "MEMBER_REGISTERED",
        referenceId: member.id,
      },
      actor.id,
    );

    return {
      message: "Đã tạo hội viên mới",
      member,
      user,
      // Chỉ trả về 1 lần duy nhất — lễ tân cần đưa cho hội viên đăng nhập lần đầu
      ...(isTempPassword ? { tempPassword: rawPassword } : {}),
    };
  }

  /**
   * Lễ tân tạo thẻ tập cho hội viên tại quầy.
   * - payNow = false → Membership PENDING + Payment PENDING + hoá đơn ISSUED (xác nhận sau ở /admin/payments)
   * - payNow = true  → thu tiền ngay: xác nhận thanh toán + kích hoạt thẻ (ACTIVE / PAID) qua
   *                    đúng luồng confirm chuẩn (hoá đơn PAID, notification, audit)
   */
  async registerCard(
    memberId: string,
    dto: RegisterCardDto,
    actor: StaffActor,
  ) {
    const scope = await resolveOwnerScope(this.prisma, actor);
    const member = await this.prisma.member.findUnique({
      where: { id: memberId },
      select: { id: true, code: true, fullName: true, ownerPartnerId: true },
    });
    if (!member) throw new NotFoundException("Không tìm thấy hội viên");
    assertInScope(member.ownerPartnerId, scope, "Không tìm thấy hội viên");

    const method = dto.paymentMethod ?? PaymentMethod.CASH;

    // Nhân viên chỉ thu tiền tại quầy được với tiền mặt / chuyển khoản (khớp luồng PaymentConfirm)
    if (dto.payNow && !MANUAL_PAYMENT_METHODS.includes(method)) {
      throw new BadRequestException(
        'Thu tiền tại quầy chỉ áp dụng cho Tiền mặt hoặc Chuyển khoản. Với ví điện tử, hãy chọn "Chờ xác nhận thanh toán".',
      );
    }
    const created = await this.memberService.registerMembershipForMember(
      memberId,
      {
        packageId: dto.packageId,
        paymentMethod: method,
        notes: dto.notes,
      },
      actor.id,
      actor.role,
    );

    if (!dto.payNow) {
      return {
        message: "Đã tạo thẻ — chờ xác nhận thanh toán",
        activated: false,
        member,
        membership: created.membership,
        payment: created.payment,
      };
    }

    const confirmed = await this.paymentsService.confirm(
      created.payment.id,
      { id: actor.id, role: actor.role },
      { transactionRef: dto.transactionRef },
    );

    return {
      message: "Đã thu tiền và kích hoạt thẻ",
      activated: true,
      member,
      membership: confirmed.membership ?? created.membership,
      payment: confirmed.payment,
    };
  }

  /** Sinh mã hội viên dạng MEM-0001, bỏ qua mã đã tồn tại */
  private async genMemberCode(): Promise<string> {
    const count = await this.prisma.member.count();
    for (let i = 1; i <= 500; i++) {
      const code = `MEM-${String(count + i).padStart(4, "0")}`;
      const exists = await this.prisma.member.findUnique({
        where: { code },
        select: { id: true },
      });
      if (!exists) return code;
    }
    return `MEM-${Date.now().toString().slice(-8)}`;
  }

  /** Mật khẩu tạm 8 ký tự dễ đọc cho hội viên tự đổi sau lần đăng nhập đầu */
  private genTempPassword(): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    let out = "";
    for (let i = 0; i < 8; i++)
      out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  /** Đổi / nâng cấp gói tập cho hội viên */
  async changePackage(
    memberId: string,
    dto: ChangePackageDto,
    actor: StaffActor,
  ) {
    const scope = await resolveOwnerScope(this.prisma, actor);
    const owner = await this.prisma.member.findUnique({
      where: { id: memberId },
      select: { ownerPartnerId: true },
    });
    if (!owner) throw new NotFoundException("Không tìm thấy hội viên");
    assertInScope(owner.ownerPartnerId, scope, "Không tìm thấy hội viên");
    const current = await this.prisma.membership.findFirst({
      where: { memberId, status: "ACTIVE" },
      include: { package: true },
    });
    if (!current) throw new NotFoundException("Không có gói đang tập");
    const now = new Date();
    if (current.endDate <= now) {
      throw new ConflictException(
        "Gói tập hiện tại đã hết hạn, không thể đổi gói",
      );
    }
    if (current.packageId === dto.newPackageId) {
      throw new BadRequestException("Gói được chọn đang là gói hiện tại");
    }
    const pendingMembership = await this.prisma.membership.findFirst({
      where: { memberId, status: "PENDING" },
      select: { id: true },
    });
    if (pendingMembership) {
      throw new ConflictException("Hội viên đang có yêu cầu gói tập chờ xử lý");
    }

    const pkg = await this.prisma.membershipPackage.findUnique({
      where: { id: dto.newPackageId },
    });
    if (!pkg || (pkg.ownerPartnerId ?? null) !== scope) throw new NotFoundException("Gói không tồn tại");
    if (pkg.status !== "ACTIVE" || pkg.type === PackageType.SESSION_BASED) {
      throw new BadRequestException("Chỉ có thể đổi sang gói đang được mở bán");
    }
    if (pkg.durationDays <= 0) {
      throw new BadRequestException("Thời hạn gói tập không hợp lệ");
    }
    const dayMs = 86400000;
    const totalDays = Math.max(
      1,
      Math.ceil(
        (current.endDate.getTime() - current.startDate.getTime()) / dayMs,
      ),
    );
    const remainingDays = Math.max(
      0,
      Math.min(
        totalDays,
        Math.ceil((current.endDate.getTime() - now.getTime()) / dayMs),
      ),
    );
    const currentValue = Number(current.finalAmount ?? current.price);
    const creditAmount =
      Math.round(((currentValue * remainingDays) / totalDays) * 100) / 100;
    const packagePrice = Number(pkg.price);
    const discountAmount = Math.min(packagePrice, creditAmount);
    const priceToPay =
      Math.round(Math.max(0, packagePrice - creditAmount) * 100) / 100;
    const refundAmount =
      Math.round(Math.max(0, creditAmount - packagePrice) * 100) / 100;
    const paymentCode = await this.genPaymentCode();
    const startDate = now;
    const endDate = new Date(startDate.getTime() + pkg.durationDays * dayMs);

    const result = await this.prisma.$transaction(
      async (tx) => {
        const stillActive = await tx.membership.findFirst({
          where: { id: current.id, memberId, status: "ACTIVE" },
          select: { id: true },
        });
        if (!stillActive) {
          throw new ConflictException(
            "Gói tập hiện tại đã thay đổi, vui lòng tải lại hồ sơ",
          );
        }
        const pending = await tx.membership.findFirst({
          where: {
            memberId,
            OR: [
              { status: "PENDING" },
              { payments: { some: { status: "PENDING" } } },
            ],
          },
          select: { id: true },
        });
        if (pending) {
          throw new ConflictException(
            "Hội viên đang có yêu cầu gói tập chờ xử lý",
          );
        }

        if (priceToPay === 0) {
          await tx.membership.update({
            where: { id: current.id },
            data: { status: "CANCELLED" },
          });
        }

        const newMembership = await tx.membership.create({
          data: {
            memberId,
            packageId: pkg.id,
            status: priceToPay > 0 ? "PENDING" : "ACTIVE",
            startDate,
            endDate,
            price: pkg.price,
            discountAmount: 0,
            finalAmount: pkg.price,
            ptSessionsIncluded: pkg.sessions,
            ptSessionValue: pkg.ptSessionValue,
            dailyVisitLimit: pkg.dailyVisitLimit,
          },
        });

        const payment =
          priceToPay > 0
            ? await tx.payment.create({
                data: {
                  code: paymentCode,
                  memberId,
                  membershipId: newMembership.id,
                  amount: priceToPay,
                  method: dto.paymentMethod ?? PaymentMethod.CASH,
                  status: "PENDING",
                  notes: `[PACKAGE_CHANGE:${current.id}] Đổi gói ${current.package.name} sang ${pkg.name}; giá trị còn lại ${creditAmount} VND${actor.role === "STAFF" ? ` [STAFF_POS:${actor.id}]` : ""}`,
                },
              })
            : null;

        await tx.invoice.create({
          data: {
            invoiceNumber: paymentCode,
            memberId,
            membershipId: newMembership.id,
            paymentId: payment?.id,
            subtotal: pkg.price,
            discount: discountAmount,
            total: priceToPay,
            status: priceToPay > 0 ? "ISSUED" : "PAID",
            issuedAt: now,
            dueDate: payment ? new Date(now.getTime() + 7 * dayMs) : null,
          },
        });

        if (!payment) {
          await tx.notification.create({
            data: {
              memberId,
              title: "Đã đổi gói tập",
              content:
                refundAmount > 0
                  ? `Gói ${pkg.name} đã được kích hoạt. Vui lòng liên hệ lễ tân để nhận khoản hoàn thủ công ${refundAmount.toLocaleString("vi-VN")} VND.`
                  : `Gói ${pkg.name} đã được kích hoạt bằng giá trị còn lại của gói cũ.`,
              type: "MEMBERSHIP",
              link: "/member/membership",
            },
          });
        }

        return { membership: newMembership, payment };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await this.auditService.log({
      userId: actor.id,
      action: "MEMBERSHIP_CHANGE",
      entity: "Membership",
      entityId: result.membership.id,
      metadata: {
        oldMembershipId: current.id,
        newMembershipId: result.membership.id,
        oldPackageId: current.packageId,
        newPackageId: pkg.id,
        remainingDays,
        creditAmount,
        refundAmount,
        priceToPay,
        paymentCode: result.payment?.code ?? null,
      },
    });

    let activated = priceToPay === 0;
    let membership = result.membership;
    let payment = result.payment;
    let invoiceEmailSent: boolean | null = null;
    if (payment?.method === PaymentMethod.CASH) {
      const confirmed = await this.paymentsService.confirm(
        payment.id,
        { id: actor.id, role: actor.role },
        {},
      );
      activated = true;
      membership = confirmed.membership ?? membership;
      payment = confirmed.payment;
      invoiceEmailSent = confirmed.invoiceEmailSent ?? null;
    }

    return {
      message: activated
        ? "Đã đổi gói thành công"
        : "Đã tạo yêu cầu đổi gói, chờ xác nhận thanh toán",
      activated,
      membership,
      payment: payment
        ? {
            id: payment.id,
            code: payment.code,
            amount: Number(payment.amount),
            method: payment.method as "CASH" | "BANK_TRANSFER",
            status: payment.status,
          }
        : null,
      remainingDays,
      creditAmount,
      priceToPay,
      refundAmount,
      invoiceEmailSent,
    };
  }

  private async genPaymentCode(): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `INV-${year}-`;
    const last = await this.prisma.payment.findFirst({
      where: { code: { startsWith: prefix } },
      orderBy: { code: "desc" },
      select: { code: true },
    });
    let sequence = last ? parseInt(last.code.slice(prefix.length), 10) || 0 : 0;
    for (let i = 0; i < 500; i++) {
      sequence += 1;
      const code = `${prefix}${String(sequence).padStart(4, "0")}`;
      const [payment, invoice] = await Promise.all([
        this.prisma.payment.findUnique({
          where: { code },
          select: { id: true },
        }),
        this.prisma.invoice.findUnique({
          where: { invoiceNumber: code },
          select: { id: true },
        }),
      ]);
      if (!payment && !invoice) return code;
    }
    return `${prefix}${Date.now()}`;
  }
}
