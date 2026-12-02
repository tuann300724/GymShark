import { Body, Controller, HttpCode, Logger, Param, Post } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import { PayosService } from "../payos/payos.service";
import { PaymentsService } from "./payments.service";

/**
 * Webhook payOS (public, không JWT) — payOS gọi khi có giao dịch vào tài khoản của kênh.
 *   /api/payos/webhook/system       → kênh Gym Master
 *   /api/payos/webhook/<partnerId>  → kênh của phòng gym đối tác
 * Chữ ký được kiểm bằng Checksum Key của đúng kênh; luôn trả 200 để payOS không gửi lại vô hạn.
 */
@ApiExcludeController()
@SkipThrottle()
@Controller("payos/webhook")
export class PayosWebhookController {
  private readonly logger = new Logger(PayosWebhookController.name);

  constructor(
    private readonly payos: PayosService,
    private readonly payments: PaymentsService,
  ) {}

  @Post(":owner")
  @HttpCode(200)
  async handle(@Param("owner") owner: string, @Body() body: unknown) {
    try {
      const link = await this.payos.handleWebhook(owner, body);
      if (link?.targetType === "PAYMENT") {
        await this.payments.confirmFromPayos(link, null);
      }
      // BEVERAGE: màn POS thấy link PAID ở lần kiểm tra kế tiếp rồi lập hoá đơn bán nước
      return { success: true };
    } catch (e: any) {
      this.logger.warn(`payOS webhook (${owner}): ${e?.message ?? e}`);
      return { success: false };
    }
  }
}
