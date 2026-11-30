'use client';

import { Suspense } from 'react';
import { SocialFeed } from '@/components/social/feed';
import { Spinner } from '@/components/ui/spinner';

/** Bảng tin — UI dùng chung ở components/social, trang chỉ gắn vào khu hiện tại */
export default function TrainerFeedPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <SocialFeed />
    </Suspense>
  );
}
