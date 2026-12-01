import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { SessionType, TrainerStatus } from "../../common/constants/db-enums";
import { PrismaService } from "../../prisma/prisma.service";
import {
  assertInScope,
  branchFilter,
  resolveOwnerScope,
  type OwnerScope,
} from "../../common/utils/partner-scope";

/** Buổi tập thuộc cơ sở: theo phòng; buổi chưa gắn phòng thì theo cơ sở chính của PT */
function sessionBranchWhere(branchId: string): Prisma.TrainingScheduleWhereInput {
  return {
    OR: [
      { room: { is: { branchId } } },
      { roomId: null, trainer: { is: { branchId } } },
    ],
  };
}
import { AuditService } from "../audit-logs/audit-logs.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  CancelSessionDto,
  CreateProgressDto,
  CreateSessionDto,
  SessionQueryDto,
  UpdateProgressDto,
  UpdateSessionDto,
} from "./dto/session.dto";

/** Các vai trò được quản lý lịch (create/edit/cancel/complete) */
const MANAGE_ROLES = ["ADMIN", "MANAGER", "STAFF", "TRAINER"];
/** Chỉ ADMIN/MANAGER mới được tạo lịch trong quá khứ */
const PAST_ALLOWED_ROLES = ["ADMIN", "MANAGER"];

@Injectable()
export class SchedulesService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private notificationsService: NotificationsService,
  ) {}

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Phạm vi đối tác: lịch tập thuộc phòng gym của PT phụ trách (Trainer.ownerPartnerId)
  // ---------------------------------------------------------------------------

  private scopeFor(role?: string, userId?: string) {
    return resolveOwnerScope(this.prisma, { id: userId, role });
  }

  /** Admin/nhân viên/đối tác chỉ thao tác buổi tập thuộc phạm vi của mình (PT & hội viên tự giới hạn riêng) */
  private async assertSessionScope(sessionId: string, role?: string, userId?: string) {
    if (role === "TRAINER" || role === "MEMBER") return;
    const scope = await this.scopeFor(role, userId);
    const session = await this.prisma.trainingSchedule.findUnique({
      where: { id: sessionId },
      select: { trainer: { select: { ownerPartnerId: true } } },
    });
    if (!session) throw new NotFoundException("Không tìm thấy buổi tập.");
    assertInScope(session.trainer?.ownerPartnerId, scope, "Không tìm thấy buổi tập.");
  }

  /** PT, hội viên, phòng tập của một buổi phải cùng phạm vi với người thao tác */
  private async assertRefsInScope(
    refs: { trainerId?: string | null; memberId?: string | null; roomId?: string | null },
    role?: string,
    userId?: string,
  ) {
    if (role === "TRAINER" || role === "MEMBER") return;
    const scope = await this.scopeFor(role, userId);
    if (refs.trainerId) {
      const t = await this.prisma.trainer.findUnique({ where: { id: refs.trainerId }, select: { ownerPartnerId: true } });
      if (!t) throw new NotFoundException("Không tìm thấy huấn luyện viên.");
      assertInScope(t.ownerPartnerId, scope, "Không tìm thấy huấn luyện viên.");
    }
    if (refs.memberId) {
      const m = await this.prisma.member.findUnique({ where: { id: refs.memberId }, select: { ownerPartnerId: true } });
      if (!m) throw new NotFoundException("Không tìm thấy hội viên.");
      assertInScope(m.ownerPartnerId, scope, "Không tìm thấy hội viên.");
    }
    if (refs.roomId) {
      const r = await this.prisma.room.findUnique({ where: { id: refs.roomId }, select: { ownerPartnerId: true } });
      if (!r) throw new NotFoundException("Không tìm thấy phòng tập.");
      assertInScope(r.ownerPartnerId, scope, "Không tìm thấy phòng tập.");
    }
  }

  private async resolveMemberByUserId(userId: string) {
    const member = await this.prisma.member.findUnique({ where: { userId } });
    if (!member)
      throw new ForbiddenException(
        "Tài khoản này không gắn với hồ sơ hội viên.",
      );
    return member;
  }

  private async resolveTrainerByUserId(userId: string) {
    const trainer = await this.prisma.trainer.findUnique({ where: { userId } });
    if (!trainer)
      throw new ForbiddenException(
        "Tài khoản này không gắn với hồ sơ huấn luyện viên.",
      );
    return trainer;
  }

  private assertValidTime(start: Date, end: Date) {
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new BadRequestException("Thời gian buổi tập không hợp lệ.");
    }
    if (start >= end) {
      throw new BadRequestException(
        "Thời gian kết thúc phải sau thời gian bắt đầu.",
      );
    }
  }

  private async checkTrainerConflict(
    trainerId: string,
    start: Date,
    end: Date,
    excludeId?: string,
  ) {
    const conflict = await this.prisma.trainingSchedule.findFirst({
      where: {
        trainerId,
        status: "SCHEDULED",
        id: excludeId ? { not: excludeId } : undefined,
        OR: [{ startTime: { lt: end }, endTime: { gt: start } }],
      },
      select: { id: true, title: true, startTime: true, endTime: true },
    });
    if (conflict) {
      const fmt = (d: Date) => d.toLocaleString("vi-VN");
      throw new ConflictException(
        `Huấn luyện viên đã có buổi tập trùng thời gian (${fmt(conflict.startTime)} - ${fmt(conflict.endTime)} - ${conflict.title}).`,
      );
    }
  }

  private async checkMemberConflict(
    memberId: string,
    start: Date,
    end: Date,
    excludeId?: string,
  ) {
    const conflict = await this.prisma.trainingSchedule.findFirst({
      where: {
        memberId,
        status: "SCHEDULED",
        id: excludeId ? { not: excludeId } : undefined,
        OR: [{ startTime: { lt: end }, endTime: { gt: start } }],
      },
      select: { id: true, title: true, startTime: true, endTime: true },
    });
    if (conflict) {
      const fmt = (d: Date) => d.toLocaleString("vi-VN");
      throw new ConflictException(
        `Hội viên đã có buổi tập trùng thời gian (${fmt(conflict.startTime)} - ${fmt(conflict.endTime)} - ${conflict.title}).`,
      );
    }
  }

  /** STEP 7 — chặn trùng 2 buổi cùng phòng, cùng khung giờ */
  private async checkRoomConflict(
    roomId: string,
    start: Date,
    end: Date,
    excludeId?: string,
  ) {
    const conflict = await this.prisma.trainingSchedule.findFirst({
      where: {
        roomId,
        status: "SCHEDULED",
        id: excludeId ? { not: excludeId } : undefined,
        OR: [{ startTime: { lt: end }, endTime: { gt: start } }],
      },
      select: { id: true, title: true, startTime: true, endTime: true },
    });
    if (conflict) {
      const fmt = (d: Date) => d.toLocaleString("vi-VN");
      throw new ConflictException(
        `Phòng đã có buổi tập trùng thời gian (${fmt(conflict.startTime)} - ${fmt(conflict.endTime)} - ${conflict.title}).`,
      );
    }
  }

  /** Phòng phải tồn tại và ở trạng thái AVAILABLE */
  private async validateRoomAvailable(roomId: string) {
    const room = await this.prisma.room.findUnique({ where: { id: roomId } });
    if (!room) throw new NotFoundException("Không tìm thấy phòng tập.");
    if (room.status !== "AVAILABLE") {
      throw new BadRequestException(
        "Phòng tập đang không ở trạng thái sẵn sàng (AVAILABLE), không thể đặt lịch.",
      );
    }
    return room;
  }

  private validateStatusTransition(
    current: string,
    target: "cancel" | "complete",
  ) {
    if (current !== "SCHEDULED") {
      const label = target === "cancel" ? "hủy" : "hoàn thành";
      throw new BadRequestException(
        current === "CANCELLED"
          ? `Buổi tập này đã bị hủy trước đó.`
          : current === "COMPLETED"
            ? `Buổi tập này đã được hoàn thành trước đó.`
            : `Chỉ có thể ${label} buổi tập đang ở trạng thái chờ (SCHEDULED).`,
      );
    }
  }

  /** Kiểm tra HLV còn hoạt động + trả về để phục vụ tạo lịch */
  private async getEligibleTrainer(trainerId: string) {
    const trainer = await this.prisma.trainer.findUnique({
      where: { id: trainerId },
      include: { user: { select: { fullName: true } } },
    });
    if (!trainer)
      throw new NotFoundException("Không tìm thấy huấn luyện viên.");
    if (trainer.status !== TrainerStatus.ACTIVE) {
      throw new BadRequestException(
        "Huấn luyện viên đang không hoạt động, không thể đặt lịch mới.",
      );
    }
    return trainer;
  }

  private async getEligibleMember(memberId?: string) {
    if (!memberId) return null;
    const member = await this.prisma.member.findUnique({
      where: { id: memberId },
    });
    if (!member) throw new NotFoundException("Không tìm thấy hội viên.");
    if (member.status !== "ACTIVE") {
      throw new BadRequestException(
        "Hội viên đang không hoạt động, không thể đặt lịch.",
      );
    }
    return member;
  }

  private async ensurePersonalAssignment(trainerId: string, memberId: string) {
    const assignment = await this.prisma.trainerMember.findFirst({
      where: { trainerId, memberId, status: "ACTIVE" },
    });
    if (!assignment) {
      throw new BadRequestException(
        "Huấn luyện viên chưa được gán cho hội viên này. Hãy phân công HLV trước khi đặt buổi kèm riêng (PT).",
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Backward-compatible GET /schedules (trang lịch cũ + public)
  // ---------------------------------------------------------------------------

  async findAll(scope: OwnerScope = null) {
    const branchId = await branchFilter(this.prisma, scope);
    return this.prisma.trainingSchedule.findMany({
      where: {
        trainer: { is: { ownerPartnerId: scope } },
        ...(branchId ? sessionBranchWhere(branchId) : {}),
      },
      include: {
        trainer: {
          include: {
            user: { select: { fullName: true, phone: true, avatarUrl: true } },
          },
        },
        member: {
          select: { id: true, code: true, fullName: true, phone: true },
        },
        room: { select: { id: true, name: true } },
      },
      orderBy: { startTime: "asc" },
    });
  }

  async findOne(id: string, scope: OwnerScope = null) {
    const session = await this.prisma.trainingSchedule.findUnique({
      where: { id },
      include: {
        trainer: { include: { user: true } },
        member: true,
        room: true,
      },
    });
    if (!session) throw new NotFoundException("Không tìm thấy buổi tập.");
    assertInScope(session.trainer?.ownerPartnerId, scope, "Không tìm thấy buổi tập.");
    return session;
  }

  // ---------------------------------------------------------------------------
  // Query (admin / staff / trainer)
  // ---------------------------------------------------------------------------

  async findAllSessions(
    query: SessionQueryDto = {},
    role?: string,
    userId?: string,
  ) {
    const {
      page = 1,
      limit = 100,
      search,
      from,
      to,
      trainerId,
      memberId,
      status,
      type,
    } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.TrainingScheduleWhereInput = {};
    // Đối tác chỉ thấy lịch của PT phòng mình; hệ thống chỉ thấy lịch PT Gym Master
    if (role !== "TRAINER") {
      const ownerScope = await this.scopeFor(role, userId);
      where.trainer = { is: { ownerPartnerId: ownerScope } };
      // Cơ sở của nhân viên / cơ sở chủ đối tác đang chọn
      const branchId = await branchFilter(this.prisma, ownerScope);
      if (branchId) where.AND = [sessionBranchWhere(branchId)];
    }

    // TRAINER chỉ xem được lịch của chính mình — backend enforce
    if (role === "TRAINER" && userId) {
      const trainer = await this.resolveTrainerByUserId(userId);
      where.trainerId = trainer.id;
    } else if (trainerId) {
      where.trainerId = trainerId;
    }

    if (memberId) where.memberId = memberId;
    if (status) where.status = status;
    if (type) where.type = type;

    if (from && to) {
      where.OR = [
        { startTime: { lt: new Date(to) }, endTime: { gt: new Date(from) } },
      ];
    } else if (from) {
      where.OR = [{ endTime: { gte: new Date(from) } }];
    } else if (to) {
      where.OR = [{ startTime: { lte: new Date(to) } }];
    }

    if (search) {
      // Nối thêm (không ghi đè) — giữ điều kiện lọc cơ sở đã đặt ở trên
      where.AND = [
        ...((where.AND as Prisma.TrainingScheduleWhereInput[] | undefined) ?? []),
        {
          OR: [
            { title: { contains: search } },
            { member: { fullName: { contains: search } } },
            { member: { code: { contains: search } } },
            { trainer: { user: { fullName: { contains: search } } } },
          ],
        },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.trainingSchedule.findMany({
        where,
        include: this.sessionInclude(),
        orderBy: { startTime: "asc" },
        skip,
        take: limit,
      }),
      this.prisma.trainingSchedule.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  private sessionInclude() {
    return {
      trainer: {
        include: {
          user: {
            select: { id: true, fullName: true, phone: true, avatarUrl: true },
          },
        },
      },
      member: {
        select: {
          id: true,
          code: true,
          fullName: true,
          phone: true,
          avatarUrl: true,
        },
      },
      room: { select: { id: true, name: true, capacity: true } },
      _count: { select: { bookings: true } },
    } satisfies Prisma.TrainingScheduleInclude;
  }

  async findOneSession(id: string, role?: string, userId?: string) {
    await this.assertSessionScope(id, role, userId);
    const session = await this.prisma.trainingSchedule.findUnique({
      where: { id },
      include: {
        ...this.sessionInclude(),
        progressNotes: {
          include: {
            trainer: {
              include: {
                user: { select: { id: true, fullName: true, avatarUrl: true } },
              },
            },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!session) throw new NotFoundException("Không tìm thấy buổi tập.");

    // Quyền xem: trainer chỉ xem của mình; member chỉ xem của mình
    if (role === "TRAINER" && userId) {
      const trainer = await this.resolveTrainerByUserId(userId);
      if (session.trainerId !== trainer.id) {
        throw new ForbiddenException(
          "Bạn không có quyền xem buổi tập của HLV khác.",
        );
      }
    }
    if (role === "MEMBER" && userId) {
      const member = await this.resolveMemberByUserId(userId);
      // Hội viên được xem cả ca nhóm mình đã đăng ký (memberId của ca nhóm = null)
      const isBooked =
        session.memberId === member.id ||
        !!(await this.prisma.classBooking.findUnique({
          where: {
            scheduleId_memberId: { scheduleId: id, memberId: member.id },
          },
          select: { id: true },
        }));
      if (!isBooked) {
        throw new ForbiddenException(
          "Bạn chỉ được xem lịch tập của chính mình.",
        );
      }
    }

    return session;
  }

  // ---------------------------------------------------------------------------
  // Create / Update / Cancel / Complete / Delete
  // ---------------------------------------------------------------------------

  async createSession(dto: CreateSessionDto, role: string, actorId?: string) {
    await this.assertRefsInScope(dto, role, actorId);
    const start = new Date(dto.startTime);
    const end = new Date(dto.endTime);
    this.assertValidTime(start, end);

    // Không cho tạo lịch ở thời điểm đã qua, kể cả ADMIN/MANAGER.
    if (start < new Date()) {
      throw new BadRequestException("Không thể tạo lịch trong quá khứ.");
    }

    const trainer = await this.getEligibleTrainer(dto.trainerId);
    const type = dto.type ?? SessionType.PERSONAL_TRAINING;
    // Ca nhóm không giữ memberId 1:1 — thành viên nằm ở ClassBooking (tự book / HLV gán)
    const member =
      type === SessionType.GROUP_CLASS
        ? null
        : await this.getEligibleMember(dto.memberId);

    if (type === SessionType.PERSONAL_TRAINING) {
      if (!member) {
        throw new BadRequestException(
          "Buổi tập kèm riêng (PT) bắt buộc phải chọn hội viên.",
        );
      }
      await this.ensurePersonalAssignment(dto.trainerId, member.id);
    }

    if (member) await this.checkMemberConflict(member.id, start, end);
    await this.checkTrainerConflict(dto.trainerId, start, end);

    // Sức chứa chỉ có ý nghĩa với ca nhóm (GROUP_CLASS)
    const capacity =
      type === SessionType.GROUP_CLASS ? (dto.capacity ?? null) : null;

    const roomId = dto.roomId ?? null;

    if (roomId) {
      await this.validateRoomAvailable(roomId);
      await this.checkRoomConflict(roomId, start, end);
    }

    const session = await this.prisma.$transaction(async (tx) => {
      const membershipId =
        type === SessionType.PERSONAL_TRAINING && member
          ? await this.reservePtQuota(tx, member.id, start)
          : null;
      return tx.trainingSchedule.create({
        data: {
          title: dto.title,
          trainerId: dto.trainerId,
          memberId: member?.id ?? null,
          membershipId,
          roomId,
          type,
          capacity,
          startTime: start,
          endTime: end,
          status: "SCHEDULED",
          description: dto.description ?? null,
          notes: dto.notes ?? null,
        },
        include: this.sessionInclude(),
      });
    });

    // Thông báo cho hội viên nếu có
    if (member) {
      await this.notificationsService.create({
        memberId: member.id,
        title: "Buổi tập mới đã được đặt 📅",
        content: `${dto.title} cùng ${trainer.user?.fullName ?? "huấn luyện viên"} lúc ${start.toLocaleString("vi-VN")}.`,
        type: "SCHEDULE",
        link: "/member/schedule",
        referenceType: "SCHEDULE_CREATE",
        referenceId: session.id,
      });
    }

    await this.auditService.log({
      userId: actorId,
      action: "SCHEDULE_CREATE",
      entity: "TrainingSchedule",
      entityId: session.id,
      metadata: {
        title: dto.title,
        type,
        trainerId: dto.trainerId,
        memberId: member?.id ?? null,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
      },
    });

    return { message: "Tạo buổi tập thành công.", session };
  }

  async updateSession(
    id: string,
    dto: UpdateSessionDto,
    role: string,
    actorId?: string,
  ) {
    await this.assertSessionScope(id, role, actorId);
    await this.assertRefsInScope(dto, role, actorId);
    const existing = await this.prisma.trainingSchedule.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException("Không tìm thấy buổi tập.");
    if (existing.status !== "SCHEDULED") {
      throw new BadRequestException(
        "Chỉ có thể chỉnh sửa buổi tập đang ở trạng thái chờ (SCHEDULED).",
      );
    }

    const start = dto.startTime ? new Date(dto.startTime) : existing.startTime;
    const end = dto.endTime ? new Date(dto.endTime) : existing.endTime;
    this.assertValidTime(start, end);

    if (start < new Date() && !PAST_ALLOWED_ROLES.includes(role)) {
      throw new BadRequestException(
        "Không thể dời lịch về quá khứ. Chỉ Admin/Quản lý có quyền này.",
      );
    }

    const trainerId = dto.trainerId ?? existing.trainerId;
    if (trainerId !== existing.trainerId) {
      await this.getEligibleTrainer(trainerId);
    }
    await this.getEligibleTrainer(trainerId);

    const type = dto.type ?? existing.type;
    // Ca nhóm không giữ memberId 1:1 — thành viên nằm ở ClassBooking
    // (kể cả khi sửa PT → lớp nhóm: tự động bỏ hội viên 1:1 cũ)
    const memberId =
      type === SessionType.GROUP_CLASS
        ? null
        : dto.memberId !== undefined
          ? dto.memberId
          : existing.memberId;
    const member = await this.getEligibleMember(memberId ?? undefined);

    if (type === SessionType.PERSONAL_TRAINING && member) {
      await this.ensurePersonalAssignment(trainerId, member.id);
    }
    if (type === SessionType.PERSONAL_TRAINING && !member) {
      throw new BadRequestException(
        "Buổi tập kèm riêng (PT) bắt buộc phải chọn hội viên.",
      );
    }

    if (member) await this.checkMemberConflict(member.id, start, end, id);
    await this.checkTrainerConflict(trainerId, start, end, id);

    // Validate phòng / trùng phòng khi cập nhật
    const roomId = dto.roomId !== undefined ? dto.roomId : existing.roomId;

    if (roomId) {
      await this.validateRoomAvailable(roomId);
      await this.checkRoomConflict(roomId, start, end, id);
    }

    // Sức chứa ca nhóm: không đổi kiểu khi còn đăng ký, không thu nhỏ dưới số đã đăng ký
    const capacity =
      type === SessionType.GROUP_CLASS
        ? dto.capacity !== undefined
          ? dto.capacity
          : existing.capacity
        : null;
    const bookedNow = await this.prisma.classBooking.count({
      where: { scheduleId: id },
    });
    if (bookedNow > 0 && type !== SessionType.GROUP_CLASS) {
      throw new BadRequestException(
        `Ca tập còn ${bookedNow} hội viên đăng ký, không thể đổi sang buổi riêng.`,
      );
    }
    if (capacity !== null && capacity < bookedNow) {
      throw new BadRequestException(
        `Ca tập đã có ${bookedNow} hội viên đăng ký, sức chứa không được nhỏ hơn.`,
      );
    }

    const session = await this.prisma.$transaction(async (tx) => {
      const membershipId =
        type === SessionType.PERSONAL_TRAINING && member
          ? await this.reservePtQuota(tx, member.id, start, id)
          : null;
      return tx.trainingSchedule.update({
        where: { id },
        data: {
          trainerId,
          memberId: member?.id ?? null,
          membershipId,
          roomId,
          type,
          capacity,
          title: dto.title ?? existing.title,
          description:
            dto.description !== undefined
              ? dto.description
              : existing.description,
          notes: dto.notes !== undefined ? dto.notes : existing.notes,
          startTime: start,
          endTime: end,
        },
        include: this.sessionInclude(),
      });
    });

    await this.auditService.log({
      userId: actorId,
      action: "SCHEDULE_UPDATE",
      entity: "TrainingSchedule",
      entityId: id,
      metadata: {
        fields: Object.keys(dto),
        fromStart: existing.startTime.toISOString(),
        toStart: start.toISOString(),
        fromEnd: existing.endTime.toISOString(),
        toEnd: end.toISOString(),
      },
    });

    return { message: "Cập nhật buổi tập thành công.", session };
  }

  async cancelSession(
    id: string,
    dto: CancelSessionDto,
    role: string,
    userId?: string,
  ) {
    await this.assertSessionScope(id, role, userId);
    const existing = await this.prisma.trainingSchedule.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException("Không tìm thấy buổi tập.");

    // TRAINER chỉ được hủy buổi của chính mình
    if (role === "TRAINER") {
      const trainer = await this.resolveTrainerByUserId(userId!);
      if (existing.trainerId !== trainer.id) {
        throw new ForbiddenException(
          "Bạn chỉ được hủy buổi tập của chính mình.",
        );
      }
    } else if (!MANAGE_ROLES.includes(role)) {
      throw new ForbiddenException("Không có quyền hủy buổi tập.");
    }

    this.validateStatusTransition(existing.status, "cancel");

    const session = await this.prisma.trainingSchedule.update({
      where: { id },
      data: {
        status: "CANCELLED",
        cancellationNote: dto.cancellationNote ?? null,
      },
      include: this.sessionInclude(),
    });

    await this.auditService.log({
      userId,
      action: "SCHEDULE_CANCEL",
      entity: "TrainingSchedule",
      entityId: id,
      metadata: {
        from: existing.status,
        to: "CANCELLED",
        reason: dto.cancellationNote ?? null,
      },
    });

    return { message: "Đã hủy buổi tập. Lịch sử được giữ lại.", session };
  }

  async completeSession(id: string, role: string, userId?: string) {
    await this.assertSessionScope(id, role, userId);
    const existing = await this.prisma.trainingSchedule.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException("Không tìm thấy buổi tập.");

    if (role === "TRAINER") {
      const trainer = await this.resolveTrainerByUserId(userId!);
      if (existing.trainerId !== trainer.id) {
        throw new ForbiddenException(
          "Bạn chỉ được hoàn thành buổi tập của chính mình.",
        );
      }
    } else if (!MANAGE_ROLES.includes(role)) {
      throw new ForbiddenException("Không có quyền hoàn thành buổi tập.");
    }

    this.validateStatusTransition(existing.status, "complete");

    const session = await this.prisma.$transaction(async (tx) => {
      if (existing.membershipId) {
        await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
          SELECT id
          FROM dbo.Membership WITH (UPDLOCK, HOLDLOCK)
          WHERE id = ${existing.membershipId}
        `);
        const membership = await tx.membership.findUnique({
          where: { id: existing.membershipId },
          select: { ptSessionsIncluded: true, ptSessionsUsed: true },
        });
        if (!membership || membership.ptSessionsIncluded === null) {
          throw new ConflictException(
            "Không tìm thấy quota PT gắn với hợp đồng này",
          );
        }
        if (membership.ptSessionsUsed >= membership.ptSessionsIncluded) {
          throw new ConflictException(
            "Quota PT đã hết; không thể ghi nhận thêm buổi đã dùng",
          );
        }
        await tx.membership.update({
          where: { id: existing.membershipId },
          data: { ptSessionsUsed: { increment: 1 } },
        });
      }
      const updated = await tx.trainingSchedule.updateMany({
        where: { id, status: "SCHEDULED" },
        data: { status: "COMPLETED", completedAt: new Date() },
      });
      if (updated.count !== 1) {
        throw new ConflictException(
          "Buổi tập vừa được xử lý bởi một thao tác khác",
        );
      }
      return tx.trainingSchedule.findUniqueOrThrow({
        where: { id },
        include: this.sessionInclude(),
      });
    });

    await this.auditService.log({
      userId,
      action: "SCHEDULE_COMPLETE",
      entity: "TrainingSchedule",
      entityId: id,
      metadata: { from: existing.status, to: "COMPLETED" },
    });

    return { message: "Đã đánh dấu buổi tập hoàn thành.", session };
  }

  private async reservePtQuota(
    tx: Prisma.TransactionClient,
    memberId: string,
    sessionStart: Date,
    excludeScheduleId?: string,
  ) {
    const candidate = await tx.membership.findFirst({
      where: {
        memberId,
        status: "ACTIVE",
        startDate: { lte: sessionStart },
        endDate: { gte: sessionStart },
        ptSessionsIncluded: { not: null },
        OR: [
          { freezeStartedAt: null },
          { freezeEndsAt: null },
          { freezeStartedAt: { gt: sessionStart } },
          { freezeEndsAt: { lt: sessionStart } },
        ],
      },
      orderBy: { startDate: "desc" },
      select: { id: true },
    });
    if (!candidate) return null;

    await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT id
      FROM dbo.Membership WITH (UPDLOCK, HOLDLOCK)
      WHERE id = ${candidate.id}
    `);
    const membership = await tx.membership.findUnique({
      where: { id: candidate.id },
      select: { ptSessionsIncluded: true, ptSessionsUsed: true },
    });
    if (!membership?.ptSessionsIncluded) {
      throw new ConflictException("Quota PT trong hợp đồng không hợp lệ");
    }

    const [completedSchedules, scheduledReservations] = await Promise.all([
      tx.trainingSchedule.count({
        where: {
          membershipId: candidate.id,
          type: SessionType.PERSONAL_TRAINING,
          status: "COMPLETED",
        },
      }),
      tx.trainingSchedule.count({
        where: {
          membershipId: candidate.id,
          type: SessionType.PERSONAL_TRAINING,
          status: "SCHEDULED",
          id: excludeScheduleId ? { not: excludeScheduleId } : undefined,
        },
      }),
    ]);
    const used = Math.max(membership.ptSessionsUsed, completedSchedules);
    if (used + scheduledReservations >= membership.ptSessionsIncluded) {
      throw new ConflictException(
        "Quota buổi PT của hợp đồng đã được sử dụng hoặc đặt hết",
      );
    }
    return candidate.id;
  }

  async removeSession(id: string, actorId?: string) {
    const existing = await this.prisma.trainingSchedule.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException("Không tìm thấy buổi tập.");

    await this.prisma.trainingSchedule.delete({ where: { id } });

    await this.auditService.log({
      userId: actorId,
      action: "SCHEDULE_DELETE",
      entity: "TrainingSchedule",
      entityId: id,
      metadata: {
        title: existing.title,
        status: existing.status,
        startTime: existing.startTime.toISOString(),
      },
    });

    return { message: "Đã xóa buổi tập (chỉ Admin)." };
  }

  // ---------------------------------------------------------------------------
  // Member portal
  // ---------------------------------------------------------------------------

  async getMySessions(userId: string, query: SessionQueryDto = {}) {
    const member = await this.resolveMemberByUserId(userId);

    // Lịch của tôi: buổi được gán thẳng + ca nhóm tôi đã đăng ký
    const and: Prisma.TrainingScheduleWhereInput[] = [
      {
        OR: [
          { memberId: member.id },
          { bookings: { some: { memberId: member.id } } },
        ],
      },
    ];
    const where: Prisma.TrainingScheduleWhereInput = { AND: and };
    if (query.status) where.status = query.status;

    if (query.from && query.to) {
      and.push({
        OR: [
          {
            startTime: { lt: new Date(query.to) },
            endTime: { gt: new Date(query.from) },
          },
        ],
      });
    } else if (query.from) {
      and.push({ endTime: { gte: new Date(query.from) } });
    } else if (query.to) {
      and.push({ startTime: { lte: new Date(query.to) } });
    }

    const data = await this.prisma.trainingSchedule.findMany({
      where,
      include: this.sessionInclude(),
      orderBy: { startTime: "asc" },
      take: query.limit ?? 100,
    });

    const now = new Date();
    const upcoming = data.filter(
      (s) => s.startTime >= now && s.status === "SCHEDULED",
    ).length;

    return { data, upcoming };
  }

  async getMyUpcoming(userId: string) {
    const member = await this.resolveMemberByUserId(userId);
    const now = new Date();

    const data = await this.prisma.trainingSchedule.findMany({
      where: {
        AND: [
          {
            OR: [
              { memberId: member.id },
              { bookings: { some: { memberId: member.id } } },
            ],
          },
          { startTime: { gte: now }, status: "SCHEDULED" },
        ],
      },
      include: this.sessionInclude(),
      orderBy: { startTime: "asc" },
      take: 50,
    });

    return { data, upcoming: data.length };
  }

  // ---------------------------------------------------------------------------
  // Trainer portal
  // ---------------------------------------------------------------------------

  async getTrainerSessions(userId: string, query: SessionQueryDto = {}) {
    const trainer = await this.resolveTrainerByUserId(userId);

    const where: Prisma.TrainingScheduleWhereInput = { trainerId: trainer.id };
    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;
    if (query.search) {
      where.OR = [
        { title: { contains: query.search } },
        { member: { fullName: { contains: query.search } } },
        { member: { code: { contains: query.search } } },
      ];
    }
    if (query.from && query.to) {
      where.OR = [
        {
          startTime: { lt: new Date(query.to) },
          endTime: { gt: new Date(query.from) },
        },
      ];
    } else if (query.from) {
      where.OR = [{ endTime: { gte: new Date(query.from) } }];
    } else if (query.to) {
      where.OR = [{ startTime: { lte: new Date(query.to) } }];
    }

    const data = await this.prisma.trainingSchedule.findMany({
      where,
      include: this.sessionInclude(),
      orderBy: { startTime: "asc" },
      take: query.limit ?? 200,
    });

    const now = new Date();
    const dayStart = new Date(now);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(now);
    dayEnd.setHours(24, 0, 0, 0);
    return {
      data,
      stats: {
        today: data.filter(
          (s) => s.startTime >= dayStart && s.startTime < dayEnd,
        ).length,
        upcoming: data.filter(
          (s) => s.startTime >= now && s.status === "SCHEDULED",
        ).length,
        completed: data.filter((s) => s.status === "COMPLETED").length,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Training progress (ghi chú buổi tập)
  // ---------------------------------------------------------------------------

  async getProgress(sessionId: string, role?: string, userId?: string) {
    await this.assertSessionScope(sessionId, role, userId);
    const session = await this.prisma.trainingSchedule.findUnique({
      where: { id: sessionId },
      select: { id: true, trainerId: true, memberId: true },
    });
    if (!session) throw new NotFoundException("Không tìm thấy buổi tập.");

    if (role === "TRAINER") {
      const trainer = await this.resolveTrainerByUserId(userId!);
      if (session.trainerId !== trainer.id) {
        throw new ForbiddenException(
          "Bạn chỉ được xem ghi chú buổi tập của chính mình.",
        );
      }
    }
    if (role === "MEMBER") {
      const member = await this.resolveMemberByUserId(userId!);
      if (session.memberId !== member.id) {
        throw new ForbiddenException(
          "Bạn chỉ được xem ghi chú buổi tập của chính mình.",
        );
      }
    }

    return this.prisma.trainingProgress.findMany({
      where: { sessionId },
      include: {
        trainer: {
          include: {
            user: { select: { id: true, fullName: true, avatarUrl: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async addProgress(
    sessionId: string,
    dto: CreateProgressDto,
    role: string,
    userId?: string,
  ) {
    await this.assertSessionScope(sessionId, role, userId);
    const session = await this.prisma.trainingSchedule.findUnique({
      where: { id: sessionId },
      select: { id: true, trainerId: true, memberId: true },
    });
    if (!session) throw new NotFoundException("Không tìm thấy buổi tập.");
    if (!session.memberId) {
      throw new BadRequestException(
        "Buổi tập này không gắn với hội viên nào, không thể ghi chú tiến trình.",
      );
    }

    let trainerId = "";
    if (role === "TRAINER") {
      const trainer = await this.resolveTrainerByUserId(userId!);
      if (session.trainerId !== trainer.id) {
        throw new ForbiddenException(
          "Bạn chỉ được ghi chú buổi tập của chính mình.",
        );
      }
      trainerId = trainer.id;
    } else if (MANAGE_ROLES.includes(role)) {
      trainerId = session.trainerId;
    } else {
      throw new ForbiddenException("Không có quyền ghi chú buổi tập.");
    }

    const progress = await this.prisma.trainingProgress.create({
      data: {
        sessionId,
        memberId: session.memberId,
        trainerId,
        note: dto.note,
        performance: dto.performance ?? null,
        recommendation: dto.recommendation ?? null,
      },
      include: {
        trainer: {
          include: {
            user: { select: { id: true, fullName: true, avatarUrl: true } },
          },
        },
      },
    });

    if (session.memberId) {
      await this.notificationsService.create({
        memberId: session.memberId,
        title: "HLV đã ghi chú buổi tập của bạn 📝",
        content: dto.performance || dto.note,
        type: "SCHEDULE",
        link: "/member/schedule",
        referenceType: "TRAINING_PROGRESS",
        referenceId: progress.id,
      });

      await this.notificationsService.notifyAdmins(
        {
          type: "SCHEDULE",
          aboutMemberId: session.memberId,
          title: "HLV cập nhật tiến độ tập luyện 📝",
          content: `HLV ${progress.trainer?.user?.fullName || "HLV"} đã cập nhật ghi chú buổi tập cho hội viên.`,
          link: "/admin/schedules",
          referenceType: "TRAINING_PROGRESS",
          referenceId: progress.id,
        },
        userId,
      );
    }

    return { message: "Đã lưu ghi chú buổi tập.", progress };
  }

  async updateProgress(
    progressId: string,
    dto: UpdateProgressDto,
    role: string,
    userId?: string,
  ) {
    const progress = await this.prisma.trainingProgress.findUnique({
      where: { id: progressId },
    });
    if (!progress)
      throw new NotFoundException("Không tìm thấy ghi chú buổi tập.");

    if (role === "TRAINER") {
      const trainer = await this.resolveTrainerByUserId(userId!);
      if (progress.trainerId !== trainer.id) {
        throw new ForbiddenException(
          "Bạn chỉ được chỉnh sửa ghi chú của chính mình.",
        );
      }
    } else if (role !== "ADMIN" && role !== "TRAINER") {
      throw new ForbiddenException(
        "Không có quyền chỉnh sửa ghi chú buổi tập.",
      );
    }

    const updated = await this.prisma.trainingProgress.update({
      where: { id: progressId },
      data: {
        note: dto.note ?? progress.note,
        performance:
          dto.performance !== undefined
            ? dto.performance
            : progress.performance,
        recommendation:
          dto.recommendation !== undefined
            ? dto.recommendation
            : progress.recommendation,
      },
      include: {
        trainer: {
          include: {
            user: { select: { id: true, fullName: true, avatarUrl: true } },
          },
        },
      },
    });

    return { message: "Đã cập nhật ghi chú buổi tập.", progress: updated };
  }
}
