import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, PayosChannel, PayosPaymentLink } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { maskSecret, openSecret, sealSecret } from "../../common/utils/secret-box";
import {
  PayosCredentials,
  PayosError,
  cancelPaymentLink,
  confirmWebhook,
  createPaymentLink,
  getPaymentInfo,
  verifySignature,
} from "./payos.client";

export type PayosTargetType = "PAYMENT" | "BEVERAGE";
/** NULL = kênh của Gym Master; còn lại = id đối tác */
export type PayosOwner = string | null;

const SYSTEM_ENV_ID = "__env__";

@Injectable()
export class PayosService {
  private readonly logger = new Logger(PayosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  // ---------------------------------------------------------------------------
  // Kênh payOS
  // ---------------------------------------------------------------------------

  private sameOwner(owner: PayosOwner): Prisma.PayosChannelWhereInput {
    return { ownerPartnerId: owner ? owner.toLowerCase() : null };
  }

  /** Kênh đang dùng của chủ thể. Gym Master có thể cấu hình qua biến môi trường PAYOS_*. */
  async getChannel(owner: PayosOwner): Promise<{ channel: PayosChannel | null; creds: PayosCredentials } | null> {
    const channel = await this.prisma.payosChannel.findFirst({
      where: { ...this.sameOwner(owner), status: "ACTIVE" },
    });
    if (channel) {
      try {
        return {
          channel,
          creds: {
            clientId: channel.clientId,
            apiKey: openSecret(channel.apiKeyEnc),
            checksumKey: openSecret(channel.checksumKeyEnc),
          },
        };
      } catch (e: any) {
        this.logger.error(`Không giải mã được khoá payOS (${channel.id}): ${e.message}`);
        return null;
      }
    }
    if (!owner) {
      const clientId = this.config.get<string>("PAYOS_CLIENT_ID")?.trim();
      const apiKey = this.config.get<string>("PAYOS_API_KEY")?.trim();
      const checksumKey = this.config.get<string>("PAYOS_CHECKSUM_KEY")?.trim();
      if (clientId && apiKey && checksumKey) {
        return { channel: null, creds: { clientId, apiKey, checksumKey } };
      }
    }
    return null;
  }

  async isEnabled(owner: PayosOwner) {
    return Boolean(await this.getChannel(owner));
  }

  /** Tài khoản ngân hàng đối tác đã khai báo (null nếu chưa có) — để nhận chuyển khoản tại quầy. */
  async counterBank(partnerId: string) {
    const bank = await this.prisma.partner.findUnique({
      where: { id: partnerId },
      select: { bankCode: true, bankAccountNumber: true, bankAccountName: true },
    });
    if (!bank?.bankCode || !bank.bankAccountNumber) return null;
    return {
      bankCode: bank.bankCode,
      accountNumber: bank.bankAccountNumber,
      accountName: bank.bankAccountName,
    };
  }

  /** Bản ghi kênh trong DB; Gym Master dùng biến môi trường thì tạo bản ghi đại diện để gắn link. */
  private async channelRecord(owner: PayosOwner, creds: PayosCredentials, channel: PayosChannel | null) {
    if (channel) return channel;
    const existing = await this.prisma.payosChannel.findUnique({ where: { id: SYSTEM_ENV_ID } });
    if (existing) return existing;
    return this.prisma.payosChannel.create({
      data: {
        id: SYSTEM_ENV_ID,
        ownerPartnerId: null,
        clientId: creds.clientId,
        apiKeyEnc: sealSecret(creds.apiKey),
        checksumKeyEnc: sealSecret(creds.checksumKey),
        status: "ENV",
      },
    });
  }

  webhookUrlFor(owner: PayosOwner) {
    const apiBase = (
      this.config.get<string>("PUBLIC_API_URL") ||
      `http://localhost:${this.config.get<string>("PORT") || 3001}/api`
    ).replace(/\/+$/, "");
    return `${apiBase}/payos/webhook/${owner ? owner.toLowerCase() : "system"}`;
  }

  async channelStatus(owner: PayosOwner) {
    const channel = await this.prisma.payosChannel.findFirst({
      where: { ...this.sameOwner(owner), status: "ACTIVE" },
    });
    const envConfigured =
      !owner &&
      Boolean(
        this.config.get<string>("PAYOS_CLIENT_ID") &&
          this.config.get<string>("PAYOS_API_KEY") &&
          this.config.get<string>("PAYOS_CHECKSUM_KEY"),
      );
    const stats = channel
      ? await this.prisma.payosPaymentLink.groupBy({
          by: ["status"],
          where: { channelId: channel.id },
          _count: { _all: true },
        })
      : [];
    return {
      connected: Boolean(channel) || envConfigured,
      source: channel ? "DATABASE" : envConfigured ? "ENV" : null,
      clientId: channel ? maskSecret(channel.clientId) : null,
      verifiedAt: channel?.verifiedAt ?? null,
      webhookUrl: this.webhookUrlFor(owner),
      webhookConfirmedAt: channel?.webhookConfirmedAt ?? null,
      lastError: channel?.lastError ?? null,
      updatedAt: channel?.updatedAt ?? null,
      linkStats: Object.fromEntries(stats.map((s) => [s.status, s._count._all])),
    };
  }

  /**
   * Lưu khoá payOS sau khi kiểm tra: tạo thử 1 link 2.000đ rồi huỷ ngay — khoá sai
   * (Client ID / API Key) hoặc Checksum Key sai đều bị payOS từ chối ở bước này.
   */
  async saveChannel(owner: PayosOwner, input: PayosCredentials) {
    const creds = {
      clientId: input.clientId.trim(),
      apiKey: input.apiKey.trim(),
      checksumKey: input.checksumKey.trim(),
    };
    const orderCode = this.newOrderCode();
    const front = this.frontendUrl();
    try {
      await createPaymentLink(creds, {
        orderCode,
        amount: 2000,
        description: "KIEM TRA KET NOI",
        returnUrl: front,
        cancelUrl: front,
        expiredAt: Math.floor(Date.now() / 1000) + 600,
      });
      await cancelPaymentLink(creds, orderCode, "Kiểm tra kết nối Gym Master").catch(() => undefined);
    } catch (e) {
      const msg = e instanceof PayosError ? e.message : String(e);
      throw new BadRequestException(
        `payOS từ chối khoá vừa nhập: ${msg}. Kiểm tra lại Client ID, API Key và Checksum Key của kênh thanh toán.`,
      );
    }

    const data = {
      clientId: creds.clientId,
      apiKeyEnc: sealSecret(creds.apiKey),
      checksumKeyEnc: sealSecret(creds.checksumKey),
      status: "ACTIVE",
      verifiedAt: new Date(),
      lastError: null,
    };
    const existing = await this.prisma.payosChannel.findFirst({
      where: { ...this.sameOwner(owner), id: { not: SYSTEM_ENV_ID } },
      orderBy: { createdAt: "desc" },
    });
    const sameClient = existing?.clientId === creds.clientId;
    const channel = existing
      ? await this.prisma.payosChannel.update({
          where: { id: existing.id },
          // Đổi sang kênh khác → webhook phải đăng ký lại
          data: { ...data, ...(sameClient ? {} : { webhookUrl: null, webhookConfirmedAt: null }) },
        })
      : await this.prisma.payosChannel.create({
          data: { ...data, ownerPartnerId: owner ? owner.toLowerCase() : null },
        });

    // Thử đăng ký webhook luôn; lỗi (vd đang chạy localhost) không chặn việc lưu khoá
    const webhook = await this.registerWebhook(owner).catch((e) => ({ ok: false, message: String(e?.message ?? e) }));
    return { channelId: channel.id, webhook };
  }

  async registerWebhook(owner: PayosOwner) {
    const found = await this.getChannel(owner);
    if (!found?.channel) throw new NotFoundException("Chưa kết nối payOS");
    const url = this.webhookUrlFor(owner);
    try {
      await confirmWebhook(found.creds, url);
      await this.prisma.payosChannel.update({
        where: { id: found.channel.id },
        data: { webhookUrl: url, webhookConfirmedAt: new Date(), lastError: null },
      });
      return { ok: true, message: "payOS đã xác nhận webhook — giao dịch sẽ được báo về ngay khi khách chuyển khoản." };
    } catch (e: any) {
      const message = `Chưa đăng ký được webhook (${e?.message ?? e}). Hệ thống vẫn tự kiểm tra trạng thái với payOS vài giây một lần.`;
      await this.prisma.payosChannel.update({
        where: { id: found.channel.id },
        data: { lastError: message },
      });
      return { ok: false, message };
    }
  }

  async disconnect(owner: PayosOwner) {
    await this.prisma.payosChannel.updateMany({
      where: { ...this.sameOwner(owner), status: "ACTIVE" },
      data: { status: "DISABLED" },
    });
    return { message: "Đã ngắt kết nối payOS. Chuyển khoản sẽ quay về cách xác nhận cũ." };
  }

  // ---------------------------------------------------------------------------
  // Link thanh toán
  // ---------------------------------------------------------------------------

  private frontendUrl() {
    return (this.config.get<string>("FRONTEND_URL") || "http://localhost:3000").replace(/\/+$/, "");
  }

  /** orderCode payOS: số nguyên dương duy nhất trong kênh (ms hiện tại × 100 + ngẫu nhiên). */
  private newOrderCode() {
    return Date.now() * 100 + Math.floor(Math.random() * 100);
  }

  /** Nội dung chuyển khoản payOS tối đa 25 ký tự, chỉ chữ/số/khoảng trắng. */
  private description(text: string) {
    return text
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/đ/gi, "D")
      .toUpperCase()
      .replace(/[^A-Z0-9 ]/g, "")
      .trim()
      .slice(0, 25);
  }

  /**
   * Lấy link đang chờ của đối tượng (cùng số tiền, chưa hết hạn) hoặc tạo link mới.
   * Trả null nếu chủ thể chưa kết nối payOS → nơi gọi dùng cách cũ.
   */
  async ensureLink(input: {
    owner: PayosOwner;
    targetType: PayosTargetType;
    targetId: string;
    amount: number;
    description: string;
    returnPath: string;
    buyerName?: string;
    expiresInMinutes?: number;
  }): Promise<PayosPaymentLink | null> {
    const found = await this.getChannel(input.owner);
    if (!found) return null;
    const amount = Math.round(input.amount);
    if (amount < 1000) throw new BadRequestException("Số tiền thanh toán qua payOS tối thiểu 1.000 VND");
    const channel = await this.channelRecord(input.owner, found.creds, found.channel);

    const now = new Date();
    const reusable = await this.prisma.payosPaymentLink.findFirst({
      where: {
        channelId: channel.id,
        targetType: input.targetType,
        targetId: input.targetId,
        status: { in: ["PENDING", "PAID"] },
      },
      orderBy: { createdAt: "desc" },
    });
    if (
      reusable &&
      (reusable.status === "PAID" ||
        (Number(reusable.amount) === amount && (!reusable.expiresAt || reusable.expiresAt > now)))
    ) {
      return reusable;
    }
    if (reusable?.status === "PENDING") {
      await cancelPaymentLink(found.creds, reusable.orderCode.toString(), "Đổi số tiền / hết hạn").catch(() => undefined);
      await this.prisma.payosPaymentLink.update({ where: { id: reusable.id }, data: { status: "CANCELLED" } });
    }

    const expiresAt = new Date(now.getTime() + (input.expiresInMinutes ?? 24 * 60) * 60_000);
    const returnUrl = `${this.frontendUrl()}${input.returnPath}`;
    for (let attempt = 0; attempt < 3; attempt++) {
      const orderCode = this.newOrderCode();
      // payOS khớp giao dịch theo orderCode; nội dung CK để ngắn (≤ 9 ký tự) cho mọi ngân hàng
      const description = `GM${String(orderCode).slice(-7)}`;
      let created;
      try {
        created = await createPaymentLink(found.creds, {
          orderCode,
          amount,
          description,
          returnUrl,
          cancelUrl: returnUrl,
          buyerName: input.buyerName ? this.description(input.buyerName) : undefined,
          items: [{ name: this.description(input.description) || "GYM MASTER", quantity: 1, price: amount }],
          expiredAt: Math.floor(expiresAt.getTime() / 1000),
        });
      } catch (e) {
        if (e instanceof PayosError && attempt < 2 && /tồn tại|exist/i.test(e.message)) continue;
        const msg = e instanceof PayosError ? e.message : String(e);
        throw new BadRequestException(`Không tạo được mã QR payOS: ${msg}`);
      }
      return this.prisma.payosPaymentLink.create({
        data: {
          channelId: channel.id,
          ownerPartnerId: input.owner ? input.owner.toLowerCase() : null,
          orderCode: BigInt(orderCode),
          targetType: input.targetType,
          targetId: input.targetId,
          amount,
          description: created.description || description,
          paymentLinkId: created.paymentLinkId,
          checkoutUrl: created.checkoutUrl,
          qrCode: created.qrCode,
          bin: created.bin,
          accountNumber: created.accountNumber,
          accountName: created.accountName,
          expiresAt,
        },
      });
    }
    throw new BadRequestException("Không tạo được mã QR payOS, vui lòng thử lại");
  }

  findLink(targetType: PayosTargetType, targetId: string) {
    return this.prisma.payosPaymentLink.findFirst({
      where: { targetType, targetId, status: { in: ["PENDING", "PAID"] } },
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Hỏi payOS trạng thái link còn PENDING (dự phòng khi webhook chưa tới — vd chạy localhost).
   * Trả link đã cập nhật.
   */
  async refresh(link: PayosPaymentLink): Promise<PayosPaymentLink> {
    if (link.status !== "PENDING") return link;
    const channel = await this.prisma.payosChannel.findUnique({ where: { id: link.channelId } });
    if (!channel) return link;
    let info;
    try {
      info = await getPaymentInfo(
        {
          clientId: channel.clientId,
          apiKey: openSecret(channel.apiKeyEnc),
          checksumKey: openSecret(channel.checksumKeyEnc),
        },
        link.orderCode.toString(),
      );
    } catch (e: any) {
      this.logger.warn(`payOS refresh ${link.orderCode}: ${e?.message ?? e}`);
      return link;
    }
    if (info.status === "PAID" || (info.amountPaid ?? 0) >= Number(link.amount)) {
      return this.markPaid(link.id, info.transactions?.[info.transactions.length - 1]?.reference ?? null);
    }
    if (info.status === "CANCELLED" || info.status === "EXPIRED") {
      return this.prisma.payosPaymentLink.update({ where: { id: link.id }, data: { status: info.status } });
    }
    return link;
  }

  private async markPaid(linkId: string, reference: string | null) {
    await this.prisma.payosPaymentLink.updateMany({
      where: { id: linkId, status: "PENDING" },
      data: { status: "PAID", paidAt: new Date(), reference },
    });
    return this.prisma.payosPaymentLink.findUniqueOrThrow({ where: { id: linkId } });
  }

  /** Đơn nước đã dùng link PAID để lập hoá đơn → khoá lại, không dùng lần 2. */
  async consume(linkId: string) {
    const res = await this.prisma.payosPaymentLink.updateMany({
      where: { id: linkId, status: "PAID", consumedAt: null },
      data: { consumedAt: new Date() },
    });
    return res.count === 1;
  }

  /**
   * Webhook payOS: kiểm chữ ký bằng Checksum Key của đúng kênh rồi đánh dấu link PAID.
   * Trả link vừa thanh toán (nếu có) để nơi gọi xác nhận hoá đơn.
   */
  async handleWebhook(ownerKey: string, body: any): Promise<PayosPaymentLink | null> {
    const owner: PayosOwner = ownerKey === "system" ? null : ownerKey.toLowerCase();
    const found = await this.getChannel(owner);
    if (!found) {
      this.logger.warn(`payOS webhook: kênh ${ownerKey} chưa kết nối`);
      return null;
    }
    const data = body?.data;
    if (!data || typeof data !== "object" || !verifySignature(found.creds.checksumKey, data, body?.signature)) {
      this.logger.warn(`payOS webhook ${ownerKey}: chữ ký không hợp lệ — bỏ qua`);
      return null;
    }
    const success = body?.success === true || body?.code === "00" || data.code === "00";
    if (!success) return null;
    const channel = await this.channelRecord(owner, found.creds, found.channel);
    const link = await this.prisma.payosPaymentLink.findFirst({
      where: { channelId: channel.id, orderCode: BigInt(String(data.orderCode)) },
    });
    // Request thử của payOS khi đăng ký webhook (orderCode mẫu) → không có link, vẫn trả 200
    if (!link) return null;
    if (Number(data.amount) < Number(link.amount)) {
      this.logger.warn(`payOS webhook ${link.orderCode}: số tiền ${data.amount} < ${link.amount}`);
      return null;
    }
    return this.markPaid(link.id, data.reference ? String(data.reference) : null);
  }

  /** Thông tin hiển thị QR cho FE (không lộ khoá). */
  view(link: PayosPaymentLink) {
    return {
      enabled: true,
      id: link.id,
      orderCode: link.orderCode.toString(),
      amount: Number(link.amount),
      description: link.description,
      checkoutUrl: link.checkoutUrl,
      qrCode: link.qrCode,
      bin: link.bin,
      accountNumber: link.accountNumber,
      accountName: link.accountName,
      status: link.status,
      paidAt: link.paidAt,
      expiresAt: link.expiresAt,
    };
  }
}
