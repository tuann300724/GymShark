import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

export class SendSupportMessageDto {
  @ApiPropertyOptional({ example: 'Cho em hỏi gói Plus tập được ở phòng nào ạ?' })
  @IsOptional()
  @IsString()
  @MaxLength(2000, { message: 'Tin nhắn tối đa 2000 ký tự' })
  content?: string;

  @ApiPropertyOptional({ description: 'Ảnh đính kèm dạng data URL (jpeg/png/webp) đã nén' })
  @IsOptional()
  @IsString()
  @Matches(IMAGE_DATA_URL, { message: 'Ảnh không đúng định dạng' })
  @MaxLength(1_400_000, { message: 'Ảnh quá lớn (tối đa ~1MB)' })
  imageData?: string;
}

export class SupportConversationQueryDto {
  @ApiPropertyOptional({ description: 'Tìm theo tên / mã / SĐT hội viên' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ['ALL', 'OPEN', 'RESOLVED', 'UNREAD'] })
  @IsOptional()
  @IsIn(['ALL', 'OPEN', 'RESOLVED', 'UNREAD'])
  status?: 'ALL' | 'OPEN' | 'RESOLVED' | 'UNREAD';

  @ApiPropertyOptional({ enum: ['ALL', 'MEMBER', 'PARTNER'], description: 'Lọc hội thoại hội viên / đối tác' })
  @IsOptional()
  @IsIn(['ALL', 'MEMBER', 'PARTNER'])
  kind?: 'ALL' | 'MEMBER' | 'PARTNER';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class UpdateSupportStatusDto {
  @IsIn(['OPEN', 'RESOLVED'], { message: 'Trạng thái không hợp lệ' })
  status: 'OPEN' | 'RESOLVED';
}
