import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { PackageType } from "../constants/db-enums";
import { countCreditVisits } from "./membership-usage";

const DAY_MS = 86400000;

/** Làm tròn tiền về bội số 1.000đ (thuận tiện chuyển khoản / chi hoàn). */
export function roundVnd(value: number): number {
  return Math.round(value / 1000) * 1000;
}

export interface PackageChangeQuote {
  /** Phần đã dùng tính theo lượt (gói lượt) hay theo ngày (gói thời hạn) */
  basis: "VISITS" | "DAYS";
  used: number;
  total: number;
  remaining: number;
  /** Số tiền hội viên đã trả cho gói hiện tại */
  paidAmount: number;
  /** Giá trị còn lại của gói hiện tại = đã trả × phần chưa dùng */
  creditAmount: number;
  newPackagePrice: number;
  /** Chênh lệch = giá gói mới − giá trị còn lại (dương: trả thêm, âm: được hoàn) */
  difference: number;
  amountToPay: number;
  refundAmount: number;
  direction: "UPGRADE" | "DOWNGRADE";
}

/**
 * Tính bù trừ khi đổi gói giữa chừng:
 * - Gói lượt: phần chưa dùng = lượt còn lại / tổng lượt.
 * - Gói thời hạn: phần chưa dùng = số ngày còn lại / tổng số ngày.
 * Ví dụ gói 1.000.000đ dùng được một nửa → còn 500.000đ; đổi sang gói 800.000đ
 * thì trả thêm 300.000đ, đổi sang gói 300.000đ thì được hoàn 200.000đ.
 */
export async function quotePackageChange(
  prisma: PrismaService,
  current: {
    memberId: string;
    startDate: Date;
    endDate: Date;
    price: Prisma.Decimal | number;
    finalAmount: Prisma.Decimal | number | null;
    package: { type: string; visitLimit: number | null };
  },
  newPackagePriceInput: Prisma.Decimal | number,
  now = new Date(),
): Promise<PackageChangeQuote> {
  const paidAmount = Number(current.finalAmount ?? current.price);
  const limit = current.package.visitLimit ?? 0;
  let basis: PackageChangeQuote["basis"] = "DAYS";
  let used: number;
  let total: number;

  if (current.package.type === PackageType.CREDIT_BASED && limit > 0) {
    basis = "VISITS";
    total = limit;
    used = Math.min(limit, await countCreditVisits(prisma, current.memberId, current.startDate));
  } else {
    total = Math.max(
      1,
      Math.ceil((current.endDate.getTime() - current.startDate.getTime()) / DAY_MS),
    );
    const remainingDays = Math.max(
      0,
      Math.min(total, Math.ceil((current.endDate.getTime() - now.getTime()) / DAY_MS)),
    );
    used = total - remainingDays;
  }

  const remaining = Math.max(0, total - used);
  const creditAmount = roundVnd((paidAmount * remaining) / total);
  const newPackagePrice = Number(newPackagePriceInput);
  const difference = newPackagePrice - creditAmount;
  return {
    basis,
    used,
    total,
    remaining,
    paidAmount,
    creditAmount,
    newPackagePrice,
    difference,
    amountToPay: Math.max(0, difference),
    refundAmount: Math.max(0, -difference),
    direction: difference > 0 ? "UPGRADE" : "DOWNGRADE",
  };
}

/**
 * Gói đã gia hạn trước (ACTIVE, chưa tới ngày bắt đầu) phải nối tiếp gói mới vừa đổi:
 * dời ngày bắt đầu về ngày kết thúc gói mới, giữ nguyên thời lượng từng gói.
 */
export async function shiftUpcomingMemberships(
  tx: Prisma.TransactionClient,
  memberId: string,
  excludeId: string,
  chainStart: Date,
): Promise<void> {
  const upcoming = await tx.membership.findMany({
    where: { memberId, status: "ACTIVE", startDate: { gt: new Date() }, id: { not: excludeId } },
    orderBy: { startDate: "asc" },
    select: { id: true, startDate: true, endDate: true },
  });
  let cursor = chainStart;
  for (const m of upcoming) {
    const duration = m.endDate.getTime() - m.startDate.getTime();
    const endDate = new Date(cursor.getTime() + duration);
    await tx.membership.update({
      where: { id: m.id },
      data: { startDate: cursor, endDate },
    });
    cursor = endDate;
  }
}

/** Mã hoá đơn/giao dịch INV-YYYY-NNNN chưa dùng (dùng chung cho payment + invoice). */
export async function nextPaymentCode(prisma: PrismaService): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  const last = await prisma.payment.findFirst({
    where: { code: { startsWith: prefix } },
    orderBy: { code: "desc" },
    select: { code: true },
  });
  let sequence = last ? parseInt(last.code.slice(prefix.length), 10) || 0 : 0;
  for (let i = 0; i < 500; i++) {
    sequence += 1;
    const code = `${prefix}${String(sequence).padStart(4, "0")}`;
    const [payment, invoice] = await Promise.all([
      prisma.payment.findUnique({ where: { code }, select: { id: true } }),
      prisma.invoice.findUnique({ where: { invoiceNumber: code }, select: { id: true } }),
    ]);
    if (!payment && !invoice) return code;
  }
  return `${prefix}${Date.now()}`;
}
