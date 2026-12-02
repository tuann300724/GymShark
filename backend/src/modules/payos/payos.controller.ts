import { Body, Controller, Delete, Get, Post, Put, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IsNotEmpty, IsString, MaxLength } from "class-validator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { Role } from "../../common/enums/role.enum";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { assertPartnerOwner, resolvePartnerIdForUser } from "../../common/utils/partner-scope";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit-logs/audit-logs.service";
import { PayosService } from "./payos.service";

export class PayosChannelDto {
  @IsString()
  @IsNotEmpty({ message: "Vui lòng nhập Client ID" })
  @MaxLength(200)
  clientId: string;

  @IsString()
  @IsNotEmpty({ message: "Vui lòng nhập API Key" })
  @MaxLength(500)
  apiKey: string;

  @IsString()
  @IsNotEmpty({ message: "Vui lòng nhập Checksum Key" })
  @MaxLength(500)
  checksumKey: string;
}

/**
 * Cấu hình kênh payOS:
 * - /payos/system/*  — ADMIN cấu hình tài khoản nhận tiền của Gym Master
 * - /payos/partner/* — chủ đối tác cấu hình tài khoản nhận tiền của phòng gym mình
 */
@ApiTags("payOS")
@ApiBearerAuth("JWT-auth")
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("payos")
export class PayosController {
  constructor(
    private readonly payos: PayosService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async partnerOwner(userId: string) {
    await assertPartnerOwner(this.prisma, userId);
    return (await resolvePartnerIdForUser(this.prisma, userId))!;
  }

  @Get("system/channel")
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: "Trạng thái kết nối payOS của Gym Master" })
  systemStatus() {
    return this.payos.channelStatus(null);
  }

  @Put("system/channel")
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: "Lưu khoá payOS của Gym Master (kiểm tra với payOS trước khi lưu)" })
  async saveSystem(@Body() dto: PayosChannelDto, @CurrentUser("id") userId: string) {
    const res = await this.payos.saveChannel(null, dto);
    await this.audit.log({ userId, action: "PAYOS_CONNECT", entity: "PayosChannel", entityId: res.channelId });
    return { ...res, status: await this.payos.channelStatus(null) };
  }

  @Post("system/channel/webhook")
  @Roles(Role.ADMIN)
  registerSystemWebhook() {
    return this.payos.registerWebhook(null);
  }

  @Delete("system/channel")
  @Roles(Role.ADMIN)
  async disconnectSystem(@CurrentUser("id") userId: string) {
    await this.audit.log({ userId, action: "PAYOS_DISCONNECT", entity: "PayosChannel", entityId: "system" });
    return this.payos.disconnect(null);
  }

  @Get("partner/channel")
  @Roles(Role.PARTNER)
  @ApiOperation({ summary: "Trạng thái kết nối payOS của phòng gym đối tác" })
  async partnerStatus(@CurrentUser("id") userId: string) {
    const partnerId = await resolvePartnerIdForUser(this.prisma, userId);
    return this.payos.channelStatus(partnerId ?? "__none__");
  }

  @Put("partner/channel")
  @Roles(Role.PARTNER)
  async savePartner(@Body() dto: PayosChannelDto, @CurrentUser("id") userId: string) {
    const partnerId = await this.partnerOwner(userId);
    const res = await this.payos.saveChannel(partnerId, dto);
    await this.audit.log({ userId, action: "PAYOS_CONNECT", entity: "PayosChannel", entityId: res.channelId });
    return { ...res, status: await this.payos.channelStatus(partnerId) };
  }

  @Post("partner/channel/webhook")
  @Roles(Role.PARTNER)
  async registerPartnerWebhook(@CurrentUser("id") userId: string) {
    return this.payos.registerWebhook(await this.partnerOwner(userId));
  }

  @Delete("partner/channel")
  @Roles(Role.PARTNER)
  async disconnectPartner(@CurrentUser("id") userId: string) {
    const partnerId = await this.partnerOwner(userId);
    await this.audit.log({ userId, action: "PAYOS_DISCONNECT", entity: "PayosChannel", entityId: partnerId });
    return this.payos.disconnect(partnerId);
  }
}
