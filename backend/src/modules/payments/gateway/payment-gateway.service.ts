import { Injectable } from '@nestjs/common';
import { CashGateway } from './cash.gateway';
import { BankTransferGateway } from './bank-transfer.gateway';
import { GatewayMethod, PaymentGateway } from './payment-gateway.interface';

/**
 * Registry các cổng thanh toán. PaymentsService dùng service này để lấy gateway
 * theo phương thức thay vì if/else. Chuyển khoản tự xác nhận qua payOS (modules/payos).
 */
@Injectable()
export class PaymentGatewayService {
  private readonly gateways = new Map<GatewayMethod, PaymentGateway>();

  constructor(cashGateway: CashGateway, bankTransferGateway: BankTransferGateway) {
    this.register(cashGateway);
    this.register(bankTransferGateway);
  }

  private register(gateway: PaymentGateway) {
    this.gateways.set(gateway.method, gateway);
  }

  /** Cổng của phương thức; undefined nếu phương thức cũ không còn cổng (vd MoMo / thẻ) */
  findGateway(method: string): PaymentGateway | undefined {
    return this.gateways.get(method as GatewayMethod);
  }

  /** Danh sách các phương thức + trạng thái tích hợp (cho Swagger / UI) */
  listGateways() {
    return Array.from(this.gateways.values()).map((g) => ({
      method: g.method,
      manualConfirmation: g.manualConfirmation,
      integrated: g.integrated,
    }));
  }
}
