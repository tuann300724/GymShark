import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const SOCIAL_REACTION_TYPES = ['LIKE', 'LOVE', 'HAHA', 'WOW', 'SAD', 'ANGRY'] as const;
export type SocialReactionType = (typeof SOCIAL_REACTION_TYPES)[number];

export const SOCIAL_MAX_IMAGES = 4;
/** Ảnh đã nén ở client (~1280px JPEG) — chặn data URL quá lớn (≈ 900KB ảnh gốc). */
export const SOCIAL_MAX_IMAGE_CHARS = 1_200_000;

export class SocialImageDto {
  @ApiProperty({ description: 'Data URL ảnh (image/jpeg|png|webp) đã nén ở client' })
  @IsString()
  @Matches(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, {
    message: 'Ảnh phải là data URL JPEG/PNG/WebP hợp lệ',
  })
  @MaxLength(SOCIAL_MAX_IMAGE_CHARS, { message: 'Ảnh quá lớn, vui lòng chọn ảnh nhỏ hơn' })
  dataUrl!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  width?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  height?: number;
}

export class CreateSocialPostDto {
  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000, { message: 'Bài viết tối đa 5000 ký tự' })
  content?: string;

  @ApiPropertyOptional({ type: [SocialImageDto], maxItems: SOCIAL_MAX_IMAGES })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(SOCIAL_MAX_IMAGES, { message: `Tối đa ${SOCIAL_MAX_IMAGES} ảnh mỗi bài` })
  @ValidateNested({ each: true })
  @Type(() => SocialImageDto)
  images?: SocialImageDto[];
}

export class UpdateSocialPostDto {
  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000, { message: 'Bài viết tối đa 5000 ký tự' })
  content?: string;
}

export class QuerySocialPostsDto {
  @ApiPropertyOptional({ description: 'id bài cuối của trang trước' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  cursor?: string;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  limit?: number;

  @ApiPropertyOptional({ description: 'Lọc bài của một người' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  authorId?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'HIDDEN', 'REPORTED', 'ALL'], description: 'Chỉ quản trị' })
  @IsOptional()
  @IsIn(['ACTIVE', 'HIDDEN', 'REPORTED', 'ALL'])
  filter?: 'ACTIVE' | 'HIDDEN' | 'REPORTED' | 'ALL';
}

export class ReactDto {
  @ApiProperty({ enum: SOCIAL_REACTION_TYPES })
  @IsIn(SOCIAL_REACTION_TYPES as unknown as string[], { message: 'Cảm xúc không hợp lệ' })
  type!: SocialReactionType;
}

export class CreateCommentDto {
  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MinLength(1, { message: 'Bình luận không được để trống' })
  @MaxLength(2000, { message: 'Bình luận tối đa 2000 ký tự' })
  content!: string;

  @ApiPropertyOptional({ description: 'Trả lời bình luận nào' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  parentId?: string;
}

export class ReportPostDto {
  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @MinLength(3, { message: 'Vui lòng nêu lý do báo cáo' })
  @MaxLength(1000)
  reason!: string;
}

export class ModeratePostDto {
  @ApiProperty({ enum: ['HIDE', 'RESTORE', 'DISMISS_REPORTS'] })
  @IsIn(['HIDE', 'RESTORE', 'DISMISS_REPORTS'])
  action!: 'HIDE' | 'RESTORE' | 'DISMISS_REPORTS';

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
