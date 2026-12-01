import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit-logs/audit-logs.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  assertBranchInScope,
  BRANCH_BRIEF_SELECT,
  branchFilter,
  defaultBranchId,
  resolvePartnerIdForUser,
  sameId,
} from "../../common/utils/partner-scope";
import {
  AdjustShiftDto,
  BulkCreateShiftsDto,
  QueryShiftsDto,
  ShiftTemplateDto,
  UpdateShiftDto,
  UpdateShiftTemplateDto,
} from "./dto/work-shift.dto";

/** Được vào ca sớm tối đa trước giờ bắt đầu */
const CLOCK_IN_EARLY_MIN = 30;
/** Trễ/về sớm dưới ngưỡng này không tính */
const GRACE_MIN = 5;
/** Quá giờ kết thúc bấy nhiêu giờ mà chưa ra ca → "Quên ra ca" */
const FORGOT_OUT_HOURS = 2;
const MAX_SHIFT_HOURS = 16;
const MAX_RANGE_DAYS = 62;
const MIN = 60_000;

const SHIFT_SELECT = {
  id: true,
  title: true,
  startAt: true,
  endAt: true,
  status: true,
  clockInAt: true,
  clockOutAt: true,
  note: true,
  templateId: true,
  staffId: true,
  branchId: true,
  staff: { select: { id: true, fullName: true, jobTitle: true } },
  branch: { select: BRANCH_BRIEF_SELECT },
} satisfies Prisma.WorkShiftSelect;

type ShiftRow = Prisma.WorkShiftGetPayload<{ select: typeof SHIFT_SELECT }>;

export type ShiftDisplayStatus =
  | "UPCOMING"
  | "NOT_CHECKED_IN"
  | "IN_PROGRESS"
  | "FORGOT_OUT"
  | "COMPLETED"
  | "ABSENT"
  | "CANCELLED";

interface ShiftContext {
  partnerId: string;
  isOwner: boolean;
}

@Injectable()
export class WorkShiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------------------
  // Phạm vi
  // ---------------------------------------------------------------------------

  private async context(actorId: string): Promise<ShiftContext> {
    const partnerId = await resolvePartnerIdForUser(this.prisma, actorId);
    const partner = partnerId
      ? await this.prisma.partner.findUnique({
          where: { id: partnerId },
          select: { id: true, status: true, userId: true },
        })
      : null;
    if (!partner) throw new ForbiddenException("Không tìm thấy hồ sơ đối tác của tài khoản này");
    if (partner.status !== "APPROVED") {
      throw new ForbiddenException("Tài khoản đối tác chưa được duyệt hoặc đang bị khóa");
    }
    return { partnerId: partner.id, isOwner: sameId(partner.userId, actorId) };
  }

  private async ownerContext(actorId: string) {
    const ctx = await this.context(actorId);
    if (!ctx.isOwner) {
      throw new ForbiddenException("Chỉ chủ tài khoản đối tác được phân ca và chỉnh công");
    }
    return ctx;
  }

  private async findShift(partnerId: string, id: string) {
    const shift = await this.prisma.workShift.findFirst({
      where: { id, partnerId },
      select: SHIFT_SELECT,
    });
    if (!shift) throw new NotFoundException("Không tìm thấy ca làm");
    return shift;
  }

  // ---------------------------------------------------------------------------
  // Trạng thái hiển thị
  // ---------------------------------------------------------------------------

  private decorate(shift: ShiftRow, now = new Date()) {
    const start = shift.startAt.getTime();
    const end = shift.endAt.getTime();
    const t = now.getTime();
    let displayStatus: ShiftDisplayStatus;
    if (shift.status === "CANCELLED") displayStatus = "CANCELLED";
    else if (shift.status === "COMPLETED") displayStatus = "COMPLETED";
    else if (shift.status === "IN_PROGRESS") {
      displayStatus = t > end + FORGOT_OUT_HOURS * 3_600_000 ? "FORGOT_OUT" : "IN_PROGRESS";
    } else if (t > end) displayStatus = "ABSENT";
    else if (t >= start) displayStatus = "NOT_CHECKED_IN";
    else displayStatus = "UPCOMING";

    const late = shift.clockInAt ? Math.round((shift.clockInAt.getTime() - start) / MIN) : 0;
    const early = shift.clockOutAt ? Math.round((end - shift.clockOutAt.getTime()) / MIN) : 0;
    const worked =
      shift.clockInAt && shift.clockOutAt
        ? Math.max(0, Math.round((shift.clockOutAt.getTime() - shift.clockInAt.getTime()) / MIN))
        : shift.clockInAt && shift.status === "IN_PROGRESS"
          ? Math.max(0, Math.round((Math.min(t, end) - shift.clockInAt.getTime()) / MIN))
          : 0;

    return {
      ...shift,
      displayStatus,
      plannedMinutes: Math.round((end - start) / MIN),
      workedMinutes: worked,
      lateMinutes: late > GRACE_MIN ? late : 0,
      earlyLeaveMinutes: early > GRACE_MIN ? early : 0,
      canClockIn:
        shift.status === "SCHEDULED" && t >= start - CLOCK_IN_EARLY_MIN * MIN && t <= end,
      canClockOut: shift.status === "IN_PROGRESS",
    };
  }

  private parseRange(from: string, to: string) {
    const start = new Date(from);
    const end = new Date(to);
    if (!(end > start)) throw new BadRequestException("Khoảng thời gian không hợp lệ");
    if (end.getTime() - start.getTime() > MAX_RANGE_DAYS * 86_400_000) {
      throw new BadRequestException(`Chỉ xem tối đa ${MAX_RANGE_DAYS} ngày mỗi lần`);
    }
    return { start, end };
  }

  // ---------------------------------------------------------------------------
  // Mẫu ca
  // ---------------------------------------------------------------------------

  async listTemplates(actorId: string) {
    const { partnerId } = await this.context(actorId);
    return this.prisma.shiftTemplate.findMany({
      where: { partnerId },
      orderBy: [{ isActive: "desc" }, { startTime: "asc" }],
    });
  }

  async createTemplate(actorId: string, dto: ShiftTemplateDto) {
    const { partnerId } = await this.ownerContext(actorId);
    if (dto.startTime === dto.endTime) {
      throw new BadRequestException("Giờ bắt đầu và kết thúc không được trùng nhau");
    }
    return this.prisma.shiftTemplate.create({
      data: {
        partnerId,
        name: dto.name.trim(),
        startTime: dto.startTime,
        endTime: dto.endTime,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateTemplate(actorId: string, id: string, dto: UpdateShiftTemplateDto) {
    const { partnerId } = await this.ownerContext(actorId);
    const tpl = await this.prisma.shiftTemplate.findFirst({ where: { id, partnerId } });
    if (!tpl) throw new NotFoundException("Không tìm thấy mẫu ca");
    const startTime = dto.startTime ?? tpl.startTime;
    const endTime = dto.endTime ?? tpl.endTime;
    if (startTime === endTime) {
      throw new BadRequestException("Giờ bắt đầu và kết thúc không được trùng nhau");
    }
    // Đổi giờ mẫu ca KHÔNG làm đổi các ca đã phân (đã chốt theo từng ngày)
    return this.prisma.shiftTemplate.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        startTime,
        endTime,
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async deleteTemplate(actorId: string, id: string) {
    const { partnerId } = await this.ownerContext(actorId);
    const tpl = await this.prisma.shiftTemplate.findFirst({ where: { id, partnerId } });
    if (!tpl) throw new NotFoundException("Không tìm thấy mẫu ca");
    // Ca đã phân giữ nguyên (tiêu đề + giờ đã lưu riêng), chỉ bỏ liên kết mẫu
    await this.prisma.$transaction([
      this.prisma.workShift.updateMany({ where: { templateId: id }, data: { templateId: null } }),
      this.prisma.shiftTemplate.delete({ where: { id } }),
    ]);
    return { message: "Đã xoá mẫu ca" };
  }

  // ---------------------------------------------------------------------------
  // Danh sách & tổng hợp
  // ---------------------------------------------------------------------------

  /** Nhân viên có thể phân ca (theo cơ sở đang chọn: nhân viên cơ sở đó + quản lý chung) */
  async staffOptions(actorId: string) {
    const { partnerId } = await this.ownerContext(actorId);
    const branchId = await branchFilter(this.prisma, partnerId);
    return this.prisma.user.findMany({
      where: {
        role: "PARTNER",
        ownerPartnerId: partnerId,
        status: "ACTIVE",
        ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
      },
      select: {
        id: true,
        fullName: true,
        jobTitle: true,
        branchId: true,
        branch: { select: BRANCH_BRIEF_SELECT },
      },
      orderBy: { fullName: "asc" },
    });
  }

  async list(actorId: string, query: QueryShiftsDto) {
    const ctx = await this.context(actorId);
    const { start, end } = this.parseRange(query.from, query.to);
    const where: Prisma.WorkShiftWhereInput = {
      partnerId: ctx.partnerId,
      startAt: { gte: start, lt: end },
    };
    if (ctx.isOwner) {
      const branchId = await branchFilter(this.prisma, ctx.partnerId);
      if (branchId) where.branchId = branchId;
      if (query.staffId) where.staffId = query.staffId;
    } else {
      // Nhân viên chỉ xem lịch ca của chính mình
      where.staffId = actorId;
    }
    const rows = await this.prisma.workShift.findMany({
      where,
      select: SHIFT_SELECT,
      orderBy: [{ startAt: "asc" }],
      take: 2000,
    });
    const now = new Date();
    return { isOwner: ctx.isOwner, items: rows.map((r) => this.decorate(r, now)) };
  }

  /** Bảng công theo nhân viên trong khoảng thời gian */
  async summary(actorId: string, query: QueryShiftsDto) {
    const { items } = await this.list(actorId, query);
    const byStaff = new Map<
      string,
      {
        staffId: string;
        fullName: string;
        jobTitle: string | null;
        shifts: number;
        plannedMinutes: number;
        workedMinutes: number;
        lateCount: number;
        lateMinutes: number;
        earlyLeaveCount: number;
        absentCount: number;
        forgotOutCount: number;
      }
    >();
    for (const s of items) {
      if (s.displayStatus === "CANCELLED") continue;
      const key = s.staffId.toLowerCase();
      const row = byStaff.get(key) ?? {
        staffId: s.staffId,
        fullName: s.staff.fullName,
        jobTitle: s.staff.jobTitle,
        shifts: 0,
        plannedMinutes: 0,
        workedMinutes: 0,
        lateCount: 0,
        lateMinutes: 0,
        earlyLeaveCount: 0,
        absentCount: 0,
        forgotOutCount: 0,
      };
      row.shifts += 1;
      row.plannedMinutes += s.plannedMinutes;
      row.workedMinutes += s.workedMinutes;
      if (s.lateMinutes > 0) {
        row.lateCount += 1;
        row.lateMinutes += s.lateMinutes;
      }
      if (s.earlyLeaveMinutes > 0) row.earlyLeaveCount += 1;
      if (s.displayStatus === "ABSENT") row.absentCount += 1;
      if (s.displayStatus === "FORGOT_OUT") row.forgotOutCount += 1;
      byStaff.set(key, row);
    }
    return Array.from(byStaff.values()).sort((a, b) => a.fullName.localeCompare(b.fullName, "vi"));
  }

  // ---------------------------------------------------------------------------
  // Phân ca
  // ---------------------------------------------------------------------------

  private async assertNoOverlap(staffId: string, startAt: Date, endAt: Date, excludeId?: string) {
    const clash = await this.prisma.workShift.findFirst({
      where: {
        staffId,
        status: { not: "CANCELLED" },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { title: true, startAt: true },
    });
    if (clash) {
      throw new BadRequestException(
        `Nhân viên đã có ca "${clash.title}" trùng giờ (${clash.startAt.toLocaleString("vi-VN")})`,
      );
    }
  }

  private validateSlot(startAt: Date, endAt: Date) {
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
      return "Thời gian không hợp lệ";
    }
    if (!(endAt > startAt)) return "Giờ kết thúc phải sau giờ bắt đầu";
    if (endAt.getTime() - startAt.getTime() > MAX_SHIFT_HOURS * 3_600_000) {
      return `Một ca tối đa ${MAX_SHIFT_HOURS} giờ`;
    }
    if (endAt.getTime() < Date.now()) return "Ca đã kết thúc trong quá khứ";
    return null;
  }

  async bulkCreate(actorId: string, dto: BulkCreateShiftsDto) {
    const { partnerId } = await this.ownerContext(actorId);
    const staffIds = [...new Set(dto.staffIds.map((id) => id.toLowerCase()))];
    const staff = await this.prisma.user.findMany({
      where: { id: { in: staffIds }, role: "PARTNER", ownerPartnerId: partnerId, status: "ACTIVE" },
      select: { id: true, fullName: true, branchId: true, branch: { select: BRANCH_BRIEF_SELECT } },
    });
    if (staff.length !== staffIds.length) {
      throw new BadRequestException("Có nhân viên không thuộc doanh nghiệp hoặc đã bị khoá");
    }
    if (dto.templateId) {
      const tpl = await this.prisma.shiftTemplate.findFirst({
        where: { id: dto.templateId, partnerId },
        select: { id: true },
      });
      if (!tpl) throw new BadRequestException("Mẫu ca không thuộc doanh nghiệp của bạn");
    }
    const requested =
      (await assertBranchInScope(this.prisma, partnerId, dto.branchId)) ??
      (await defaultBranchId(this.prisma, partnerId));

    const slots = dto.slots.map((s) => ({ startAt: new Date(s.startAt), endAt: new Date(s.endAt) }));
    const minStart = new Date(Math.min(...slots.map((s) => s.startAt.getTime())));
    const maxEnd = new Date(Math.max(...slots.map((s) => s.endAt.getTime())));
    const existing = await this.prisma.workShift.findMany({
      where: {
        staffId: { in: staff.map((s) => s.id) },
        status: { not: "CANCELLED" },
        startAt: { lt: maxEnd },
        endAt: { gt: minStart },
      },
      select: { staffId: true, startAt: true, endAt: true },
    });

    const toCreate: Prisma.WorkShiftCreateManyInput[] = [];
    const skipped: Array<{ staffName: string; startAt: Date; reason: string }> = [];
    const taken = existing.map((e) => ({ ...e, staffId: e.staffId.toLowerCase() }));

    for (const person of staff) {
      // Nhân viên gắn cơ sở → ca luôn ở cơ sở của họ; quản lý chung → cơ sở chọn khi phân ca
      if (person.branchId && requested && !sameId(person.branchId, requested)) {
        for (const slot of slots) {
          skipped.push({
            staffName: person.fullName,
            startAt: slot.startAt,
            reason: `Nhân viên thuộc cơ sở ${person.branch?.name ?? "khác"}`,
          });
        }
        continue;
      }
      const branchId = person.branchId ?? requested ?? null;
      for (const slot of slots) {
        const invalid = this.validateSlot(slot.startAt, slot.endAt);
        const clash = taken.some(
          (e) =>
            e.staffId === person.id.toLowerCase() &&
            e.startAt < slot.endAt &&
            e.endAt > slot.startAt,
        );
        if (invalid || clash) {
          skipped.push({
            staffName: person.fullName,
            startAt: slot.startAt,
            reason: invalid ?? "Trùng giờ với ca khác",
          });
          continue;
        }
        taken.push({ staffId: person.id.toLowerCase(), startAt: slot.startAt, endAt: slot.endAt });
        toCreate.push({
          partnerId,
          branchId,
          staffId: person.id,
          templateId: dto.templateId ?? null,
          title: dto.title.trim(),
          startAt: slot.startAt,
          endAt: slot.endAt,
          note: dto.note?.trim() || null,
          createdById: actorId,
        });
      }
    }

    if (toCreate.length) {
      await this.prisma.workShift.createMany({ data: toCreate });
      // Báo từng nhân viên số ca mới được phân
      for (const person of staff) {
        const mine = toCreate.filter((s) => sameId(s.staffId, person.id));
        if (!mine.length) continue;
        const first = mine
          .map((s) => new Date(s.startAt))
          .sort((a, b) => a.getTime() - b.getTime())[0];
        try {
          await this.notifications.create({
            userId: person.id,
            type: "SCHEDULE",
            title: "Bạn có ca làm mới",
            content: `Bạn được phân ${mine.length} ca "${dto.title.trim()}", ca đầu tiên lúc ${first.toLocaleString("vi-VN")}.`,
            link: "/partner/shifts",
          });
        } catch {
          // thông báo phụ không chặn phân ca
        }
      }
      await this.audit.log({
        userId: actorId,
        action: "WORK_SHIFT_CREATE",
        entity: "WorkShift",
        metadata: { partnerId, count: toCreate.length, title: dto.title, staff: staff.length },
      });
    }
    return {
      message: toCreate.length
        ? `Đã phân ${toCreate.length} ca làm${skipped.length ? `, bỏ qua ${skipped.length} ca` : ""}`
        : "Không phân được ca nào",
      created: toCreate.length,
      skipped,
    };
  }

  async update(actorId: string, id: string, dto: UpdateShiftDto) {
    const { partnerId } = await this.ownerContext(actorId);
    const shift = await this.findShift(partnerId, id);
    if (shift.status !== "SCHEDULED") {
      throw new BadRequestException("Chỉ sửa được ca chưa bắt đầu. Ca đã vào/ra dùng chức năng chỉnh công.");
    }
    const startAt = dto.startAt ? new Date(dto.startAt) : shift.startAt;
    const endAt = dto.endAt ? new Date(dto.endAt) : shift.endAt;
    const invalid = this.validateSlot(startAt, endAt);
    if (invalid) throw new BadRequestException(invalid);
    await this.assertNoOverlap(shift.staffId, startAt, endAt, id);

    const data: Prisma.WorkShiftUncheckedUpdateInput = { startAt, endAt };
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.note !== undefined) data.note = dto.note?.trim() || null;
    const nextBranch = await assertBranchInScope(this.prisma, partnerId, dto.branchId);
    if (nextBranch !== undefined) data.branchId = nextBranch;

    const updated = await this.prisma.workShift.update({ where: { id }, data, select: SHIFT_SELECT });
    await this.audit.log({
      userId: actorId,
      action: "WORK_SHIFT_UPDATE",
      entity: "WorkShift",
      entityId: id,
      metadata: { staffId: shift.staffId, startAt, endAt },
    });
    return this.decorate(updated);
  }

  async cancel(actorId: string, id: string) {
    const { partnerId } = await this.ownerContext(actorId);
    const shift = await this.findShift(partnerId, id);
    if (shift.status !== "SCHEDULED") {
      throw new BadRequestException("Chỉ huỷ được ca chưa bắt đầu");
    }
    const updated = await this.prisma.workShift.update({
      where: { id },
      data: { status: "CANCELLED" },
      select: SHIFT_SELECT,
    });
    try {
      await this.notifications.create({
        userId: shift.staffId,
        type: "SCHEDULE",
        title: "Ca làm đã bị huỷ",
        content: `Ca "${shift.title}" lúc ${shift.startAt.toLocaleString("vi-VN")} đã được huỷ.`,
        link: "/partner/shifts",
      });
    } catch {
      // bỏ qua
    }
    await this.audit.log({
      userId: actorId,
      action: "WORK_SHIFT_CANCEL",
      entity: "WorkShift",
      entityId: id,
      metadata: { staffId: shift.staffId, startAt: shift.startAt },
    });
    return this.decorate(updated);
  }

  async remove(actorId: string, id: string) {
    const { partnerId } = await this.ownerContext(actorId);
    const shift = await this.findShift(partnerId, id);
    if (shift.status !== "SCHEDULED" && shift.status !== "CANCELLED") {
      throw new BadRequestException("Ca đã có giờ vào/ra — không xoá được để giữ lịch sử công");
    }
    await this.prisma.workShift.delete({ where: { id } });
    await this.audit.log({
      userId: actorId,
      action: "WORK_SHIFT_DELETE",
      entity: "WorkShift",
      entityId: id,
      metadata: { staffId: shift.staffId, startAt: shift.startAt, title: shift.title },
    });
    return { message: "Đã xoá ca làm" };
  }

  /** Chủ đối tác chỉnh giờ vào/ra thực tế (quên bấm, bấm nhầm) — bắt buộc ghi lý do */
  async adjust(actorId: string, id: string, dto: AdjustShiftDto) {
    const { partnerId } = await this.ownerContext(actorId);
    const shift = await this.findShift(partnerId, id);
    if (shift.status === "CANCELLED") throw new BadRequestException("Ca đã huỷ");
    const clockInAt =
      dto.clockInAt === undefined ? shift.clockInAt : dto.clockInAt ? new Date(dto.clockInAt) : null;
    const clockOutAt =
      dto.clockOutAt === undefined
        ? shift.clockOutAt
        : dto.clockOutAt
          ? new Date(dto.clockOutAt)
          : null;
    if (clockOutAt && !clockInAt) throw new BadRequestException("Cần có giờ vào trước giờ ra");
    if (clockInAt && clockOutAt && !(clockOutAt > clockInAt)) {
      throw new BadRequestException("Giờ ra phải sau giờ vào");
    }
    if ((clockInAt && clockInAt > new Date()) || (clockOutAt && clockOutAt > new Date())) {
      throw new BadRequestException("Không chỉnh giờ vào/ra ở tương lai");
    }
    const status = clockOutAt ? "COMPLETED" : clockInAt ? "IN_PROGRESS" : "SCHEDULED";
    const stamp = `[Chỉnh công ${new Date().toLocaleString("vi-VN")}] ${dto.reason.trim()}`;
    const updated = await this.prisma.workShift.update({
      where: { id },
      data: {
        clockInAt,
        clockOutAt,
        status,
        note: [shift.note, stamp].filter(Boolean).join("\n").slice(-500),
      },
      select: SHIFT_SELECT,
    });
    await this.audit.log({
      userId: actorId,
      action: "WORK_SHIFT_ADJUST",
      entity: "WorkShift",
      entityId: id,
      metadata: {
        staffId: shift.staffId,
        reason: dto.reason,
        before: { clockInAt: shift.clockInAt, clockOutAt: shift.clockOutAt },
        after: { clockInAt, clockOutAt },
      },
    });
    return this.decorate(updated);
  }

  // ---------------------------------------------------------------------------
  // Nhân viên: vào ca / ra ca
  // ---------------------------------------------------------------------------

  /** Ca đang làm + ca sắp tới (trong 12 giờ) của chính nhân viên */
  async myCurrent(actorId: string) {
    const ctx = await this.context(actorId);
    if (ctx.isOwner) return { active: null, next: null };
    const now = new Date();
    const [active, next] = await Promise.all([
      this.prisma.workShift.findFirst({
        where: { staffId: actorId, status: "IN_PROGRESS" },
        select: SHIFT_SELECT,
        orderBy: { startAt: "asc" },
      }),
      this.prisma.workShift.findFirst({
        where: {
          staffId: actorId,
          status: "SCHEDULED",
          endAt: { gte: now },
          startAt: { lte: new Date(now.getTime() + 12 * 3_600_000) },
        },
        select: SHIFT_SELECT,
        orderBy: { startAt: "asc" },
      }),
    ]);
    return {
      active: active ? this.decorate(active, now) : null,
      next: next ? this.decorate(next, now) : null,
    };
  }

  private async ownShift(actorId: string, id: string) {
    const ctx = await this.context(actorId);
    const shift = await this.findShift(ctx.partnerId, id);
    if (!sameId(shift.staffId, actorId)) {
      throw new ForbiddenException("Đây không phải ca làm của bạn");
    }
    return shift;
  }

  async clockIn(actorId: string, id: string) {
    const shift = await this.ownShift(actorId, id);
    const view = this.decorate(shift);
    if (shift.status !== "SCHEDULED") throw new BadRequestException("Ca này đã vào ca hoặc đã huỷ");
    if (!view.canClockIn) {
      throw new BadRequestException(
        new Date() > shift.endAt
          ? "Ca đã kết thúc, không thể vào ca"
          : `Chỉ được vào ca sớm tối đa ${CLOCK_IN_EARLY_MIN} phút trước giờ bắt đầu`,
      );
    }
    const open = await this.prisma.workShift.findFirst({
      where: { staffId: shift.staffId, status: "IN_PROGRESS", id: { not: id } },
      select: { title: true },
    });
    if (open) throw new BadRequestException(`Bạn chưa ra ca "${open.title}"`);
    const updated = await this.prisma.workShift.update({
      where: { id },
      data: { status: "IN_PROGRESS", clockInAt: new Date() },
      select: SHIFT_SELECT,
    });
    const view2 = this.decorate(updated);
    await this.notifyOwner(updated, "IN", view2);
    return view2;
  }

  async clockOut(actorId: string, id: string) {
    const shift = await this.ownShift(actorId, id);
    if (shift.status !== "IN_PROGRESS") throw new BadRequestException("Bạn chưa vào ca này");
    const updated = await this.prisma.workShift.update({
      where: { id },
      data: { status: "COMPLETED", clockOutAt: new Date() },
      select: SHIFT_SELECT,
    });
    const view = this.decorate(updated);
    await this.notifyOwner(updated, "OUT", view);
    return view;
  }

  /**
   * Báo chủ đối tác (chuông) mỗi khi nhân viên vào / ra ca — kèm đi trễ, về sớm, giờ làm.
   * Lỗi gửi thông báo không chặn thao tác chấm công.
   */
  private async notifyOwner(
    shift: ShiftRow,
    kind: "IN" | "OUT",
    view: ReturnType<WorkShiftsService["decorate"]>,
  ) {
    try {
      const row = await this.prisma.workShift.findUnique({
        where: { id: shift.id },
        select: { partner: { select: { userId: true } } },
      });
      const ownerId = row?.partner?.userId;
      if (!ownerId) return;
      const time = (d: Date | null) =>
        d
          ? d.toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "Asia/Ho_Chi_Minh",
            })
          : "--:--";
      const hours = (m: number) =>
        m < 60 ? `${m} phút` : `${Math.floor(m / 60)}g${m % 60 ? ` ${m % 60}p` : ""}`;
      const who = shift.staff?.fullName ?? "Nhân viên";
      const place = shift.branch?.name ? ` · ${shift.branch.name}` : "";
      const extras: string[] = [];
      if (kind === "IN" && view.lateMinutes > 0) extras.push(`trễ ${view.lateMinutes} phút`);
      if (kind === "OUT") {
        extras.push(`làm ${hours(view.workedMinutes)} / ${hours(view.plannedMinutes)}`);
        if (view.earlyLeaveMinutes > 0) extras.push(`về sớm ${view.earlyLeaveMinutes} phút`);
      }
      const late = kind === "IN" ? view.lateMinutes > 0 : view.earlyLeaveMinutes > 0;
      await this.notifications.create({
        userId: ownerId,
        type: "SCHEDULE",
        title:
          kind === "IN"
            ? `${who} đã vào ca${late ? " (trễ)" : ""}`
            : `${who} đã ra ca${late ? " (về sớm)" : ""}`,
        content: `Ca "${shift.title}" — ${kind === "IN" ? "vào" : "ra"} lúc ${time(
          kind === "IN" ? shift.clockInAt : shift.clockOutAt,
        )}${extras.length ? ` (${extras.join(", ")})` : ""}${place}.`,
        link: "/partner/shifts",
        referenceType: kind === "IN" ? "WORK_SHIFT_CLOCK_IN" : "WORK_SHIFT_CLOCK_OUT",
        referenceId: shift.id,
      });
    } catch {
      // thông báo phụ không chặn chấm công
    }
  }
}
