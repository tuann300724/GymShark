import { createHmac } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";

/** Quầy lễ tân: partnerId null = phòng của Gym Master */
export interface Counter {
  partnerId: string | null;
  branchId: string | null;
}

const WINDOW_MS = 60_000;
/** Nhận mã đang hiện và 2 mã liền trước — đủ thời gian nhập mã rồi quét khuôn mặt */
const ACCEPTED_WINDOWS = 3;

function codeAt(counter: Counter, window: number): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("Thiếu JWT_SECRET để tạo mã tại quầy");
  const id = `counter-code:${counter.partnerId ?? "system"}:${counter.branchId ?? ""}:${window}`;
  const digest = createHmac("sha256", secret).update(id.toLowerCase()).digest();
  return String(digest.readUInt32BE(0) % 1_000_000).padStart(6, "0");
}

/** Mã 6 số đang hiệu lực của một quầy (đổi mỗi phút, không cần lưu DB) */
export function currentCounterCode(counter: Counter) {
  const now = Date.now();
  return {
    code: codeAt(counter, Math.floor(now / WINDOW_MS)),
    expiresInMs: WINDOW_MS - (now % WINDOW_MS),
  };
}

/** Tìm quầy đang hiển thị mã này; null nếu mã sai hoặc đã hết hạn */
export async function findCounterByCode(
  prisma: PrismaService,
  code: string,
): Promise<Counter | null> {
  const partners = await prisma.partner.findMany({
    where: { status: "APPROVED" },
    select: { id: true, branches: { select: { id: true } } },
  });
  const counters: Counter[] = [
    { partnerId: null, branchId: null },
    ...partners.flatMap((p) => [
      { partnerId: p.id, branchId: null },
      ...p.branches.map((b) => ({ partnerId: p.id, branchId: b.id })),
    ]),
  ];
  const window = Math.floor(Date.now() / WINDOW_MS);
  for (let i = 0; i < ACCEPTED_WINDOWS; i++) {
    const found = counters.find((c) => codeAt(c, window - i) === code);
    if (found) return found;
  }
  return null;
}
