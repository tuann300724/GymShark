import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ShiftTemplateDto {
  @ApiProperty({ example: 'Ca sáng' })
  @IsString()
  @MinLength(1, { message: 'Tên ca không được để trống' })
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: '06:00', description: 'Giờ bắt đầu HH:mm' })
  @Matches(HHMM, { message: 'Giờ bắt đầu phải dạng HH:mm' })
  startTime!: string;

  @ApiProperty({ example: '14:00', description: 'Giờ kết thúc HH:mm (nhỏ hơn giờ bắt đầu = ca qua đêm)' })
  @Matches(HHMM, { message: 'Giờ kết thúc phải dạng HH:mm' })
  endTime!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateShiftTemplateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(HHMM, { message: 'Giờ bắt đầu phải dạng HH:mm' })
  startTime?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(HHMM, { message: 'Giờ kết thúc phải dạng HH:mm' })
  endTime?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** 1 khung giờ cụ thể — trình duyệt tính sẵn theo giờ địa phương rồi gửi ISO */
export class ShiftSlotDto {
  @ApiProperty({ example: '2026-12-01T06:00:00+07:00' })
  @IsDateString({}, { message: 'Thời gian bắt đầu không hợp lệ' })
  startAt!: string;

  @ApiProperty({ example: '2026-12-01T14:00:00+07:00' })
  @IsDateString({}, { message: 'Thời gian kết thúc không hợp lệ' })
  endAt!: string;
}

/** Phân ca hàng loạt: N nhân viên × M khung giờ */
export class BulkCreateShiftsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Chọn ít nhất 1 nhân viên' })
  @ArrayMaxSize(50)
  @IsString({ each: true })
  staffIds!: string[];

  @ApiProperty({ type: [ShiftSlotDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Chọn ít nhất 1 ngày làm' })
  @ArrayMaxSize(62)
  @ValidateNested({ each: true })
  @Type(() => ShiftSlotDto)
  slots!: ShiftSlotDto[];

  @ApiProperty({ example: 'Ca sáng' })
  @IsString()
  @MinLength(1, { message: 'Tên ca không được để trống' })
  @MaxLength(100)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  templateId?: string;

  @ApiPropertyOptional({ description: 'Cơ sở làm ca. Bỏ trống = cơ sở của nhân viên / đang chọn' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  branchId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class UpdateShiftDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endAt?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  branchId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

/** Chủ đối tác chỉnh giờ vào/ra thực tế (nhân viên quên bấm) */
export class AdjustShiftDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsDateString()
  clockInAt?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsDateString()
  clockOutAt?: string | null;

  @ApiProperty({ description: 'Lý do chỉnh công (bắt buộc)' })
  @IsString()
  @MinLength(3, { message: 'Vui lòng ghi lý do chỉnh giờ' })
  @MaxLength(500)
  reason!: string;
}

export class QueryShiftsDto {
  @ApiProperty({ example: '2026-11-30T00:00:00+07:00' })
  @IsDateString({}, { message: 'Ngày bắt đầu không hợp lệ' })
  from!: string;

  @ApiProperty({ example: '2026-12-07T00:00:00+07:00' })
  @IsDateString({}, { message: 'Ngày kết thúc không hợp lệ' })
  to!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  staffId?: string;
}
