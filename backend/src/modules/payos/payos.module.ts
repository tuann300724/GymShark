import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module";
import { PayosController } from "./payos.controller";
import { PayosService } from "./payos.service";

@Module({
  imports: [AuditLogsModule],
  controllers: [PayosController],
  providers: [PayosService],
  exports: [PayosService],
})
export class PayosModule {}
