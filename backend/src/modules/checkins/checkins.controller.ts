import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CheckinsService } from './checkins.service';
import {
  CheckInDto,
  FaceCheckInDto,
  FaceScanDto,
  GetCheckinsQueryDto,
  MyHistoryQueryDto,
  StaffCheckInDto,
} from './dto/checkin.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Check-ins')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('checkins')
export class CheckinsController {
  constructor(private readonly checkinsService: CheckinsService) {}

  // ---------------------------------------------------------------------------
  // Admin / Staff — toàn hệ thống
  // ---------------------------------------------------------------------------

  @Get()
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.TRAINER)
  @ApiOperation({
    summary: 'Lịch sử check-in (toàn hệ thống với admin/staff — đối tác chỉ xem cơ sở của mình)',
  })
  findAll(
    @Query() query: GetCheckinsQueryDto,
    @CurrentUser('role') role: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.checkinsService.findAll(query, role, userId);
  }

  @Get('currently-inside')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @ApiOperation({ summary: 'Danh sách hội viên đang có mặt trong phòng gym' })
  currentlyInside(
    @CurrentUser('role') role: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.checkinsService.currentlyInside(role, userId);
  }

  @Get('counter-code')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @ApiOperation({ summary: 'Mã 6 số tại quầy (đổi mỗi phút) để hội viên tự check-in' })
  counterCode(@CurrentUser('id') actorId: string) {
    return this.checkinsService.getCounterCode(actorId);
  }

  @Get('facility-members')
  @Roles(Role.PARTNER)
  @ApiOperation({
    summary:
      'Tìm hội viên ĐÃ TỪNG check-in vào cơ sở của đối tác (dùng cho check-in tay — không lộ danh bạ toàn hệ thống)',
  })
  facilityMembers(
    @Query('search') search: string,
    @Query('page') page: string,
    @Query('limit') limit: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.checkinsService.facilityMembers(search, userId, page, limit);
  }

  @Post('staff')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.PARTNER)
  @ApiOperation({
    summary:
      'Lễ tân check-in giúp hội viên (theo memberId, không tin client)',
  })
  staffCheckIn(
    @Body() dto: StaffCheckInDto,
    @CurrentUser('role') role: string,
    @CurrentUser('id') actorId?: string,
  ) {
    return this.checkinsService.staffCheckIn(dto, role, actorId);
  }

  @Post('face-scan')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.PARTNER)
  @ApiOperation({
    summary:
      'Lễ tân quét khuôn mặt 1:N tại quầy — server tự nhận diện hội viên (vector) rồi check-in',
  })
  faceScan(
    @Body() dto: FaceScanDto,
    @CurrentUser('role') role: string,
    @CurrentUser('id') actorId?: string,
  ) {
    return this.checkinsService.faceScanForStaff(dto, role, actorId);
  }

  @Post('face')
  @Roles(Role.MEMBER, Role.TRAINER)
  @ApiOperation({
    summary:
      'Hội viên tự quét khuôn mặt để check-in (1:1 — so vector với mẫu đã đăng ký, không gửi ảnh)',
  })
  faceCheckIn(@CurrentUser('id') userId: string, @Body() dto: FaceCheckInDto) {
    return this.checkinsService.faceCheckIn(userId, dto);
  }

  @Post(':id/checkout')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.PARTNER)
  @ApiOperation({ summary: 'Admin/Staff chủ động check-out cho một phiên tập đang mở' })
  checkoutById(@Param('id') id: string, @CurrentUser('id') actorId: string) {
    return this.checkinsService.checkoutById(id, actorId);
  }

  // ---------------------------------------------------------------------------
  // Member — chỉ dữ liệu của chính mình
  // ---------------------------------------------------------------------------

  @Get('me/current')
  @Roles(Role.MEMBER, Role.TRAINER)
  @ApiOperation({ summary: 'Trạng thái check-in hiện tại của hội viên đang đăng nhập' })
  getMyCurrent(@CurrentUser('id') userId: string) {
    return this.checkinsService.getCurrent(userId);
  }

  @Get('me/history')
  @Roles(Role.MEMBER, Role.TRAINER)
  @ApiOperation({ summary: 'Lịch sử check-in cá nhân + thống kê (tháng/tuần/trung bình)' })
  getMyHistory(@CurrentUser('id') userId: string, @Query() query: MyHistoryQueryDto) {
    return this.checkinsService.getMyHistory(userId, query);
  }

  @Post()
  @Roles(Role.MEMBER, Role.TRAINER)
  @ApiOperation({
    summary: 'Hội viên tự check-in bằng mã 6 số đang hiện tại quầy (lấy hội viên từ JWT)',
  })
  checkIn(@CurrentUser('id') userId: string, @Body() dto: CheckInDto) {
    return this.checkinsService.checkIn(userId, dto.counterCode);
  }

  @Post('checkout')
  @Roles(Role.MEMBER, Role.TRAINER)
  @ApiOperation({ summary: 'Hội viên tự check-out phiên tập đang mở của mình' })
  checkOut(@CurrentUser('id') userId: string) {
    return this.checkinsService.checkOut(userId);
  }

  @Post('face-checkout')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.PARTNER)
  @ApiOperation({
    summary:
      'Lễ tân quét khuôn mặt để check-out (1:N — server tự nhận diện rồi check-out nếu đang mở)',
  })
  faceCheckOut(
    @Body() dto: FaceScanDto,
    @CurrentUser('role') role: string,
    @CurrentUser('id') actorId?: string,
  ) {
    return this.checkinsService.faceCheckOut(dto, role, actorId);
  }
}
