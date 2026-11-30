'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Loader2, Newspaper } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs } from '@/components/ui/tabs';
import { socialApi, type SocialFeedFilter } from '@/services/social.service';
import { PostCard } from './post-card';
import { PostComposer } from './post-composer';
import { useStoredUser } from './social-meta';

const MODERATOR_ROLES = ['ADMIN', 'MANAGER'];
const FILTER_TABS: Array<{ value: SocialFeedFilter; label: string }> = [
  { value: 'ACTIVE', label: 'Bảng tin' },
  { value: 'REPORTED', label: 'Bị báo cáo' },
  { value: 'HIDDEN', label: 'Đã ẩn' },
];

/**
 * Bảng tin dùng chung cho khu hội viên, PT và quản trị. Bài mới / cảm xúc / bình luận
 * của người khác tự hiện nhờ sự kiện realtime `data:changed` (ChatSocketProvider).
 */
export function SocialFeed() {
  const user = useStoredUser();
  const isModerator = Boolean(user && MODERATOR_ROLES.includes(user.role));
  const [filter, setFilter] = useState<SocialFeedFilter>('ACTIVE');
  const focusId = useSearchParams().get('post');
  const sentinel = useRef<HTMLDivElement>(null);

  const feed = useInfiniteQuery({
    queryKey: ['social-feed', filter],
    queryFn: ({ pageParam }) => socialApi.listPosts({ cursor: pageParam, filter }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  // Bài được nhắc tới từ thông báo (?post=id) — ghim lên đầu
  const focused = useQuery({
    queryKey: ['social-post', focusId],
    queryFn: () => socialApi.getPost(focusId!),
    enabled: Boolean(focusId),
    retry: false,
  });

  // Cuộn tới cuối → tải trang tiếp
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feed;
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) fetchNextPage();
      },
      { rootMargin: '400px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const posts = (feed.data?.pages.flatMap((p) => p.items) ?? []).filter(
    (p) => p.id !== focused.data?.id,
  );

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-bold uppercase tracking-tight text-chalk">
          <Newspaper className="size-6 text-neon" /> Bảng tin
        </h1>
        <p className="mt-1 text-xs text-muted">
          Chia sẻ buổi tập, thành tích và mẹo hay với hội viên, huấn luyện viên Gym Master.
        </p>
      </div>

      {isModerator && (
        <Tabs
          tabs={FILTER_TABS}
          value={filter}
          onChange={(value) => setFilter(value as SocialFeedFilter)}
        />
      )}

      {filter === 'ACTIVE' && <PostComposer />}

      {focusId && focused.data && (
        <section aria-label="Bài viết được nhắc tới" className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-neon">
            Bài viết được nhắc tới
          </p>
          <PostCard post={focused.data} highlighted />
        </section>
      )}
      {focusId && focused.isError && (
        <p className="rounded-xl border border-dashed border-line p-3 text-xs text-muted">
          Bài viết được nhắc tới không còn tồn tại hoặc đã bị gỡ.
        </p>
      )}

      {feed.isLoading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-56 w-full rounded-2xl" />
          ))}
        </div>
      ) : feed.isError ? (
        <ErrorState
          title="Không tải được bảng tin"
          description="Vui lòng thử lại sau."
          onRetry={() => feed.refetch()}
        />
      ) : posts.length === 0 ? (
        <EmptyState
          icon={Newspaper}
          title={
            filter === 'REPORTED'
              ? 'Không có bài nào bị báo cáo'
              : filter === 'HIDDEN'
                ? 'Không có bài nào bị ẩn'
                : 'Chưa có bài viết nào'
          }
          description={
            filter === 'ACTIVE' ? 'Hãy là người đầu tiên chia sẻ buổi tập của bạn!' : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </div>
      )}

      <div ref={sentinel} aria-hidden />
      {isFetchingNextPage && (
        <p className="flex items-center justify-center gap-2 py-2 text-xs text-muted">
          <Loader2 className="size-4 animate-spin" /> Đang tải thêm…
        </p>
      )}
      {!hasNextPage && posts.length > 0 && (
        <p className="py-2 text-center text-[11px] text-muted">Bạn đã xem hết bảng tin.</p>
      )}
    </div>
  );
}
