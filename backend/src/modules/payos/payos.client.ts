import { createHmac, timingSafeEqual } from "crypto";

/**
 * Client tối giản cho API payOS (https://payos.vn/docs) — dùng fetch + HMAC-SHA256 của Node,
 * không cần SDK. Base URL đổi được qua PAYOS_API_BASE (dùng cho môi trường thử nghiệm).
 */
export interface PayosCredentials {
  clientId: string;
  apiKey: string;
  checksumKey: string;
}

export interface PayosCreateResult {
  bin: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  description: string;
  orderCode: number;
  currency: string;
  paymentLinkId: string;
  status: string;
  checkoutUrl: string;
  qrCode: string;
  expiredAt?: number | null;
}

export interface PayosPaymentInfo {
  id: string;
  orderCode: number;
  amount: number;
  amountPaid: number;
  amountRemaining: number;
  status: string; // PENDING | PROCESSING | PAID | CANCELLED | EXPIRED | UNDERPAID ...
  transactions?: { reference?: string; amount?: number; transactionDateTime?: string }[];
}

export class PayosError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

const base = () => (process.env.PAYOS_API_BASE || "https://api-merchant.payos.vn").replace(/\/+$/, "");

export function hmac(checksumKey: string, data: string): string {
  return createHmac("sha256", checksumKey).update(data).digest("hex");
}

/** Chuỗi ký của dữ liệu webhook / response: sắp xếp key a→z, "key=value" nối bằng "&". */
export function signObject(checksumKey: string, data: Record<string, unknown>): string {
  const str = Object.keys(data)
    .sort()
    .map((k) => {
      let v = data[k];
      if (v === null || v === undefined || v === "null" || v === "undefined") v = "";
      else if (Array.isArray(v))
        v = JSON.stringify(
          v.map((item) =>
            item && typeof item === "object"
              ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
              : item,
          ),
        );
      return `${k}=${v}`;
    })
    .join("&");
  return hmac(checksumKey, str);
}

export function verifySignature(
  checksumKey: string,
  data: Record<string, unknown>,
  signature: string,
): boolean {
  if (!signature) return false;
  const expected = Buffer.from(signObject(checksumKey, data));
  const actual = Buffer.from(String(signature));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function call<T>(
  creds: PayosCredentials,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base()}${path}`, {
      method,
      headers: {
        "x-client-id": creds.clientId,
        "x-api-key": creds.apiKey,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e: any) {
    throw new PayosError(`Không kết nối được payOS: ${e?.message ?? e}`);
  }
  const json = (await res.json().catch(() => null)) as { code?: string; desc?: string; data?: T } | null;
  if (!res.ok || !json || json.code !== "00") {
    throw new PayosError(json?.desc || `payOS trả lỗi HTTP ${res.status}`, json?.code);
  }
  return json.data as T;
}

export function createPaymentLink(
  creds: PayosCredentials,
  input: {
    orderCode: number;
    amount: number;
    description: string;
    returnUrl: string;
    cancelUrl: string;
    buyerName?: string;
    items?: { name: string; quantity: number; price: number }[];
    expiredAt?: number;
  },
) {
  const signature = hmac(
    creds.checksumKey,
    `amount=${input.amount}&cancelUrl=${input.cancelUrl}&description=${input.description}&orderCode=${input.orderCode}&returnUrl=${input.returnUrl}`,
  );
  return call<PayosCreateResult>(creds, "POST", "/v2/payment-requests", { ...input, signature });
}

export function getPaymentInfo(creds: PayosCredentials, orderCode: number | string) {
  return call<PayosPaymentInfo>(creds, "GET", `/v2/payment-requests/${orderCode}`);
}

export function cancelPaymentLink(creds: PayosCredentials, orderCode: number | string, reason?: string) {
  return call<PayosPaymentInfo>(creds, "POST", `/v2/payment-requests/${orderCode}/cancel`, {
    cancellationReason: reason ?? "Huỷ từ Gym Master",
  });
}

/** Đăng ký webhook URL cho kênh — payOS gửi thử 1 request tới URL, URL phải trả 2xx. */
export function confirmWebhook(creds: PayosCredentials, webhookUrl: string) {
  return call<unknown>(creds, "POST", "/confirm-webhook", { webhookUrl });
}
