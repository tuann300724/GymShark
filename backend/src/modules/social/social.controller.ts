import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import {
  CreateCommentDto,
  CreateSocialPostDto,
  ModeratePostDto,
  QuerySocialPostsDto,
  ReactDto,
  ReportPostDto,
  UpdateSocialPostDto,
} from './dto/social.dto';
import { SocialActor, SocialService } from './social.service';

@ApiTags('Social feed')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.MEMBER, Role.TRAINER, Role.ADMIN, Role.MANAGER, Role.STAFF)
@Controller('social')
export class SocialController {
  constructor(private readonly service: SocialService) {}

  @Get('posts')
  @ApiOperation({ summary: 'Bảng tin (phân trang theo con trỏ). Quản trị lọc được bài ẩn / bị báo cáo' })
  list(@CurrentUser() actor: SocialActor, @Query() query: QuerySocialPostsDto) {
    return this.service.listPosts(actor, query);
  }

  @Get('posts/:id')
  @ApiOperation({ summary: 'Chi tiết 1 bài viết' })
  detail(@CurrentUser() actor: SocialActor, @Param('id') id: string) {
    return this.service.getPost(actor, id);
  }

  @Post('posts')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Đăng bài (nội dung và/hoặc tối đa 4 ảnh)' })
  create(@CurrentUser() actor: SocialActor, @Body() dto: CreateSocialPostDto) {
    return this.service.createPost(actor, dto);
  }

  @Patch('posts/:id')
  @ApiOperation({ summary: 'Tác giả sửa nội dung bài' })
  update(
    @CurrentUser() actor: SocialActor,
    @Param('id') id: string,
    @Body() dto: UpdateSocialPostDto,
  ) {
    return this.service.updatePost(actor, id, dto);
  }

  @Delete('posts/:id')
  @ApiOperation({ summary: 'Xoá bài (tác giả hoặc quản trị)' })
  remove(@CurrentUser() actor: SocialActor, @Param('id') id: string) {
    return this.service.deletePost(actor, id);
  }

  @Put('posts/:id/reaction')
  @ApiOperation({ summary: 'Thả / đổi cảm xúc' })
  react(@CurrentUser() actor: SocialActor, @Param('id') id: string, @Body() dto: ReactDto) {
    return this.service.react(actor, id, dto);
  }

  @Delete('posts/:id/reaction')
  @ApiOperation({ summary: 'Bỏ cảm xúc' })
  unreact(@CurrentUser() actor: SocialActor, @Param('id') id: string) {
    return this.service.unreact(actor, id);
  }

  @Get('posts/:id/reactions')
  @ApiOperation({ summary: 'Danh sách người đã thả cảm xúc' })
  reactions(@CurrentUser() actor: SocialActor, @Param('id') id: string) {
    return this.service.listReactions(actor, id);
  }

  @Get('posts/:id/comments')
  @ApiOperation({ summary: 'Bình luận của bài (kèm trả lời 1 cấp)' })
  comments(@CurrentUser() actor: SocialActor, @Param('id') id: string) {
    return this.service.listComments(actor, id);
  }

  @Post('posts/:id/comments')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Bình luận / trả lời bình luận' })
  addComment(
    @CurrentUser() actor: SocialActor,
    @Param('id') id: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.service.addComment(actor, id, dto);
  }

  @Delete('comments/:id')
  @ApiOperation({ summary: 'Xoá bình luận (người viết, chủ bài hoặc quản trị)' })
  deleteComment(@CurrentUser() actor: SocialActor, @Param('id') id: string) {
    return this.service.deleteComment(actor, id);
  }

  @Post('posts/:id/report')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Báo cáo bài viết vi phạm' })
  report(@CurrentUser() actor: SocialActor, @Param('id') id: string, @Body() dto: ReportPostDto) {
    return this.service.report(actor, id, dto);
  }

  @Get('posts/:id/reports')
  @ApiOperation({ summary: 'Quản trị: danh sách báo cáo của bài' })
  reports(@CurrentUser() actor: SocialActor, @Param('id') id: string) {
    return this.service.listReports(actor, id);
  }

  @Patch('posts/:id/moderate')
  @ApiOperation({ summary: 'Quản trị: ẩn / hiển thị lại bài, bỏ qua báo cáo' })
  moderate(
    @CurrentUser() actor: SocialActor,
    @Param('id') id: string,
    @Body() dto: ModeratePostDto,
  ) {
    return this.service.moderate(actor, id, dto);
  }
}

/**
 * Ảnh bài viết — tách khỏi API danh sách để bảng tin nhẹ. Không gắn JWT vì thẻ <img>
 * không gửi được header; id là UUID ngẫu nhiên. Bỏ qua rate-limit chung vì 1 trang
 * bảng tin có thể tải hàng chục ảnh.
 */
@ApiTags('Social feed')
@SkipThrottle()
@Controller('social/media')
export class SocialMediaController {
  constructor(private readonly service: SocialService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Ảnh đính kèm bài viết' })
  async media(@Param('id') id: string, @Res() res: Response) {
    const { mimeType, buffer } = await this.service.getMedia(id);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.send(buffer);
  }
}
