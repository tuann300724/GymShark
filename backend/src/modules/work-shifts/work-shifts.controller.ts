import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import {
  AdjustShiftDto,
  BulkCreateShiftsDto,
  QueryShiftsDto,
  ShiftTemplateDto,
  UpdateShiftDto,
  UpdateShiftTemplateDto,
} from './dto/work-shift.dto';
import { WorkShiftsService } from './work-shifts.service';

/**
 * Ca làm nhân viên đối tác. Chủ đối tác: mẫu ca, phân ca, chỉnh công, bảng công.
 * Nhân viên đối tác: xem lịch ca của mình, vào ca / ra ca.
 */
@ApiTags('Work shifts (đối tác)')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.PARTNER)
@Controller('work-shifts')
export class WorkShiftsController {
  constructor(private readonly service: WorkShiftsService) {}

  @Get('templates')
  @ApiOperation({ summary: 'Danh sách mẫu ca' })
  templates(@CurrentUser('id') userId: string) {
    return this.service.listTemplates(userId);
  }

  @Post('templates')
  @ApiOperation({ summary: 'Chủ đối tác: tạo mẫu ca' })
  createTemplate(@CurrentUser('id') userId: string, @Body() dto: ShiftTemplateDto) {
    return this.service.createTemplate(userId, dto);
  }

  @Patch('templates/:id')
  @ApiOperation({ summary: 'Chủ đối tác: sửa mẫu ca' })
  updateTemplate(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateShiftTemplateDto,
  ) {
    return this.service.updateTemplate(userId, id, dto);
  }

  @Delete('templates/:id')
  @ApiOperation({ summary: 'Chủ đối tác: xoá mẫu ca (ca đã phân giữ nguyên)' })
  deleteTemplate(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.service.deleteTemplate(userId, id);
  }

  @Get('staff-options')
  @ApiOperation({ summary: 'Chủ đối tác: nhân viên có thể phân ca (theo cơ sở đang chọn)' })
  staffOptions(@CurrentUser('id') userId: string) {
    return this.service.staffOptions(userId);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Bảng công theo nhân viên trong khoảng thời gian' })
  summary(@CurrentUser('id') userId: string, @Query() query: QueryShiftsDto) {
    return this.service.summary(userId, query);
  }

  @Get('me/current')
  @ApiOperation({ summary: 'Nhân viên: ca đang làm và ca sắp tới' })
  myCurrent(@CurrentUser('id') userId: string) {
    return this.service.myCurrent(userId);
  }

  @Get()
  @ApiOperation({ summary: 'Lịch ca (chủ: toàn doanh nghiệp/cơ sở đang chọn; nhân viên: của mình)' })
  list(@CurrentUser('id') userId: string, @Query() query: QueryShiftsDto) {
    return this.service.list(userId, query);
  }

  @Post('bulk')
  @ApiOperation({ summary: 'Chủ đối tác: phân ca hàng loạt (nhiều nhân viên × nhiều ngày)' })
  bulk(@CurrentUser('id') userId: string, @Body() dto: BulkCreateShiftsDto) {
    return this.service.bulkCreate(userId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Chủ đối tác: sửa ca chưa bắt đầu' })
  update(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() dto: UpdateShiftDto) {
    return this.service.update(userId, id, dto);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Chủ đối tác: huỷ ca chưa bắt đầu' })
  cancel(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.service.cancel(userId, id);
  }

  @Post(':id/adjust')
  @ApiOperation({ summary: 'Chủ đối tác: chỉnh giờ vào/ra thực tế (bắt buộc lý do)' })
  adjust(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() dto: AdjustShiftDto) {
    return this.service.adjust(userId, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Chủ đối tác: xoá ca chưa có giờ vào/ra' })
  remove(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.service.remove(userId, id);
  }

  @Post(':id/clock-in')
  @ApiOperation({ summary: 'Nhân viên: vào ca (sớm tối đa 30 phút)' })
  clockIn(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.service.clockIn(userId, id);
  }

  @Post(':id/clock-out')
  @ApiOperation({ summary: 'Nhân viên: ra ca' })
  clockOut(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.service.clockOut(userId, id);
  }
}
