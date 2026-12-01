import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SupportService } from './support.service';
import {
  SendSupportMessageDto,
  SupportConversationQueryDto,
  UpdateSupportStatusDto,
} from './dto/support.dto';

@ApiTags('Support Chat')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('support')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  // ---------- Hội viên ----------

  @Get('me')
  @Roles(Role.MEMBER)
  @ApiOperation({ summary: 'Hội thoại CSKH của hội viên đang đăng nhập (tự tạo nếu chưa có)' })
  myThread(@CurrentUser('id') userId: string) {
    return this.support.getMyThread(userId);
  }

  @Post('me/messages')
  @Roles(Role.MEMBER)
  @ApiOperation({ summary: 'Hội viên gửi tin nhắn tới đội ngũ chăm sóc khách hàng' })
  sendMine(@CurrentUser('id') userId: string, @Body() dto: SendSupportMessageDto) {
    return this.support.sendAsMember(userId, dto);
  }

  @Get('me/unread')
  @Roles(Role.MEMBER)
  @ApiOperation({ summary: 'Số tin CSKH hội viên chưa đọc' })
  myUnread(@CurrentUser('id') userId: string) {
    return this.support.myUnread(userId);
  }

  // ---------- Đối tác (chủ + nhân viên đối tác dùng chung 1 hội thoại) ----------

  @Get('partner/me')
  @Roles(Role.PARTNER)
  @ApiOperation({ summary: 'Hội thoại của đối tác với đội ngũ Gym Master (tự tạo nếu chưa có)' })
  partnerThread(@CurrentUser('id') userId: string) {
    return this.support.getPartnerThread(userId);
  }

  @Post('partner/me/messages')
  @Roles(Role.PARTNER)
  @ApiOperation({ summary: 'Đối tác gửi tin nhắn tới đội ngũ Gym Master' })
  sendPartner(@CurrentUser('id') userId: string, @Body() dto: SendSupportMessageDto) {
    return this.support.sendAsPartner(userId, dto);
  }

  @Get('partner/me/unread')
  @Roles(Role.PARTNER)
  @ApiOperation({ summary: 'Số tin Gym Master gửi đối tác chưa đọc' })
  partnerUnread(@CurrentUser('id') userId: string) {
    return this.support.partnerUnread(userId);
  }

  // ---------- Đội ngũ CSKH ----------

  @Get('conversations')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @ApiOperation({ summary: 'Danh sách hội thoại CSKH (chưa đọc lên đầu)' })
  list(@Query() query: SupportConversationQueryDto) {
    return this.support.listConversations(query);
  }

  @Get('unread')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @ApiOperation({ summary: 'Số hội thoại CSKH đang có tin chưa đọc' })
  unread() {
    return this.support.staffUnread();
  }

  @Get('conversations/:id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @ApiOperation({ summary: 'Chi tiết + tin nhắn của một hội thoại CSKH (đánh dấu đã đọc)' })
  thread(@Param('id') id: string) {
    return this.support.staffThread(id);
  }

  @Post('conversations/:id/messages')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @ApiOperation({ summary: 'Đội ngũ CSKH trả lời hội viên' })
  reply(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: SendSupportMessageDto,
  ) {
    return this.support.sendAsStaff(userId, id, dto);
  }

  @Patch('conversations/:id/status')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @ApiOperation({ summary: 'Đánh dấu đã giải quyết / mở lại hội thoại' })
  status(@Param('id') id: string, @Body() dto: UpdateSupportStatusDto) {
    return this.support.updateStatus(id, dto.status);
  }
}
