import {
  onPtSessionPaymentPaid,
  onPtSessionPaymentRefunded,
  onPtSessionPaymentVoided,
} from "../pt-sessions/pt-session-payment.hooks";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { EventEmitter2 } from "@nestjs/event-emitter";
import {
  InvoiceStatus,
  PaymentMethod,
  PaymentStatus,
} from "../../common/constants/db-enums";
import { PrismaService } from "../../prisma/prisma.service";
import {
  assertInScope,
  branchFilter,
  defaultBranchId,
  memberOwnerWhere,
  resolveOwnerScope,
} from "../../common/utils/partner-scope";
import { AuditService } from "../audit-logs/audit-logs.service";
import { Role } from "../../common/enums/role.enum";
import { PaymentGatewayService } from "./gateway/payment-gateway.service";
import { ConfirmPaymentDto } from "./dto/confirm-payment.dto";
import { RejectPaymentDto } from "./dto/reject-payment.dto";
import { RefundPaymentDto } from "./dto/refund-payment.dto";
import { PaymentListQueryDto } from "./dto/payment-list-query.dto";
import { CassoService } from "../casso/casso.service";
import { PayosService } from "../payos/payos.service";
import type { PayosPaymentLink } from "@prisma/client";
import { BANK_INFO } from "./bank-info";
import { shiftUpcomingMemberships } from "../../common/utils/package-change";
import { MAIL_EVENTS } from "../mail/mail.events";
import { NotificationsService } from "../notifications/notifications.service";
import { MailService } from "../mail/mail.service";

interface Actor {
  id: string;
  role: string;
  fullName?: string;
}

@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly cassoAutoReconcile: boolean;
  private readonly cassoPollIntervalMs: number;
  private cassoPollTimer?: NodeJS.Timeout;
  private cassoReconcileRunning = false;
  private payosPollTimer?: NodeJS.Timeout;
  private payosReconcileRunning = false;

  constructor(
    private prisma: PrismaService,
    private gatewayService: PaymentGatewayService,
    private auditService: AuditService,
    private cassoService: CassoService,
    private payos: PayosService,
    private configService: ConfigService,
    private eventEmitter: EventEmitter2,
    private notificationsService: NotificationsService,
    private mailService: MailService,
  ) {
    this.cassoAutoReconcile =
      this.configService
        .get<string>("CASSO_AUTO_RECONCILE")
        ?.trim()
        .toLowerCase() === "true";
    const configuredInterval = Number(
      this.configService.get<string>("CASSO_POLL_INTERVAL_MS"),
    );
    this.cassoPollIntervalMs =
      Number.isFinite(configuredInterval) && configuredInterval >= 1_000
        ? configuredInterval
        : 2_000;
  }

  onModuleInit() {
    // payOS: tự hỏi trạng thái link đang chờ (dự phòng khi webhook không gọi tới được, vd localhost)
    this.payosPollTimer = setInterval(() => void this.reconcilePayosPayments(), 10_000);
    if (!this.cassoAutoReconcile) return;
    if (!this.configService.get<string>("CASSO_SHEET_URL")?.trim()) {
      this.logger.warn(
        "CASSO_AUTO_RECONCILE is enabled but CASSO_SHEET_URL is missing",
      );
      return;
    }

    this.logger.log(
      `CASSO auto-reconcile enabled every ${this.cassoPollIntervalMs}ms`,
    );
    void this.reconcilePendingCassoPayments();
    this.cassoPollTimer = setInterval(
      () => void this.reconcilePendingCassoPayments(),
      this.cassoPollIntervalMs,
    );
  }

  onModuleDestroy() {
    if (this.cassoPollTimer) clearInterval(this.cassoPollTimer);
    if (this.payosPollTimer) clearInterval(this.payosPollTimer);
  }

  private async reconcilePendingCassoPayments() {
    if (this.cassoReconcileRunning) return;
    this.cassoReconcileRunning = true;

    try {
      const pendingPayments = await this.prisma.payment.findMany({
        where: {
          status: PaymentStatus.PENDING,
          method: PaymentMethod.BANK_TRANSFER,
        },
        select: { id: true, notes: true, createdAt: true },
      });

      for (const payment of pendingPayments) {
        try {
          const staffPosMatch = payment.notes?.match(
            /\[STAFF_POS:([0-9a-f-]{36})(?::[0-9a-f-]{36})?\]/i,
          );
          const legacyStaffPosPayment =
            payment.notes?.includes("[STAFF_POS") ?? false;
          let actor: Actor | null = null;
          if (staffPosMatch) {
            actor = {
              id: staffPosMatch[1],
              role: Role.STAFF,
            };
          } else if (legacyStaffPosPayment) {
            continue;
          }

          const result = await this.verifyCasso(payment.id, actor);
          if (result.matched && result.status === "PAID") {
            this.logger.log(
              `CASSO automatically confirmed payment ${payment.id}`,
            );
          }
        } catch (error) {
          this.logger.error(
            `CASSO reconciliation failed for payment ${payment.id}`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
    } catch (error) {
      this.logger.error(
        "Unable to load pending CASSO payments",
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.cassoReconcileRunning = false;
    }
  }

  private endOfDay(d: Date): Date {
    const copy = new Date(d);
    copy.setHours(23, 59, 59, 999);
    return copy;
  }

  /**
   * Danh sách thanh toán (admin) + thống kê dashboard:
   * Total Revenue, Today's Revenue, Pending, Paid, Failed, Refunded.
   * Cards luôn toàn cục; bảng tôn trọng filter/search/pagination.
   */
  async findAll(query: PaymentListQueryDto, actor?: Actor) {
    const scope = await resolveOwnerScope(this.prisma, actor);
    // Đối tác chỉ thấy giao dịch của hội viên phòng mình; hệ thống không lẫn sổ đối tác
    const own = memberOwnerWhere(scope);
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;
    const where: Prisma.PaymentWhereInput = { ...own };
    // Lọc theo cơ sở; giao dịch chưa gắn cơ sở (vd chờ xác nhận) vẫn hiện để quầy nào cũng xử lý được
    const branchId = await branchFilter(this.prisma, scope);
    if (branchId) where.AND = [{ OR: [{ branchId }, { branchId: null }] }];

    if (query.status) where.status = query.status;
    if (query.method) where.method = query.method;
    if (query.memberId) where.memberId = query.memberId;
    if (query.packageId)
      where.membership = { is: { packageId: query.packageId } };
    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) where.createdAt.gte = new Date(query.from);
      if (query.to) where.createdAt.lte = this.endOfDay(new Date(query.to));
    }
    if (query.search) {
      const q = query.search.trim();
      where.OR = [
        { code: { contains: q } },
        { transactionRef: { contains: q } },
        { member: { fullName: { contains: q } } },
        { member: { email: { contains: q } } },
        { member: { phone: { contains: q } } },
        { member: { code: { contains: q } } },
        { invoice: { invoiceNumber: { contains: q } } },
      ];
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [
      data,
      total,
      paidAgg,
      revenueTodayAgg,
      pendingCount,
      paidCount,
      failedCount,
      cancelledCount,
      refundedRows,
    ] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        include: {
          member: {
            select: {
              id: true,
              code: true,
              fullName: true,
              email: true,
              phone: true,
            },
          },
          membership: {
            include: { package: { select: { id: true, name: true } } },
          },
          invoice: { select: { id: true, invoiceNumber: true, status: true } },
          confirmedBy: { select: { id: true, fullName: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.payment.count({ where }),
      this.prisma.payment.aggregate({
        _sum: { amount: true, refundAmount: true },
        where: { ...own, status: { in: [PaymentStatus.PAID, PaymentStatus.REFUNDED] } },
      }),
      this.prisma.payment.aggregate({
        _sum: { amount: true, refundAmount: true },
        where: {
          ...own,
          status: { in: [PaymentStatus.PAID, PaymentStatus.REFUNDED] },
          paidAt: { gte: startOfToday },
        },
      }),
      this.prisma.payment.count({ where: { ...own, status: "PENDING" } }),
      this.prisma.payment.count({ where: { ...own, status: "PAID" } }),
      this.prisma.payment.count({ where: { ...own, status: "FAILED" } }),
      this.prisma.payment.count({ where: { ...own, status: "CANCELLED" } }),
      this.prisma.payment.findMany({
        where: {
          ...own,
          status: { in: [PaymentStatus.PAID, PaymentStatus.REFUNDED] },
          OR: [
            { refundAmount: { gt: 0 } },
            { status: PaymentStatus.REFUNDED, refundAmount: null },
          ],
        },
        select: { amount: true, refundAmount: true },
      }),
    ]);

    return {
      data,
      total,
      page,
      limit,
      stats: {
        totalRevenue:
          Number(paidAgg._sum.amount || 0) -
          Number(paidAgg._sum.refundAmount || 0),
        revenueToday:
          Number(revenueTodayAgg._sum.amount || 0) -
          Number(revenueTodayAgg._sum.refundAmount || 0),
        pendingCount,
        paidCount,
        failedCount,
        cancelledCount,
        refundedCount: refundedRows.length,
        // Tổng tiền đã hoàn thực tế (ưu tiên refundAmount — dữ liệu cũ chưa có thì tính theo amount)
        refundedTotal: refundedRows.reduce(
          (sum, r) => sum + Number(r.refundAmount ?? r.amount),
          0,
        ),
      },
    };
  }

  async findOne(id: string, actor?: Actor) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: {
        member: {
          select: {
            ownerPartnerId: true,
            id: true,
            code: true,
            fullName: true,
            email: true,
            phone: true,
            address: true,
            gender: true,
            joinedAt: true,
          },
        },
        membership: { include: { package: true } },
        invoice: true,
        confirmedBy: { select: { id: true, fullName: true, role: true } },
      },
    });
    if (!payment)
      throw new NotFoundException("Không tìm thấy giao dịch thanh toán");
    await this.assertPaymentScope(actor, payment.member?.ownerPartnerId);
    return payment;
  }

  /** Tài khoản đối tác/hệ thống chỉ thao tác giao dịch thuộc phạm vi của mình (bỏ qua luồng tự động & hội viên) */
  private async assertPaymentScope(actor: Actor | null | undefined, ownerPartnerId: string | null | undefined) {
    if (!actor || actor.role === "MEMBER") return;
    const scope = await resolveOwnerScope(this.prisma, actor);
    assertInScope(ownerPartnerId, scope, "Không tìm thấy giao dịch thanh toán");
  }

  /**
   * Xác nhận thanh toán (PENDING → PAID):
   * - set paidAt + confirmedBy/confirmedAt
   * - Membership PENDING → ACTIVE
   * - Invoice ISSUED → PAID
   * - gửi thông báo
   * Toàn bộ trong transaction — lỗi 1 bước là rollback.
   */
  async confirm(id: string, actor: Actor | null, dto: ConfirmPaymentDto) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: {
        membership: { include: { package: true } },
        // Số hóa đơn chính thức (INV-...) để gửi email
        invoice: { select: { invoiceNumber: true } },
        // Lấy email hội viên và tài khoản liên kết để gửi thông báo nền
        member: {
          select: {
            id: true,
            code: true,
            fullName: true,
            email: true,
            ownerPartnerId: true,
            user: { select: { email: true } },
          },
        },
      },
    });
    if (!payment)
      throw new NotFoundException("Không tìm thấy giao dịch thanh toán");
    await this.assertPaymentScope(actor, payment.member?.ownerPartnerId);
    if (payment.status !== "PENDING") {
      throw new BadRequestException(
        "Chỉ hóa đơn đang chờ (PENDING) mới có thể xác nhận",
      );
    }
    const staffPosMatch = payment.notes?.match(
      /\[STAFF_POS:([0-9a-f-]{36})(?::[0-9a-f-]{36})?\]/i,
    );
    if (payment.notes?.includes("[STAFF_POS") && !staffPosMatch) {
      throw new ConflictException(
        "Thông tin nhân viên tạo giao dịch tại quầy không hợp lệ",
      );
    }
    if (actor?.role === Role.STAFF && staffPosMatch) {
      if (staffPosMatch[1].toLowerCase() !== actor.id.toLowerCase()) {
        throw new ForbiddenException(
          "Chỉ nhân viên đã tạo giao dịch tại quầy mới có thể xác nhận giao dịch này",
        );
      }
    }

    // STAFF chỉ xác nhận được phương thức xác nhận thủ công (CASH / BANK_TRANSFER)
    const gateway = this.gatewayService.findGateway(payment.method);
    if (actor?.role === Role.STAFF && !gateway?.manualConfirmation) {
      throw new ForbiddenException(
        "Nhân viên chỉ xác nhận được thanh toán Tiền mặt / Chuyển khoản",
      );
    }

    // Mã giao dịch phải unique (kiểm tra application-level, dù DB cũng có unique index)
    const transactionRef = dto.transactionRef?.trim();
    if (transactionRef) {
      const dup = await this.prisma.payment.findFirst({
        where: { transactionRef, id: { not: id } },
        select: { id: true, code: true },
      });
      if (dup) {
        throw new ConflictException(
          `Mã giao dịch "${transactionRef}" đã được dùng cho hóa đơn ${dup.code}. Vui lòng kiểm tra lại.`,
        );
      }
    }

    const now = new Date();
    // Đối tác xác nhận thu tiền → ghi nhận cơ sở đang làm việc (nếu giao dịch chưa gắn cơ sở)
    const confirmBranchId =
      !payment.branchId && payment.member?.ownerPartnerId
        ? await defaultBranchId(this.prisma, payment.member.ownerPartnerId)
        : null;
    const packageChange = payment.notes?.match(/^\[PACKAGE_CHANGE:([^\]]+)\]/);
    const result = await this.prisma.$transaction(async (tx) => {
      const updateCount = await tx.payment.updateMany({
        where: { id, status: PaymentStatus.PENDING },
        data: {
          status: PaymentStatus.PAID,
          paidAt: now,
          confirmedById: actor?.id ?? null,
          confirmedAt: now,
          ...(confirmBranchId ? { branchId: confirmBranchId } : {}),
          ...(transactionRef ? { transactionRef } : {}),
          ...(dto.note
            ? { notes: [payment.notes, dto.note].filter(Boolean).join(" | ") }
            : {}),
        },
      });
      if (updateCount.count !== 1) {
        throw new ConflictException(
          "Giao dịch vừa được xác nhận bởi một thao tác khác",
        );
      }
      const updated = await tx.payment.findUnique({ where: { id } });
      if (!updated)
        throw new NotFoundException("Không tìm thấy giao dịch thanh toán");

      let activatedMembership = null;
      if (payment.membership && payment.membership.status === "PENDING") {
        if (packageChange) {
          const previousMembership = await tx.membership.findUnique({
            where: { id: packageChange[1] },
            select: { id: true, memberId: true, status: true },
          });
          if (
            !previousMembership ||
            previousMembership.memberId !== payment.memberId ||
            previousMembership.status !== "ACTIVE"
          ) {
            throw new ConflictException(
              "Gói tập cũ không còn hiệu lực; không thể xác nhận đổi gói",
            );
          }
          await tx.membership.update({
            where: { id: previousMembership.id },
            data: { status: "CANCELLED" },
          });
        }
        activatedMembership = await tx.membership.update({
          where: { id: payment.membership.id },
          data: {
            status: "ACTIVE",
            ...(packageChange
              ? {
                  startDate: now,
                  endDate: new Date(
                    now.getTime() +
                      payment.membership.package.durationDays * 86400000,
                  ),
                }
              : {}),
          },
        });
        // Gói đã gia hạn trước phải nối tiếp sau gói mới đổi
        if (packageChange) {
          await shiftUpcomingMemberships(
            tx,
            payment.memberId,
            activatedMembership.id,
            activatedMembership.endDate,
          );
        }
      }

      await tx.invoice.updateMany({
        where: { paymentId: id, status: InvoiceStatus.ISSUED },
        data: { status: InvoiceStatus.PAID },
      });

      // Buổi PT hội viên đặt qua chat: thanh toán xong → tạo lịch tập + báo PT
      const ptSession = await onPtSessionPaymentPaid(tx, id, now);

      await tx.notification.create({
        data: {
          memberId: payment.member.id,
          title: "Thanh toán thành công ✅",
          content: `Hóa đơn ${payment.code} đã được xác nhận. ${
            activatedMembership
              ? `Gói tập của bạn đã được kích hoạt và có hiệu lực đến ${activatedMembership.endDate.toLocaleDateString("vi-VN")}.`
              : ptSession
                ? `Buổi tập "${ptSession.title}" đã được xếp vào lịch của bạn.`
                : ""
          }`,
          type: "PAYMENT",
          link: "/member/payments",
          referenceType: "PAYMENT_CONFIRMED",
          referenceId: payment.id,
        },
      });

      // Thưởng giới thiệu: khi người được giới thiệu kích hoạt gói đầu tiên,
      // người giới thiệu có gói hiệu lực được cộng thêm 7 ngày tập (1 lần duy nhất)
      if (activatedMembership && !packageChange) {
        const referred = await tx.member.findUnique({
          where: { id: activatedMembership.memberId },
          select: {
            id: true,
            fullName: true,
            referredById: true,
            referralRewardedAt: true,
          },
        });
        if (referred?.referredById && !referred.referralRewardedAt) {
          const BONUS_DAYS = 7;
          const referrerPack = await tx.membership.findFirst({
            where: {
              memberId: referred.referredById,
              status: "ACTIVE",
              endDate: { gte: new Date() },
            },
            orderBy: { endDate: "desc" },
          });
          if (referrerPack && referrerPack.endDate) {
            const newEndDate = new Date(
              referrerPack.endDate.getTime() + BONUS_DAYS * 86400_000,
            );
            await tx.membership.update({
              where: { id: referrerPack.id },
              data: { endDate: newEndDate },
            });
            await tx.member.update({
              where: { id: referred.id },
              data: { referralRewardedAt: new Date() },
            });
            await tx.notification.create({
              data: {
                memberId: referred.referredById,
                title: "Giới thiệu thành công — cộng 7 ngày tập!",
                content: `${referred.fullName} đã kích hoạt gói tập qua mã của bạn. Gói tập hiện tại được cộng thêm ${BONUS_DAYS} ngày, hiệu lực đến ${newEndDate.toLocaleDateString("vi-VN")}.`,
                type: "SYSTEM",
                link: "/member/referral",
              },
            });
          }
        }
      }

      return { payment: updated, membership: activatedMembership };
    });
    await this.auditService.log({
      userId: actor?.id ?? null,
      action: "PAYMENT_CONFIRM",
      entity: "Payment",
      entityId: id,
      metadata: {
        code: payment.code,
        amount: payment.amount,
        method: payment.method,
        memberName: payment.member.fullName,
        transactionRef: transactionRef ?? null,
        source: actor ? "MANUAL" : "CASSO_AUTO",
      },
    });

    const payerEmail = payment.member.email ?? payment.member.user?.email;

    // Báo tổ quản trị: thanh toán đã xác nhận (tự đối soát CASSO → actor null → báo tất cả)
    await this.notificationsService.notifyAdmins(
      {
        type: "PAYMENT",
        aboutMemberId: payment.memberId,
        title: "Đã xác nhận thanh toán ✅",
        content: `Hóa đơn ${payment.code} — ${payment.member.fullName} (${payment.member.code}) — ${Number(payment.amount).toLocaleString("vi-VN")} VND${
          actor
            ? ` được xác nhận bởi ${actor.fullName ?? actor.role}`
            : " được đối soát tự động qua CASSO"
        }.`,
        link: `/admin/payments/${id}`,
        referenceType: "PAYMENT_CONFIRMED",
        referenceId: payment.id,
      },
      actor?.id,
    );

    // Hóa đơn qua email — chạy nền qua event (không chặn API, tránh timeout HTTP phía client):
    let invoiceEmailSent: boolean | null = null;
    if (!payerEmail) {
      this.logger.warn(
        `Không gửi được hóa đơn ${payment.code}: hội viên chưa có email`,
      );
      invoiceEmailSent = false;
    } else if (packageChange) {
      const [invoice, previousMembership] = await Promise.all([
        this.prisma.invoice.findUnique({ where: { paymentId: id } }),
        this.prisma.membership.findUnique({
          where: { id: packageChange[1] },
          include: { package: { select: { name: true } } },
        }),
      ]);
      if (!invoice || !payment.membership || !previousMembership) {
        this.logger.error(
          `Không gửi được hóa đơn ${payment.code}: thiếu dữ liệu hóa đơn hoặc gói tập`,
        );
        invoiceEmailSent = false;
      } else {
        const creditText = payment.notes?.match(
          /giá trị còn lại ([\d.]+) VND/i,
        )?.[1];
        const creditAmount = creditText
          ? Number(creditText)
          : Number(invoice.discount);
        const methodLabels: Record<string, string> = {
          CASH: "Tiền mặt",
          BANK_TRANSFER: "Chuyển khoản qua QR/CASSO",
          MOMO: "MoMo",
          VNPAY: "VNPay",
        };
        void this.mailService
          .sendPackageChangeInvoiceEmail({
            email: payerEmail,
            memberName: payment.member.fullName,
            invoiceNumber: invoice.invoiceNumber,
            packageName: payment.membership.package.name,
            amount: Number(invoice.total),
            creditAmount,
            paymentMethod: methodLabels[payment.method] || payment.method,
            paidAt: result.payment.paidAt ?? now,
            transactionRef: result.payment.transactionRef,
            upgradeDescription: `Nâng cấp từ gói ${previousMembership.package.name} sang gói ${payment.membership.package.name}`,
          })
          .catch((error) => {
            this.logger.error(
              `Đã xác nhận thanh toán ${payment.code} nhưng không gửi được hóa đơn email`,
              error instanceof Error ? error.stack : String(error),
            );
          });
        invoiceEmailSent = true;
      }
    } else {
      // Nhóm B (đăng ký/gia hạn): MailListener sinh PDF + gửi hóa đơn chạy nền (non-blocking).
      this.eventEmitter.emit(MAIL_EVENTS.PAYMENT_CONFIRMED, {
        userId: payment.member.id,
        email: payerEmail,
        fullName: payment.member.fullName,
        memberCode: payment.member.code,
        // Ưu tiên số hóa đơn chính thức (INV-...); fallback mã giao dịch
        invoiceNumber: payment.invoice?.invoiceNumber ?? payment.code,
        packageName:
          payment.membership?.package?.name ??
          (payment.notes?.startsWith("[PT_SESSION:") ? "Buổi tập PT 1:1" : "Gói hội viên"),
        membershipEndDate: payment.membership?.endDate ?? null,
        amount: Number(payment.amount),
        paidAt: now,
        method: payment.method,
      });
      invoiceEmailSent = true;
    }

    return {
      message: "Xác nhận thanh toán thành công",
      ...result,
      invoiceEmailSent,
    };
  }

  /**
   * Đối soát tự động với CASSO (Google Apps Script → Google Sheet):
   * - Poll sheet lấy giao dịch mới nhất
   * - Khớp nội dung chuyển khoản `GYM {MEMBER_CODE} {PAYMENT_CODE}` + số tiền
   * - Nếu khớp → gọi confirm() để PENDING → PAID (transaction + hoá đơn + thông báo)
   *
   * Chỉ áp dụng cho BANK_TRANSFER / MOMO (thanh toán qua ví / ngân hàng).
   */
  async verifyCasso(id: string, actor: Actor | null, forceRefresh = false) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: {
        member: { select: { id: true, code: true, fullName: true, ownerPartnerId: true } },
      },
    });
    if (!payment)
      throw new NotFoundException("Không tìm thấy giao dịch thanh toán");
    const staffPosMatch = payment.notes?.match(
      /\[STAFF_POS:([0-9a-f-]{36})(?::[0-9a-f-]{36})?\]/i,
    );
    const isStaffPosPayment =
      payment.notes?.includes("[STAFF_POS") ||
      /\[STAFF_POS:[0-9a-f-]{36}(?::[0-9a-f-]{36})?\]/i.test(
        payment.notes ?? "",
      );
    if (isStaffPosPayment && (actor === null || actor.role === Role.MEMBER)) {
      throw new ForbiddenException(
        "Giao dịch tại quầy cần nhân viên phụ trách xác nhận qua CASSO",
      );
    }
    if (isStaffPosPayment && !staffPosMatch) {
      throw new ConflictException(
        "Thông tin nhân viên tạo giao dịch tại quầy không hợp lệ",
      );
    }
    if (staffPosMatch) {
      if (
        actor?.role === Role.STAFF &&
        actor.id.toLowerCase() !== staffPosMatch[1].toLowerCase()
      ) {
        throw new ForbiddenException(
          "Chỉ nhân viên đã tạo giao dịch tại quầy mới có thể đối soát giao dịch này",
        );
      }
      actor = {
        id: staffPosMatch[1],
        role: Role.STAFF,
      };
    }

    if (payment.status !== "PENDING") {
      if (forceRefresh) await this.cassoService.poll(true);
      return {
        matched: true,
        alreadyPaid: true,
        status: payment.status,
        message:
          payment.status === "PAID"
            ? "Giao dịch đã được xác nhận thành công trước đó"
            : `Giao dịch hiện ở trạng thái ${payment.status}`,
      };
    }

    if (payment.method !== "BANK_TRANSFER" && payment.method !== "MOMO") {
      throw new BadRequestException(
        "Đối soát tự động chỉ hỗ trợ phương thức Chuyển khoản / MoMo",
      );
    }

    // payOS: hoá đơn đã có QR payOS → hỏi trạng thái payOS thay vì đọc CASSO
    const payosLink = await this.payos.findLink("PAYMENT", id);
    if (payosLink) {
      const fresh = await this.payos.refresh(payosLink);
      if (fresh.status === "PAID") return this.confirmFromPayos(fresh, actor);
      return {
        matched: false,
        status: payment.status,
        message: "Chưa nhận được thanh toán qua payOS. Hệ thống tự kiểm tra lại sau vài giây.",
      };
    }
    if (await this.payos.isEnabled(payment.member.ownerPartnerId ?? null)) {
      return {
        matched: false,
        status: payment.status,
        message: "Hoá đơn chưa có mã QR payOS — mở lại trang thanh toán để tạo mã.",
      };
    }

    const rows = await this.cassoService.poll(forceRefresh);
    if (!rows.length) {
      return {
        matched: false,
        status: payment.status,
        message: "Chưa đọc được dữ liệu từ CASSO",
      };
    }

    const match = this.cassoService.findMatch(
      rows,
      payment.member.code,
      payment.code,
      Number(payment.amount),
    );
    if (!match) {
      return {
        matched: false,
        status: payment.status,
        message:
          "Chưa thấy giao dịch tương ứng trên CASSO. Vui lòng thử lại sau vài giây.",
      };
    }

    const transactionRef = match.maGd ? String(match.maGd) : undefined;
    const note =
      `Đối soát tự động qua CASSO (${match.ngayDienRa || ""})`.trim();

    let confirmed: Awaited<ReturnType<PaymentsService["confirm"]>>;
    try {
      confirmed = await this.confirm(id, actor, { transactionRef, note });
    } catch (error) {
      const current = await this.prisma.payment.findUnique({
        where: { id },
        select: { status: true },
      });
      if (current?.status !== PaymentStatus.PAID) throw error;
      return {
        matched: true,
        alreadyPaid: true,
        status: current.status,
        message: "Giao dịch đã được xác nhận thành công trước đó",
        transactionRef: transactionRef ?? null,
        amount: match.amount ?? null,
      };
    }

    return {
      matched: true,
      status: "PAID",
      message: "Thanh toán thành công — đã xác nhận giao dịch từ CASSO",
      transactionRef: transactionRef ?? null,
      amount: match.amount ?? null,
      confirmed,
    };
  }

  /**
   * Từ chối / hủy hóa đơn đang chờ (PENDING → CANCELLED):
   * Membership PENDING → CANCELLED, Invoice ISSUED → CANCELLED, thông báo member.
   */
  async reject(id: string, actor: Actor, dto: RejectPaymentDto) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: {
        membership: { include: { package: true } },
        member: { select: { id: true, code: true, fullName: true, ownerPartnerId: true } },
      },
    });
    if (!payment)
      throw new NotFoundException("Không tìm thấy giao dịch thanh toán");
    await this.assertPaymentScope(actor, payment.member?.ownerPartnerId);
    if (payment.status !== "PENDING") {
      throw new BadRequestException(
        "Chỉ hóa đơn đang chờ (PENDING) mới có thể từ chối/hủy",
      );
    }

    const reason = dto.reason?.trim() || "";
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.payment.update({
        where: { id },
        data: {
          status: PaymentStatus.CANCELLED,
          confirmedById: actor.id,
          confirmedAt: now,
          ...(reason
            ? {
                notes: [payment.notes, `Lý do: ${reason}`]
                  .filter(Boolean)
                  .join(" | "),
              }
            : {}),
        },
      });

      // Hoá đơn buổi PT bị từ chối → đề nghị quay về chờ hội viên thanh toán lại
      await onPtSessionPaymentVoided(tx, id);

      let cancelledMembership = null;
      if (payment.membership && payment.membership.status === "PENDING") {
        cancelledMembership = await tx.membership.update({
          where: { id: payment.membership.id },
          data: { status: "CANCELLED" },
        });
      }

      await tx.invoice.updateMany({
        where: { paymentId: id, status: InvoiceStatus.ISSUED },
        data: { status: InvoiceStatus.CANCELLED },
      });

      await tx.notification.create({
        data: {
          memberId: payment.member.id,
          title: "Thanh toán chưa được xác nhận ⚠️",
          content: `Hóa đơn ${payment.code} đã bị từ chối. ${reason ? `Lý do: ${reason}` : "Vui lòng liên hệ lễ tân phòng tập để được hỗ trợ."}`,
          type: "PAYMENT",
          link: "/member/payments",
          referenceType: "PAYMENT_REJECTED",
          referenceId: payment.id,
        },
      });

      return { payment: updated, membership: cancelledMembership };
    });

    await this.auditService.log({
      userId: actor.id,
      action: "PAYMENT_REJECT",
      entity: "Payment",
      entityId: id,
      metadata: {
        code: payment.code,
        amount: payment.amount,
        reason: reason ?? null,
        memberName: payment.member.fullName,
      },
    });

    // Báo tổ quản trị: hóa đơn bị từ chối/hủy (loại người vừa thao tác)
    await this.notificationsService.notifyAdmins(
      {
        type: "PAYMENT",
        aboutMemberId: payment.memberId,
        title: "Hóa đơn đã bị từ chối/hủy ⚠️",
        content: `Hóa đơn ${payment.code} — ${payment.member.fullName} (${payment.member.code}) — ${Number(payment.amount).toLocaleString("vi-VN")} VND đã bị từ chối${reason ? ` (${reason})` : ""}.`,
        link: `/admin/payments/${id}`,
        referenceType: "PAYMENT_REJECTED",
        referenceId: payment.id,
      },
      actor.id,
    );

    return { message: "Đã hủy/từ chối hóa đơn", ...result };
  }

  /** Back-compat: PATCH /payments/:id/cancel */
  async cancel(id: string, actor: Actor) {
    return this.reject(id, actor, { reason: "Hủy bởi lễ tân/quản trị" });
  }

  /**
   * Hoàn tiền (PAID → REFUNDED) — chỉ ADMIN.
   * Không tính REFUNDED vào doanh thu thực nhận; Invoice bị đóng lại.
   */
  async refund(id: string, actor: Actor, dto: RefundPaymentDto) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: {
        membership: { include: { package: true } },
        member: { select: { id: true, code: true, fullName: true, ownerPartnerId: true } },
      },
    });
    if (!payment)
      throw new NotFoundException("Không tìm thấy giao dịch thanh toán");
    await this.assertPaymentScope(actor, payment.member?.ownerPartnerId);
    if (payment.membershipId) {
      throw new BadRequestException(
        "Khoản hoàn gắn với hợp đồng phải đi qua quy trình yêu cầu, xác nhận và phê duyệt chấm dứt",
      );
    }
    if (payment.status !== "PAID") {
      throw new BadRequestException(
        "Chỉ giao dịch đã thanh toán (PAID) mới hoàn tiền được",
      );
    }

    // Chỉ cho hoàn phần còn lại; không ghi nhận phê duyệt là đã chi tiền.
    const paidAmount = Number(payment.amount);
    const previousRefund = Number(payment.refundAmount ?? 0);
    const availableAmount = Math.max(0, paidAmount - previousRefund);
    const refundAmount = dto.refundAmount ?? availableAmount;
    if (refundAmount <= 0) {
      throw new BadRequestException("Số tiền hoàn phải lớn hơn 0");
    }
    if (refundAmount > availableAmount) {
      throw new BadRequestException(
        `Số tiền hoàn không được vượt quá ${availableAmount.toLocaleString("vi-VN")} VND còn lại`,
      );
    }
    const totalRefund = previousRefund + refundAmount;
    const fullyRefunded = totalRefund >= paidAmount;
    const refundMethod = dto.refundMethod ?? "BANK_TRANSFER";
    const refundMethodLabel =
      refundMethod === "CASH" ? "tiền mặt" : "chuyển khoản";

    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const updateCount = await tx.payment.updateMany({
        where: {
          id,
          status: PaymentStatus.PAID,
          refundAmount: payment.refundAmount,
        },
        data: {
          status: fullyRefunded ? PaymentStatus.REFUNDED : PaymentStatus.PAID,
          confirmedById: actor.id,
          confirmedAt: now,
          refundAmount: totalRefund,
          refundMethod,
          notes: [
            payment.notes,
            dto.reason ? `Hoàn tiền: ${dto.reason}` : "Hoàn tiền",
          ]
            .filter(Boolean)
            .join(" | "),
        },
      });
      if (updateCount.count !== 1) {
        throw new ConflictException(
          "Giao dịch vừa được hoàn tiền bởi một thao tác khác",
        );
      }
      const updated = await tx.payment.findUnique({ where: { id } });
      if (!updated)
        throw new NotFoundException("Không tìm thấy giao dịch thanh toán");

      if (fullyRefunded) {
        await tx.invoice.updateMany({
          where: { paymentId: id, status: InvoiceStatus.PAID },
          data: { status: InvoiceStatus.CANCELLED },
        });
        // Hoàn tiền buổi PT → huỷ buổi + lịch tập
        await onPtSessionPaymentRefunded(tx, id);
      }

      let cancelledMembership = null;
      if (
        dto.deactivateMembership &&
        payment.membership &&
        payment.membership.status === "ACTIVE"
      ) {
        const membershipUpdate = await tx.membership.updateMany({
          where: { id: payment.membership.id, status: "ACTIVE" },
          data: {
            status: "CANCELLED",
            cancelRequestedAt: null,
            cancelRequestReason: null,
          },
        });
        if (membershipUpdate.count !== 1) {
          throw new ConflictException(
            "Gói tập vừa thay đổi trạng thái; không thể hoàn tiền",
          );
        }
        cancelledMembership = await tx.membership.findUnique({
          where: { id: payment.membership.id },
        });
        if (!cancelledMembership) {
          throw new NotFoundException("Không tìm thấy gói hội viên cần hủy");
        }
        await tx.payment.updateMany({
          where: {
            membershipId: payment.membership.id,
            status: PaymentStatus.PENDING,
          },
          data: {
            status: PaymentStatus.CANCELLED,
            notes: "Hủy theo yêu cầu quản trị viên",
          },
        });
        await tx.notification.create({
          data: {
            memberId: payment.member.id,
            title: "Gói tập đã bị hủy",
            content: `Gói tập ${payment.membership.package.name} của bạn đã bị hủy${dto.reason ? ` (Lý do: ${dto.reason})` : ""}.`,
            type: "MEMBERSHIP",
            link: "/member/membership",
          },
        });
      }

      await tx.notification.create({
        data: {
          memberId: payment.member.id,
          title: "Đã hoàn tiền 💸",
          content: `Hóa đơn ${payment.code} đã hoàn ${refundAmount.toLocaleString("vi-VN")} VND qua ${refundMethodLabel}.${dto.reason ? " Lý do: " + dto.reason : ""}`,
          type: "PAYMENT",
          link: "/member/payments",
          referenceType: "PAYMENT_REFUNDED",
          referenceId: payment.id,
        },
      });

      return { payment: updated, membership: cancelledMembership };
    });

    await this.auditService.log({
      userId: actor.id,
      action: "PAYMENT_REFUND",
      entity: "Payment",
      entityId: id,
      metadata: {
        code: payment.code,
        amount: payment.amount,
        refundAmount,
        refundMethod,
        reason: dto.reason ?? null,
        deactivateMembership: dto.deactivateMembership ?? false,
        memberName: payment.member.fullName,
      },
    });

    // Báo tổ quản trị: giao dịch đã hoàn tiền (loại người vừa thao tác)
    await this.notificationsService.notifyAdmins(
      {
        type: "PAYMENT",
        aboutMemberId: payment.memberId,
        title: "Đã hoàn tiền giao dịch 💸",
        content: `Hóa đơn ${payment.code} — ${payment.member.fullName} (${payment.member.code}) — hoàn ${refundAmount.toLocaleString("vi-VN")}/${paidAmount.toLocaleString("vi-VN")} VND qua ${refundMethodLabel}${dto.reason ? ` (${dto.reason})` : ""}.`,
        link: `/admin/payments/${id}`,
        referenceType: "PAYMENT_REFUNDED",
        referenceId: payment.id,
      },
      actor.id,
    );

    return { message: "Đã hoàn tiền", ...result };
  }

  /** Thông tin tài khoản nhận tiền (BANK_TRANSFER) + danh sách gateway */
  getBankInfo() {
    return {
      ...BANK_INFO,
      gateways: this.gatewayService.listGateways(),
    };
  }

  // ---------------------------------------------------------------------------
  // payOS — QR động + tự xác nhận thanh toán
  // ---------------------------------------------------------------------------

  /**
   * Lấy (hoặc tạo) mã QR payOS cho hoá đơn chuyển khoản đang chờ.
   * Hội viên của phòng gym đối tác dùng kênh payOS của đối tác; còn lại dùng kênh Gym Master.
   * Trả { enabled: false } khi chủ thể chưa kết nối payOS → FE hiển thị QR chuyển khoản cũ.
   */
  async payosLink(id: string, actor: Actor) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: {
        member: { select: { code: true, fullName: true, ownerPartnerId: true, userId: true } },
      },
    });
    if (!payment) throw new NotFoundException("Không tìm thấy giao dịch thanh toán");
    if (actor.role === Role.MEMBER) {
      if (!payment.member.userId || payment.member.userId.toLowerCase() !== actor.id.toLowerCase()) {
        throw new NotFoundException("Không tìm thấy giao dịch thanh toán");
      }
    } else {
      await this.assertPaymentScope(actor, payment.member.ownerPartnerId);
    }
    const owner = payment.member.ownerPartnerId ?? null;
    if (payment.status !== PaymentStatus.PENDING) {
      const link = await this.payos.findLink("PAYMENT", id);
      return link
        ? { ...this.payos.view(link), paymentStatus: payment.status }
        : { enabled: await this.payos.isEnabled(owner), paymentStatus: payment.status };
    }
    if (payment.method !== PaymentMethod.BANK_TRANSFER) {
      return { enabled: false, paymentStatus: payment.status, reason: "NOT_BANK_TRANSFER" };
    }
    const link = await this.payos.ensureLink({
      owner,
      targetType: "PAYMENT",
      targetId: id,
      amount: Number(payment.amount),
      description: `${payment.member.code} ${payment.code}`,
      returnPath: actor.role === Role.MEMBER ? `/member/payments/${id}` : `/admin/payments/${id}`,
      buyerName: payment.member.fullName,
    });
    if (!link) {
      return {
        enabled: false,
        paymentStatus: payment.status,
        // Quầy của phòng gym đối tác chưa có payOS: trả tài khoản của chính phòng gym, không dùng tài khoản Gym Master
        ...(owner && actor.role !== Role.MEMBER ? { counterBank: await this.payos.counterBank(owner) } : {}),
      };
    }
    return { ...this.payos.view(link), paymentStatus: payment.status };
  }

  /** Link payOS đã PAID → xác nhận hoá đơn (dùng chung cho webhook, kiểm tra tay và vòng tự đối soát). */
  async confirmFromPayos(link: PayosPaymentLink, actor: Actor | null) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: link.targetId },
      select: { id: true, status: true, notes: true },
    });
    if (!payment) throw new NotFoundException("Không tìm thấy giao dịch thanh toán");
    if (payment.status !== PaymentStatus.PENDING) {
      return {
        matched: true,
        alreadyPaid: true,
        status: payment.status,
        message: "Giao dịch đã được xác nhận thành công trước đó",
      };
    }
    // Giao dịch tạo tại quầy: ghi nhận dưới tên nhân viên đã tạo
    const staffPos = payment.notes?.match(/\[STAFF_POS:([0-9a-f-]{36})(?::[0-9a-f-]{36})?\]/i);
    const confirmActor: Actor | null = staffPos ? { id: staffPos[1], role: Role.STAFF } : actor;
    const transactionRef = `PAYOS-${link.reference || link.orderCode.toString()}`;
    try {
      const confirmed = await this.confirm(payment.id, confirmActor, {
        transactionRef,
        note: `Tự xác nhận qua payOS (mã đơn ${link.orderCode.toString()})`,
      });
      return {
        matched: true,
        status: "PAID",
        message: "Thanh toán thành công — payOS đã xác nhận giao dịch",
        transactionRef,
        amount: Number(link.amount),
        confirmed,
      };
    } catch (error) {
      const current = await this.prisma.payment.findUnique({ where: { id: payment.id }, select: { status: true } });
      if (current?.status !== PaymentStatus.PAID) throw error;
      return {
        matched: true,
        alreadyPaid: true,
        status: current.status,
        message: "Giao dịch đã được xác nhận thành công trước đó",
      };
    }
  }

  /** Vòng tự đối soát payOS: link còn chờ → hỏi payOS; link đã PAID mà hoá đơn chưa xác nhận → xác nhận. */
  private async reconcilePayosPayments() {
    if (this.payosReconcileRunning) return;
    this.payosReconcileRunning = true;
    try {
      const now = new Date();
      const links = await this.prisma.payosPaymentLink.findMany({
        where: {
          targetType: "PAYMENT",
          OR: [
            { status: "PENDING", expiresAt: { gt: now }, createdAt: { gt: new Date(now.getTime() - 86_400_000) } },
            { status: "PAID", paidAt: { gt: new Date(now.getTime() - 86_400_000) } },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      });
      for (const link of links) {
        try {
          const fresh = link.status === "PENDING" ? await this.payos.refresh(link) : link;
          if (fresh.status !== "PAID") continue;
          const payment = await this.prisma.payment.findUnique({
            where: { id: fresh.targetId },
            select: { status: true },
          });
          if (payment?.status === PaymentStatus.PENDING) {
            await this.confirmFromPayos(fresh, null);
            this.logger.log(`payOS tự xác nhận hoá đơn ${fresh.targetId}`);
          }
        } catch (e: any) {
          this.logger.warn(`payOS đối soát ${link.orderCode.toString()}: ${e?.message ?? e}`);
        }
      }
    } finally {
      this.payosReconcileRunning = false;
    }
  }
}
