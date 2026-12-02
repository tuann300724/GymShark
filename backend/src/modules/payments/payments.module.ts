import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { PaymentGatewayService } from './gateway/payment-gateway.service';
import { CashGateway } from './gateway/cash.gateway';
import { BankTransferGateway } from './gateway/bank-transfer.gateway';
import { MemberModule } from '../member/member.module';
import { CassoModule } from '../casso/casso.module';
import { PayosModule } from '../payos/payos.module';
import { PayosWebhookController } from './payos-webhook.controller';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [MemberModule, CassoModule, PayosModule, NotificationsModule],
  controllers: [PaymentsController, PayosWebhookController],
  providers: [
    PaymentsService,
    PaymentGatewayService,
    CashGateway,
    BankTransferGateway,
  ],
  exports: [PaymentsService, PaymentGatewayService],
})
export class PaymentsModule {}