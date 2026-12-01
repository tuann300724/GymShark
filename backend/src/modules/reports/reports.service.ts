import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { Role } from "../../common/enums/role.enum";
import { PrismaService } from "../../prisma/prisma.service";
import {
  memberOwnerWhere,
  resolveOwnerScope,
  type ScopeActor,
  resolvePartnerIdForUser,
  branchFilter,
} from "../../common/utils/partner-scope";
import { RevenueReportQueryDto } from "./dto/revenue-report-query.dto";
import { PAYOUT_BANK_SELECT, type PayoutBankFields } from "../../common/utils/payout-bank";

const pickPayoutBank = (src: PayoutBankFields): PayoutBankFields => ({
  bankCode: src.bankCode,
  bankName: src.bankName,
  bankAccountNumber: src.bankAccountNumber,
  bankAccountName: src.bankAccountName,
  bankQrImage: src.bankQrImage,
  bankUpdatedAt: src.bankUpdatedAt,
});

/**
 * Báo cáo/dashboard của quản trị chỉ tính dữ liệu hệ thống Gym Master —
 * hội viên, gói, PT, lịch của phòng gym đối tác tự quản lý (ownerPartnerId) không lẫn vào.
 */
const SYSTEM_ONLY = {
  member: { ownerPartnerId: null },
  byMember: { member: { is: { ownerPartnerId: null } } },
  byTrainer: { trainer: { is: { ownerPartnerId: null } } },
} as const;

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  /**
   * Đối tác: KPI check-in gói theo cơ sở của mình.
   * Không có hồ sơ → chuỗi không khớp id nào (KHÔNG trả null — tránh rò rỉ check-in hệ thống).
   */
  private async partnerFacilityId(role?: string, userId?: string): Promise<string | null> {
    if (role !== Role.PARTNER || !userId) return null;
    return (await resolvePartnerIdForUser(this.prisma, userId)) ?? "__NO_FACILITY__";
  }

  async getSummary() {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      totalMembers,
      activeMemberIds,
      expiredMembers,
      pendingMemberships,
      pendingPayments,
      totalRevenue,
      revenueThisMonth,
      newMembersThisMonth,
      totalTrainers,
      todayCheckIns,
      todayCheckOuts,
      currentlyInside,
    ] = await Promise.all([
      this.prisma.member.count({ where: SYSTEM_ONLY.member }),
      // Hội viên đang có thẻ còn hiệu lực
      this.prisma.membership.findMany({
        where: { AND: [{
          status: "ACTIVE",
          endDate: { gte: now },
        }, SYSTEM_ONLY.byMember] },
        select: { memberId: true },
        distinct: ["memberId"],
      }),
      // Hội viên có thẻ đã hết hạn và hiện không có thẻ hiệu lực
      this.prisma.membership.findMany({
        where: { AND: [{
          endDate: { lt: now },
        }, SYSTEM_ONLY.byMember] },
        select: { memberId: true, endDate: true },
        distinct: ["memberId"],
      }),
      this.prisma.membership.count({
        where: { AND: [{ status: "PENDING" }, SYSTEM_ONLY.byMember] },
      }),
      this.prisma.payment.count({
        where: { AND: [{ status: "PENDING" }, SYSTEM_ONLY.byMember] },
      }),
      this.prisma.payment.aggregate({
        _sum: { amount: true, refundAmount: true },
        where: { AND: [{ status: { in: ["PAID", "REFUNDED"] } }, SYSTEM_ONLY.byMember] },
      }),
      this.prisma.payment.aggregate({
        _sum: { amount: true, refundAmount: true },
        where: { AND: [{
          status: { in: ["PAID", "REFUNDED"] },
          createdAt: { gte: startOfMonth },
        }, SYSTEM_ONLY.byMember] },
      }),
      this.prisma.member.count({
        where: { AND: [{ joinedAt: { gte: startOfMonth } }, SYSTEM_ONLY.member] },
      }),
      this.prisma.trainer.count({
        where: { AND: [{ status: "ACTIVE" }, SYSTEM_ONLY.member] },
      }),
      this.prisma.checkIn.count({
        where: {
          checkInTime: { gte: new Date(now.setHours(0, 0, 0, 0)) },
        },
      }),
      this.prisma.checkIn.count({
        where: {
          checkOutTime: { gte: new Date(now.setHours(0, 0, 0, 0)) },
        },
      }),
      this.prisma.checkIn.count({
        where: { status: "CHECKED_IN" },
      }),
    ]);

    const activeIds = new Set(activeMemberIds.map((m) => m.memberId));
    const expiredSet = new Set(
      expiredMembers
        .filter((m) => !activeIds.has(m.memberId))
        .map((m) => m.memberId),
    );

    return {
      totalMembers,
      activeMembers: activeIds.size,
      expiredMembers: expiredSet.size,
      pendingMemberships,
      pendingPayments,
      newMembersThisMonth,
      totalRevenue:
        Number(totalRevenue._sum.amount || 0) -
        Number(totalRevenue._sum.refundAmount || 0),
      revenueThisMonth:
        Number(revenueThisMonth._sum.amount || 0) -
        Number(revenueThisMonth._sum.refundAmount || 0),
      totalTrainers,
      todayCheckIns,
      todayCheckOuts,
      currentlyInside,
    };
  }

  async getRevenueTrend() {
    const payments = await this.prisma.payment.findMany({
      where: { AND: [{ status: { in: ["PAID", "REFUNDED"] } }, SYSTEM_ONLY.byMember] },
      select: {
        amount: true,
        refundAmount: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    });

    return {
      totalTransactions: payments.length,
      data: payments.map((payment) => ({
        amount: Number(payment.amount) - Number(payment.refundAmount ?? 0),
        createdAt: payment.createdAt,
      })),
    };
  }

  /**
   * Báo cáo doanh thu đầy đủ (STEP 6):
   * Chỉ tính Payment.status = PAID; REFUNDED hạch toán riêng, không tính vào doanh thu.
   * PENDING / FAILED / CANCELLED không tính.
   */
  async getRevenue(query: RevenueReportQueryDto, actor?: ScopeActor) {
    // Đối tác xem doanh thu hội viên phòng mình; hệ thống không tính doanh thu của đối tác
    const own = memberOwnerWhere(await resolveOwnerScope(this.prisma, actor));
    const now = new Date();
    const startOfToday = this.startOfDay(now);
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - ((startOfWeek.getDay() + 6) % 7));
    startOfWeek.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    // Filter chung (áp dụng cho toàn bộ aggregation)
    const baseWhere: Prisma.PaymentWhereInput = {
      ...own,
      status: { in: ["PAID", "REFUNDED"] },
    };
    if (query.method) baseWhere.method = query.method;
    if (query.packageId)
      baseWhere.membership = { is: { packageId: query.packageId } };

    // Phạm vi ngày cho biểu đồ theo ngày (mặc định 30 ngày gần nhất)
    const rangeFrom = query.from
      ? this.startOfDay(new Date(query.from))
      : this.daysAgo(29);
    const rangeTo = query.to ? this.endOfDay(new Date(query.to)) : now;

    const [
      revenueToday,
      revenueWeek,
      revenueMonth,
      revenueYear,
      refundedAgg,
      totalsAgg,
      paidCount,
      pendingCount,
      failedCount,
      cancelledCount,
      refundedCount,
      dayRows,
      monthRows,
      methodRows,
      packageRows,
      recentPayments,
    ] = await Promise.all([
      this.prisma.payment.aggregate({
        _sum: { amount: true, refundAmount: true },
        where: { ...baseWhere, paidAt: { gte: startOfToday } },
      }),
      this.prisma.payment.aggregate({
        _sum: { amount: true, refundAmount: true },
        where: { ...baseWhere, paidAt: { gte: startOfWeek } },
      }),
      this.prisma.payment.aggregate({
        _sum: { amount: true, refundAmount: true },
        where: { ...baseWhere, paidAt: { gte: startOfMonth } },
      }),
      this.prisma.payment.aggregate({
        _sum: { amount: true, refundAmount: true },
        where: { ...baseWhere, paidAt: { gte: startOfYear } },
      }),
      this.prisma.payment.findMany({
        where: {
          ...own,
          status: { in: ["PAID", "REFUNDED"] },
          paidAt: { gte: startOfMonth },
          OR: [
            { refundAmount: { gt: 0 } },
            { status: "REFUNDED", refundAmount: null },
          ],
        },
        select: { amount: true, refundAmount: true, status: true },
      }),
      this.prisma.payment.aggregate({
        _sum: { amount: true, refundAmount: true },
        where: baseWhere,
      }),
      this.prisma.payment.count({ where: baseWhere }),
      this.prisma.payment.count({
        where: {
          ...own,
          status: "PENDING",
          ...(query.method ? { method: query.method } : {}),
        },
      }),
      this.prisma.payment.count({
        where: {
          ...own,
          status: "FAILED",
          ...(query.method ? { method: query.method } : {}),
        },
      }),
      this.prisma.payment.count({
        where: {
          ...own,
          status: "CANCELLED",
          ...(query.method ? { method: query.method } : {}),
        },
      }),
      this.prisma.payment.count({
        where: {
          ...own,
          status: { in: ["PAID", "REFUNDED"] },
          OR: [
            { refundAmount: { gt: 0 } },
            { status: "REFUNDED", refundAmount: null },
          ],
          ...(query.method ? { method: query.method } : {}),
        },
      }),
      // Dữ liệu theo ngày (trong phạm vi)
      this.prisma.payment.findMany({
        where: { ...baseWhere, paidAt: { gte: rangeFrom, lte: rangeTo } },
        select: { amount: true, refundAmount: true, paidAt: true },
      }),
      // Dữ liệu 12 tháng gần nhất (theo tháng)
      this.prisma.payment.findMany({
        where: { ...baseWhere, paidAt: { gte: this.monthsAgo(11) } },
        select: { amount: true, refundAmount: true, paidAt: true },
      }),
      this.prisma.payment.groupBy({
        by: ["method"],
        where: baseWhere,
        _sum: { amount: true, refundAmount: true },
        _count: true,
      }),
      this.prisma.payment.groupBy({
        by: ["membershipId"],
        where: baseWhere,
        _sum: { amount: true, refundAmount: true },
        _count: true,
      }),
      this.prisma.payment.findMany({
        where: baseWhere,
        include: {
          member: { select: { id: true, code: true, fullName: true } },
          membership: {
            include: { package: { select: { id: true, name: true } } },
          },
        },
        orderBy: { paidAt: "desc" },
        take: 10,
      }),
    ]);

    // Group theo ngày
    const dayMap = new Map<
      string,
      { date: string; revenue: number; count: number }
    >();
    dayRows.forEach((r) => {
      const key = this.dayKey(r.paidAt!);
      const cur = dayMap.get(key) || { date: key, revenue: 0, count: 0 };
      cur.revenue += Number(r.amount) - Number(r.refundAmount ?? 0);
      cur.count += 1;
      dayMap.set(key, cur);
    });
    const byDay = Array.from(dayMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date),
    );

    // Group theo tháng (12 tháng)
    const monthMap = new Map<
      string,
      { month: string; revenue: number; count: number }
    >();
    monthRows.forEach((r) => {
      const key = this.monthKey(r.paidAt!);
      const cur = monthMap.get(key) || { month: key, revenue: 0, count: 0 };
      cur.revenue += Number(r.amount) - Number(r.refundAmount ?? 0);
      cur.count += 1;
      monthMap.set(key, cur);
    });
    const byMonth = Array.from(monthMap.values()).sort((a, b) =>
      a.month.localeCompare(b.month),
    );

    // Group theo phương thức
    const byMethod = methodRows.map((r) => ({
      method: r.method,
      revenue: Number(r._sum.amount || 0) - Number(r._sum.refundAmount || 0),
      count: r._count,
    }));

    // Group theo gói tập (lấy tên package)
    const membershipIds = packageRows
      .map((r) => r.membershipId)
      .filter(Boolean) as string[];
    const memberships = membershipIds.length
      ? await this.prisma.membership.findMany({
          where: { id: { in: membershipIds } },
          select: { id: true, package: { select: { id: true, name: true } } },
        })
      : [];
    const pkgNameById = new Map(memberships.map((m) => [m.id, m.package.name]));
    const byPackage = packageRows
      .filter((r) => r.membershipId)
      .map((r) => ({
        packageId: r.membershipId,
        packageName: pkgNameById.get(r.membershipId!) || "Không xác định",
        revenue: Number(r._sum.amount || 0) - Number(r._sum.refundAmount || 0),
        count: r._count,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    return {
      stats: {
        revenueToday:
          Number(revenueToday._sum.amount || 0) -
          Number(revenueToday._sum.refundAmount || 0),
        revenueThisWeek:
          Number(revenueWeek._sum.amount || 0) -
          Number(revenueWeek._sum.refundAmount || 0),
        revenueThisMonth:
          Number(revenueMonth._sum.amount || 0) -
          Number(revenueMonth._sum.refundAmount || 0),
        revenueThisYear:
          Number(revenueYear._sum.amount || 0) -
          Number(revenueYear._sum.refundAmount || 0),
        totalRevenue:
          Number(totalsAgg._sum.amount || 0) -
          Number(totalsAgg._sum.refundAmount || 0),
        totalPaidCount: paidCount,
        pendingCount,
        failedCount,
        cancelledCount,
        refundedThisMonth: refundedAgg.reduce(
          (sum, payment) =>
            sum +
            Number(
              payment.refundAmount ??
                (payment.status === "REFUNDED" ? payment.amount : 0),
            ),
          0,
        ),
        refundedThisMonthCount: refundedAgg.length,
        refundedCount,
      },
      byDay,
      byMonth,
      byMethod,
      byPackage,
      recentPayments,
      // Back-compat với trang Reports cũ
      totalTransactions: paidCount + refundedCount,
      data: recentPayments.map((p) => ({
        amount: Number(p.amount) - Number(p.refundAmount ?? 0),
        createdAt: p.paidAt,
      })),
    };
  }

  /**
   * Phân bổ doanh thu & lãi của Gym Master trong khoảng ngày (mặc định toàn thời gian):
   * - Thu về: Payment PAID/REFUNDED (trừ tiền hoàn) của hội viên hệ thống, tách gói tập / buổi PT.
   * - Chi đối tác Gym Cộng đồng: hoa hồng chốt theo từng lượt check-in (CheckIn.commissionAmount).
   * - Chi PT: phần trainerEarning của các buổi PT đã thanh toán.
   * Lãi = Thu về − chi đối tác − chi PT.
   */
  async getRevenueBreakdown(query: { from?: string; to?: string }) {
    const range: Prisma.DateTimeFilter = {};
    if (query.from) range.gte = this.startOfDay(new Date(query.from));
    if (query.to) range.lte = this.endOfDay(new Date(query.to));
    const hasRange = Boolean(query.from || query.to);

    const [payments, ptSessions, visits] = await Promise.all([
      this.prisma.payment.findMany({
        where: {
          AND: [
            { status: { in: ["PAID", "REFUNDED"] } },
            hasRange ? { paidAt: range } : {},
            SYSTEM_ONLY.byMember,
          ],
        },
        select: { id: true, amount: true, refundAmount: true, membershipId: true },
      }),
      this.prisma.ptSession.findMany({
        where: {
          AND: [
            { status: "PAID" },
            hasRange ? { paidAt: range } : {},
            SYSTEM_ONLY.byMember,
          ],
        },
        select: {
          trainerId: true,
          paymentId: true,
          price: true,
          platformFee: true,
          trainerEarning: true,
          commissionRate: true,
          payoutStatus: true,
          trainer: {
            select: {
              commissionRate: true,
              ...PAYOUT_BANK_SELECT,
              user: { select: { fullName: true, avatarUrl: true } },
            },
          },
        },
      }),
      this.prisma.checkIn.findMany({
        where: {
          partnerId: { not: null },
          commissionAmount: { not: null },
          ...(hasRange ? { checkInTime: range } : {}),
        },
        select: {
          partnerId: true,
          unitPrice: true,
          commissionAmount: true,
          partnerPayoutId: true,
          partner: {
            select: {
              businessName: true,
              commissionRate: true,
              gymTier: true,
              partnershipType: true,
              ...PAYOUT_BANK_SELECT,
            },
          },
        },
      }),
    ]);

    // --- Thu về, tách theo nguồn ---
    const ptPaymentIds = new Set(ptSessions.map((s) => s.paymentId).filter(Boolean));
    const sources = {
      membership: { revenue: 0, count: 0 },
      ptSession: { revenue: 0, count: 0 },
      other: { revenue: 0, count: 0 },
    };
    for (const p of payments) {
      const net = Number(p.amount) - Number(p.refundAmount ?? 0);
      const bucket = ptPaymentIds.has(p.id)
        ? sources.ptSession
        : p.membershipId
          ? sources.membership
          : sources.other;
      bucket.revenue += net;
      bucket.count += 1;
    }
    const grossRevenue =
      sources.membership.revenue + sources.ptSession.revenue + sources.other.revenue;

    // --- Đối tác Gym Cộng đồng: giá trị lượt tập & hoa hồng phải trả ---
    const byPartner = new Map<
      string,
      {
        partnerId: string;
        businessName: string;
        gymTier: string | null;
        commissionRate: number;
        visits: number;
        visitValue: number;
        commission: number;
        retained: number;
        paidOut: number;
        unpaid: number;
        bank: PayoutBankFields | null;
      }
    >();
    for (const v of visits) {
      const row = byPartner.get(v.partnerId!) ?? {
        partnerId: v.partnerId!,
        businessName: v.partner?.businessName ?? "Đối tác",
        gymTier: v.partner?.gymTier ?? null,
        commissionRate: Number(v.partner?.commissionRate ?? 0),
        bank: v.partner ? pickPayoutBank(v.partner) : null,
        visits: 0,
        visitValue: 0,
        commission: 0,
        retained: 0,
        paidOut: 0,
        unpaid: 0,
      };
      const value = Number(v.unitPrice ?? 0);
      const commission = Number(v.commissionAmount ?? 0);
      row.visits += 1;
      row.visitValue += value;
      row.commission += commission;
      row.retained += value - commission;
      if (v.partnerPayoutId) row.paidOut += commission;
      else row.unpaid += commission;
      byPartner.set(v.partnerId!, row);
    }
    const partners = [...byPartner.values()].sort((a, b) => b.commission - a.commission);

    // --- PT: doanh thu buổi tập, phần PT nhận, phần Gym Master giữ ---
    const byTrainer = new Map<
      string,
      {
        trainerId: string;
        fullName: string;
        avatarUrl: string | null;
        commissionRate: number;
        sessions: number;
        gross: number;
        trainerEarning: number;
        platformFee: number;
        paidOut: number;
        unpaid: number;
        bank: PayoutBankFields;
      }
    >();
    for (const s of ptSessions) {
      const row = byTrainer.get(s.trainerId) ?? {
        trainerId: s.trainerId,
        fullName: s.trainer.user.fullName,
        avatarUrl: s.trainer.user.avatarUrl,
        commissionRate: Number(s.trainer.commissionRate),
        bank: pickPayoutBank(s.trainer),
        sessions: 0,
        gross: 0,
        trainerEarning: 0,
        platformFee: 0,
        paidOut: 0,
        unpaid: 0,
      };
      const earning = Number(s.trainerEarning);
      row.sessions += 1;
      row.gross += Number(s.price);
      row.trainerEarning += earning;
      row.platformFee += Number(s.platformFee);
      if (s.payoutStatus === "PAID_OUT") row.paidOut += earning;
      else row.unpaid += earning;
      byTrainer.set(s.trainerId, row);
    }
    const trainers = [...byTrainer.values()].sort((a, b) => b.gross - a.gross);

    const partnerCommission = partners.reduce((t, p) => t + p.commission, 0);
    const trainerPayout = trainers.reduce((t, r) => t + r.trainerEarning, 0);
    const trainerUnpaid = trainers.reduce((t, r) => t + r.unpaid, 0);
    const partnerUnpaid = partners.reduce((t, p) => t + p.unpaid, 0);
    const netProfit = grossRevenue - partnerCommission - trainerPayout;

    return {
      range: { from: query.from ?? null, to: query.to ?? null },
      totals: {
        grossRevenue,
        partnerCommission,
        trainerPayout,
        trainerUnpaid,
        partnerUnpaid,
        totalCost: partnerCommission + trainerPayout,
        netProfit,
        margin: grossRevenue > 0 ? netProfit / grossRevenue : 0,
      },
      sources,
      partners,
      trainers,
    };
  }

  /** Dữ liệu tổng hợp cho trang Dashboard admin */
  async getDashboard() {
    const stats = await this.getSummary();

    const [recentRegistrations, pendingPayments] = await Promise.all([
      this.prisma.membership.findMany({
        where: { AND: [{}, SYSTEM_ONLY.byMember] },
        include: {
          member: {
            select: { id: true, code: true, fullName: true, phone: true },
          },
          package: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      this.prisma.payment.findMany({
        where: { AND: [{ status: "PENDING" }, SYSTEM_ONLY.byMember] },
        include: {
          member: {
            select: { id: true, code: true, fullName: true, phone: true },
          },
          membership: {
            include: { package: { select: { id: true, name: true } } },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
    ]);

    return { stats, recentRegistrations, pendingPayments };
  }

  /** GET /reports/checkins/daily — số lượt check-in / check-out theo từng ngày */
  async getCheckInsDaily(
    from?: string,
    to?: string,
    actorRole?: string,
    actorId?: string,
  ) {
    const toDate = to ? this.endOfDay(new Date(to)) : new Date();
    const fromDate = from ? this.startOfDay(new Date(from)) : this.daysAgo(30);
    const facilityId = await this.partnerFacilityId(actorRole, actorId);
    const reportBranchId = await branchFilter(this.prisma, facilityId);
    const facilityFilter = facilityId
      ? { partnerId: facilityId, ...(reportBranchId ? { branchId: reportBranchId } : {}) }
      : {};

    const [checkIns, checkOuts] = await Promise.all([
      this.prisma.checkIn.findMany({
        where: { ...facilityFilter, checkInTime: { gte: fromDate, lte: toDate } },
        select: { checkInTime: true },
      }),
      this.prisma.checkIn.findMany({
        where: { ...facilityFilter, checkOutTime: { gte: fromDate, lte: toDate } },
        select: { checkOutTime: true },
      }),
    ]);

    const map = new Map<string, { checkIns: number; checkOuts: number }>();
    const add = (key: string, field: "checkIns" | "checkOuts") => {
      const cur = map.get(key) || { checkIns: 0, checkOuts: 0 };
      cur[field] += 1;
      map.set(key, cur);
    };

    checkIns.forEach((c) => add(this.dayKey(c.checkInTime), "checkIns"));
    checkOuts.forEach((c) => add(this.dayKey(c.checkOutTime!), "checkOuts"));

    const data = [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, counts]) => ({ date, ...counts }));

    const currentlyInside = await this.prisma.checkIn.count({
      where: { status: "CHECKED_IN", ...facilityFilter },
    });

    return {
      data,
      summary: {
        totalCheckIns: checkIns.length,
        totalCheckOuts: checkOuts.length,
        currentlyInside,
      },
    };
  }

  /** GET /reports/checkins/hourly — lượt check-in theo giờ trong ngày (biểu đồ) */
  async getCheckInsHourly(date?: string, actorRole?: string, actorId?: string) {
    const day = date ? new Date(date) : new Date();
    const start = this.startOfDay(day);
    const end = this.endOfDay(day);
    const facilityId = await this.partnerFacilityId(actorRole, actorId);
    const hourlyBranchId = await branchFilter(this.prisma, facilityId);

    const rows = await this.prisma.checkIn.findMany({
      where: {
        ...(facilityId ? { partnerId: facilityId } : {}),
        ...(hourlyBranchId ? { branchId: hourlyBranchId } : {}),
        checkInTime: { gte: start, lte: end },
      },
      select: { checkInTime: true },
    });

    const buckets = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      count: 0,
    }));
    for (const r of rows) {
      const h = r.checkInTime.getHours();
      if (h >= 0 && h < 24) buckets[h].count += 1;
    }

    let peakHour: number | null = null;
    let peakCount = 0;
    for (const b of buckets) {
      if (b.count > peakCount) {
        peakCount = b.count;
        peakHour = b.hour;
      }
    }

    return { date: this.dayKey(day), data: buckets, peakHour, peakCount };
  }

  /** GET /reports/checkins/members — thống kê chuyên cần theo từng hội viên */
  async getMemberAttendance(
    from?: string,
    to?: string,
    search?: string,
    facility: { tier?: string; partnerId?: string } = {},
  ) {
    const toDate = to ? this.endOfDay(new Date(to)) : new Date();
    const fromDate = from ? this.startOfDay(new Date(from)) : this.daysAgo(30);

    const whereMember: Prisma.MemberWhereInput = search
      ? {
          OR: [
            { fullName: { contains: search } },
            { code: { contains: search } },
            { phone: { contains: search } },
          ],
        }
      : {};

    // Lọc lượt tập theo cơ sở: 1 đối tác cụ thể, theo hạng phòng, hoặc phòng hệ thống (partnerId null)
    const checkInWhere: Prisma.CheckInWhereInput = {
      checkInTime: { gte: fromDate, lte: toDate },
    };
    if (facility.partnerId) checkInWhere.partnerId = facility.partnerId;
    else if (facility.tier === "SYSTEM") checkInWhere.partnerId = null;
    else if (facility.tier === "NONE") checkInWhere.partner = { is: { gymTier: null } };
    else if (facility.tier) checkInWhere.partner = { is: { gymTier: facility.tier } };
    const facilityFiltered = Boolean(facility.partnerId || facility.tier);

    const [members, partners] = await Promise.all([
      this.prisma.member.findMany({
        where: {
          AND: [
            whereMember,
            SYSTEM_ONLY.member,
            // Đang lọc theo cơ sở → chỉ giữ hội viên có tập ở cơ sở đó trong kỳ
            ...(facilityFiltered ? [{ checkIns: { some: checkInWhere } }] : []),
          ],
        },
        select: {
          id: true,
          code: true,
          fullName: true,
          phone: true,
          avatarUrl: true,
          checkIns: {
            where: checkInWhere,
            select: {
              checkInTime: true,
              checkOutTime: true,
              partner: { select: { id: true, businessName: true, gymTier: true } },
            },
            orderBy: { checkInTime: "asc" },
          },
        },
        orderBy: { fullName: "asc" },
      }),
      // Danh sách cơ sở cho bộ lọc — sắp theo hạng (Premium → Plus → Standard → chưa xếp hạng)
      this.prisma.partner.findMany({
        where: { status: "APPROVED" },
        select: { id: true, businessName: true, gymTier: true },
      }),
    ]);

    const tierRank = (t?: string | null) =>
      t === "TIER_3" ? 0 : t === "TIER_2" ? 1 : t === "TIER_1" ? 2 : 3;
    const facilityOptions = partners
      .map((p) => ({ id: p.id, name: p.businessName, tier: p.gymTier }))
      .sort((a, b) => tierRank(a.tier) - tierRank(b.tier) || a.name.localeCompare(b.name, "vi"));

    return {
      from: this.dayKey(fromDate),
      to: this.dayKey(toDate),
      facilityOptions,
      data: members.map((m) => {
        // Gom lượt tập theo cơ sở (null = phòng hệ thống Gym Master)
        const byFacility = new Map<
          string,
          { id: string | null; name: string; tier: string | null; visits: number; lastVisit: Date }
        >();
        for (const c of m.checkIns) {
          const key = c.partner?.id ?? "SYSTEM";
          const cur = byFacility.get(key);
          if (cur) {
            cur.visits += 1;
            cur.lastVisit = c.checkInTime;
          } else {
            byFacility.set(key, {
              id: c.partner?.id ?? null,
              name: c.partner?.businessName ?? "Gym Master (hệ thống)",
              tier: c.partner?.gymTier ?? null,
              visits: 1,
              lastVisit: c.checkInTime,
            });
          }
        }
        const facilities = [...byFacility.values()].sort(
          (a, b) => b.visits - a.visits || tierRank(a.tier) - tierRank(b.tier),
        );

        const visits = m.checkIns.length;
        const done = m.checkIns.filter((c) => c.checkOutTime);
        const totalMinutes = done.reduce(
          (sum, c) =>
            sum +
            Math.max(
              1,
              Math.round(
                (c.checkOutTime!.getTime() - c.checkInTime.getTime()) / 60000,
              ),
            ),
          0,
        );
        return {
          member: {
            id: m.id,
            code: m.code,
            fullName: m.fullName,
            phone: m.phone,
            avatarUrl: m.avatarUrl,
          },
          totalVisits: visits,
          facilities,
          avgDuration: done.length ? Math.round(totalMinutes / done.length) : 0,
          lastVisit: visits ? m.checkIns[visits - 1].checkInTime : null,
        };
      }),
    };
  }

  // ---------------------------------------------------------------------------
  // STEP 8 — Reports: members / memberships / trainers / attendance / overview
  // ---------------------------------------------------------------------------

  /** GET /reports/members — Hội viên: tổng, trạng thái, tăng trưởng theo tháng */
  async getMembersReport(
    query: { from?: string; to?: string; search?: string } = {},
  ) {
    const now = new Date();
    const memberWhere: Prisma.MemberWhereInput = {};
    if (query.from || query.to) {
      memberWhere.joinedAt = {
        ...(query.from ? { gte: this.startOfDay(new Date(query.from)) } : {}),
        ...(query.to ? { lte: this.endOfDay(new Date(query.to)) } : {}),
      };
    }
    if (query.search) {
      memberWhere.OR = [
        { fullName: { contains: query.search.trim() } },
        { code: { contains: query.search.trim() } },
      ];
    }

    const [total, byStatus, recent, activeMemberRows, pendingCount] =
      await Promise.all([
        this.prisma.member.count({ where: { AND: [memberWhere, SYSTEM_ONLY.member] } }),
        this.prisma.member.groupBy({
          by: ["status"],
          where: { AND: [memberWhere, SYSTEM_ONLY.member] },
          _count: true,
        }),
        this.prisma.member.findMany({
          where: { AND: [memberWhere, SYSTEM_ONLY.member] },
          include: {
            _count: { select: { payments: true, checkIns: true } },
          },
          orderBy: { joinedAt: "desc" },
          take: 100,
        }),
        this.prisma.membership.findMany({
          where: { AND: [{
            status: "ACTIVE",
            endDate: { gte: now },
          }, SYSTEM_ONLY.byMember] },
          select: { memberId: true },
          distinct: ["memberId"],
        }),
        this.prisma.membership.count({
          where: { AND: [{ status: "PENDING" }, SYSTEM_ONLY.byMember] },
        }),
      ]);

    // Tăng trưởng theo tháng
    const joinedRows = await this.prisma.member.findMany({
      where: { AND: [memberWhere, SYSTEM_ONLY.member] },
      select: { joinedAt: true },
    });
    const monthMap = new Map<string, number>();
    joinedRows.forEach((r) => {
      const key = this.monthKey(r.joinedAt);
      monthMap.set(key, (monthMap.get(key) || 0) + 1);
    });
    const growthByMonth = Array.from(monthMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, count]) => ({ month, count }));

    return {
      stats: {
        totalMembers: total,
        activeMembers: activeMemberRows.length,
        expiredMembers: Math.max(0, total - activeMemberRows.length),
        pendingMemberships: pendingCount,
      },
      byStatus: byStatus.map((r) => ({ status: r.status, count: r._count })),
      growthByMonth,
      recent,
    };
  }

  /** GET /reports/memberships — Gói tập: phổ biến, trạng thái, đăng ký theo tháng */
  async getMembershipsReport(
    query: { from?: string; to?: string; packageId?: string } = {},
  ) {
    const where: Prisma.MembershipWhereInput = {
      ...(query.packageId ? { packageId: query.packageId } : {}),
    };
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }

    const [byStatus, packageRows, monthRows, expiredCount, pendingCount] =
      await Promise.all([
        this.prisma.membership.groupBy({ by: ["status"], where: { AND: [where, SYSTEM_ONLY.byMember] }, _count: true }),
        this.prisma.membership.groupBy({
          by: ["packageId"],
          where: { AND: [where, SYSTEM_ONLY.byMember] },
          _count: true,
        }),
        this.prisma.membership.findMany({ where: { AND: [where, SYSTEM_ONLY.byMember] }, select: { createdAt: true } }),
        this.prisma.membership.count({
          where: { AND: [{ ...where, status: "EXPIRED" }, SYSTEM_ONLY.byMember] },
        }),
        this.prisma.membership.count({
          where: { AND: [{ ...where, status: "PENDING" }, SYSTEM_ONLY.byMember] },
        }),
      ]);

    const pkgIds = packageRows.map((r) => r.packageId);
    const pkgs = pkgIds.length
      ? await this.prisma.membershipPackage.findMany({
          where: { AND: [{ id: { in: pkgIds } }, SYSTEM_ONLY.member] },
          select: { id: true, name: true, price: true },
        })
      : [];
    const pkgById = new Map(pkgs.map((p) => [p.id, p]));

    const monthMap = new Map<string, number>();
    monthRows.forEach((r) => {
      const key = this.monthKey(r.createdAt);
      monthMap.set(key, (monthMap.get(key) || 0) + 1);
    });
    const byMonth = Array.from(monthMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, count]) => ({ month, count }));

    return {
      stats: { expiredCount, pendingCount, byMonth },
      byStatus: byStatus.map((r) => ({ status: r.status, count: r._count })),
      packagePopularity: packageRows
        .map((r) => ({
          packageId: r.packageId,
          packageName: pkgById.get(r.packageId)?.name || "Không xác định",
          price: pkgById.get(r.packageId)?.price || 0,
          count: r._count,
        }))
        .sort((a, b) => b.count - a.count),
    };
  }

  /** GET /reports/trainers — HLV: số hội viên phụ trách, số buổi tập */
  async getTrainersReport() {
    const trainers = await this.prisma.trainer.findMany({ where: SYSTEM_ONLY.member,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            avatarUrl: true,
          },
        },
        _count: { select: { trainerMembers: true, schedules: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    const completedRows = await this.prisma.trainingSchedule.groupBy({
      by: ["trainerId"],
      where: { AND: [{ status: "COMPLETED" }, SYSTEM_ONLY.byTrainer] },
      _count: true,
    });
    const completedMap = new Map(
      completedRows.map((r) => [r.trainerId, r._count]),
    );

    return {
      stats: {
        totalTrainers: trainers.length,
        activeTrainers: trainers.filter((t) => t.status === "ACTIVE").length,
      },
      data: trainers.map((t) => ({
        id: t.id,
        fullName: t.user.fullName,
        email: t.user.email,
        avatarUrl: t.user.avatarUrl,
        status: t.status,
        memberCount: t._count.trainerMembers,
        scheduleCount: t._count.schedules,
        completedSessions: completedMap.get(t.id) || 0,
      })),
    };
  }

  /** GET /reports/attendance — chuyên cần tổng hợp: theo ngày/giờ/thứ/hình thức */
  async getAttendanceReport(query: { from?: string; to?: string } = {}) {
    const toDate = query.to ? this.endOfDay(new Date(query.to)) : new Date();
    const fromDate = query.from
      ? this.startOfDay(new Date(query.from))
      : this.daysAgo(30);

    const [checkIns, checkOuts, byMethodRows] = await Promise.all([
      this.prisma.checkIn.findMany({
        where: { checkInTime: { gte: fromDate, lte: toDate } },
        select: { checkInTime: true },
      }),
      this.prisma.checkIn.findMany({
        where: { checkOutTime: { gte: fromDate, lte: toDate } },
        select: { checkOutTime: true },
      }),
      // Số lượt theo hình thức check-in (MANUAL / STAFF / QR_CODE / FACE_ID)
      this.prisma.checkIn.groupBy({
        by: ["method"],
        where: { checkInTime: { gte: fromDate, lte: toDate } },
        _count: true,
      }),
    ]);

    const dayMap = new Map<string, { checkIns: number; checkOuts: number }>();
    const weekdayMap = new Map<number, number>();
    const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      count: 0,
    }));

    checkIns.forEach((c) => {
      const key = this.dayKey(c.checkInTime);
      const cur = dayMap.get(key) || { checkIns: 0, checkOuts: 0 };
      cur.checkIns += 1;
      dayMap.set(key, cur);
      const wd = c.checkInTime.getDay();
      weekdayMap.set(wd, (weekdayMap.get(wd) || 0) + 1);
      const h = c.checkInTime.getHours();
      if (h >= 0 && h < 24) hourBuckets[h].count += 1;
    });
    checkOuts.forEach((c) => {
      if (!c.checkOutTime) return;
      const key = this.dayKey(c.checkOutTime);
      const cur = dayMap.get(key) || { checkIns: 0, checkOuts: 0 };
      cur.checkOuts += 1;
      dayMap.set(key, cur);
    });

    const WEEKDAY_LABELS = [
      "Chủ Nhật",
      "Thứ 2",
      "Thứ 3",
      "Thứ 4",
      "Thứ 5",
      "Thứ 6",
      "Thứ 7",
    ];
    const byWeekday = Array.from(weekdayMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([day, count]) => ({
        day,
        label: WEEKDAY_LABELS[day] || `Thứ ${day + 1}`,
        count,
      }));

    let peakHour: number | null = null;
    let peakCount = 0;
    hourBuckets.forEach((b) => {
      if (b.count > peakCount) {
        peakCount = b.count;
        peakHour = b.hour;
      }
    });

    return {
      from: this.dayKey(fromDate),
      to: this.dayKey(toDate),
      stats: {
        totalCheckIns: checkIns.length,
        totalCheckOuts: checkOuts.length,
        peakHour,
        peakCount,
        avgPerDay: dayMap.size ? Math.round(checkIns.length / dayMap.size) : 0,
      },
      byDay: Array.from(dayMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, counts]) => ({ date, ...counts })),
      byHour: hourBuckets,
      byWeekday,
      byMethod: byMethodRows
        .map((r) => ({ method: r.method, count: r._count }))
        .sort((a, b) => b.count - a.count),
    };
  }

  /** GET /reports/overview — tổng hợp nhanh toàn hệ thống cho dashboard/báo cáo */
  async getOverview() {
    const summary = await this.getSummary();
    const revenue = await this.getRevenue({});
    const attendance = await this.getAttendanceReport({});
    return {
      summary,
      revenue: {
        today: revenue.stats.revenueToday,
        week: revenue.stats.revenueThisWeek,
        month: revenue.stats.revenueThisMonth,
        year: revenue.stats.revenueThisYear,
        total: revenue.stats.totalRevenue,
      },
      attendance: attendance.stats,
    };
  }

  // ---------------------------------------------------------------------------
  // CSV export (BOM cho Excel)
  // ---------------------------------------------------------------------------

  async exportCsv(
    type: string,
    query: { from?: string; to?: string; search?: string } = {},
  ): Promise<{ filename: string; csv: string }> {
    if (type === "revenue") {
      const r = await this.getRevenue(query);
      const headers = ["Ngày", "Doanh thu (VNĐ)", "Số giao dịch"];
      const rows = r.byDay.map((d) => [
        d.date,
        Number(d.revenue || 0).toFixed(0),
        d.count,
      ]);
      return { filename: "doanh-thu.csv", csv: this.toCsv(headers, rows) };
    }
    if (type === "members") {
      const r = await this.getMembersReport(query);
      const headers = ["Mã HV", "Họ tên", "Ngày tham gia"];
      const rows = r.recent.map((m) => [
        m.code,
        m.fullName,
        m.joinedAt.toISOString().slice(0, 10),
      ]);
      return { filename: "hoi-vien.csv", csv: this.toCsv(headers, rows) };
    }
    if (type === "attendance") {
      const r = await this.getAttendanceReport(query);
      const headers = ["Ngày", "Check-in", "Check-out"];
      const rows = r.byDay.map((d) => [d.date, d.checkIns, d.checkOuts]);
      return { filename: "chuyen-can.csv", csv: this.toCsv(headers, rows) };
    }
    if (type === "memberships") {
      const r = await this.getMembershipsReport(query);
      const headers = ["Gói tập", "Số đăng ký"];
      const rows = r.packagePopularity.map((p) => [p.packageName, p.count]);
      return { filename: "goi-tap.csv", csv: this.toCsv(headers, rows) };
    }
    throw new BadRequestException(
      "Loại báo cáo CSV không hợp lệ (revenue/members/attendance/memberships)",
    );
  }

  private toCsv(headers: string[], rows: (string | number)[][]) {
    const esc = (v: string | number) => {
      const s = String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    // BOM để Excel mở tiếng Việt đúng encoding
    return (
      "\uFEFF" +
      [
        headers.map(esc).join(","),
        ...rows.map((r) => r.map(esc).join(",")),
      ].join("\n")
    );
  }

  // ---------------------------------------------------------------------------
  // Helpers báo cáo
  // ---------------------------------------------------------------------------

  private startOfDay(d: Date): Date {
    const copy = new Date(d);
    copy.setHours(0, 0, 0, 0);
    return copy;
  }

  private endOfDay(d: Date): Date {
    const copy = new Date(d);
    copy.setHours(23, 59, 59, 999);
    return copy;
  }

  private daysAgo(n: number): Date {
    return this.startOfDay(new Date(Date.now() - n * 24 * 60 * 60 * 1000));
  }

  private monthsAgo(n: number): Date {
    const d = new Date();
    d.setMonth(d.getMonth() - n);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  private dayKey(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  private monthKey(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
  }
}
