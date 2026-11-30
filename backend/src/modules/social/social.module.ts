import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { SocialController, SocialMediaController } from './social.controller';
import { SocialService } from './social.service';

/**
 * Bảng tin — mạng xã hội nội bộ. Realtime dùng sẵn cơ chế `data:changed` của
 * RealtimeMutationInterceptor (mọi thao tác ghi → client đang mở bảng tin tự tải lại).
 */
@Module({
  imports: [NotificationsModule],
  controllers: [SocialController, SocialMediaController],
  providers: [SocialService],
})
export class SocialModule {}
