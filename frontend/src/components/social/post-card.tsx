'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Image from 'next/image';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  EyeOff,
  Eye,
  Flag,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  ShieldAlert,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Dialog } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { cn, formatDateTime } from '@/lib/utils';
import {
  SOCIAL_REACTIONS,
  socialApi,
  socialMediaUrl,
  type SocialFeedPage,
  type SocialPost,
  type SocialReactionType,
} from '@/services/social.service';
import { CommentThread } from './comment-thread';
import { REACTION_META, apiErrorMessage, roleLabel, SocialAvatar, timeAgo } from './social-meta';
import { REACTION_TEXT, ReactionIcon } from './reaction-icon';

const LONG_TEXT = 400;

/** Cập nhật 1 bài trong mọi trang bảng tin đang cache (phản hồi tức thì khi thả cảm xúc...) */
function patchPost(queryClient: QueryClient, postId: string, patch: Partial<SocialPost>) {
  queryClient.setQueriesData<InfiniteData<SocialFeedPage>>({ queryKey: ['social-feed'] }, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((p) => (p.id === postId ? { ...p, ...patch } : p)),
          })),
        }
      : data,
  );
  queryClient.setQueryData<SocialPost>(['social-post', postId], (p) =>
    p ? { ...p, ...patch } : p,
  );
}

export function PostCard({ post, highlighted }: { post: SocialPost; highlighted?: boolean }) {
  const queryClient = useQueryClient();
  const { success, error } = useToast();
  const { confirm } = useConfirm();
  const [showComments, setShowComments] = useState(Boolean(highlighted));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.content ?? '');
  const [expanded, setExpanded] = useState(false);
  const [dialog, setDialog] = useState<null | 'report' | 'hide' | 'reports' | 'reactions'>(null);
  const [viewer, setViewer] = useState<number | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['social-feed'] });
  const isHidden = post.status === 'HIDDEN';
  const canInteract = !isHidden;

  const react = useMutation({
    mutationFn: (type: SocialReactionType | null) =>
      type ? socialApi.react(post.id, type) : socialApi.unreact(post.id),
    onMutate: (type) => {
      // Phản hồi tức thì, server trả trạng thái chuẩn ngay sau đó
      const had = post.myReaction ? 1 : 0;
      patchPost(queryClient, post.id, {
        myReaction: type,
        reactionCount: post.reactionCount - had + (type ? 1 : 0),
      });
    },
    onSuccess: (state) => patchPost(queryClient, post.id, state),
    onError: (err) => {
      patchPost(queryClient, post.id, {
        myReaction: post.myReaction,
        reactionCount: post.reactionCount,
      });
      error(apiErrorMessage(err, 'Không thả được cảm xúc'));
    },
  });

  const save = useMutation({
    mutationFn: () => socialApi.updatePost(post.id, draft),
    onSuccess: (updated) => {
      patchPost(queryClient, post.id, updated);
      setEditing(false);
      success('Đã cập nhật bài viết');
    },
    onError: (err) => error(apiErrorMessage(err, 'Không lưu được bài viết')),
  });

  const remove = useMutation({
    mutationFn: () => socialApi.deletePost(post.id),
    onSuccess: () => {
      success('Đã xoá bài viết');
      queryClient.removeQueries({ queryKey: ['social-post', post.id] });
      refresh();
    },
    onError: (err) => error(apiErrorMessage(err, 'Không xoá được bài viết')),
  });

  const moderate = useMutation({
    mutationFn: (payload: { action: 'HIDE' | 'RESTORE' | 'DISMISS_REPORTS'; reason?: string }) =>
      socialApi.moderate(post.id, payload.action, payload.reason),
    onSuccess: (updated, payload) => {
      patchPost(queryClient, post.id, updated);
      setDialog(null);
      success(
        payload.action === 'HIDE'
          ? 'Đã ẩn bài viết'
          : payload.action === 'RESTORE'
            ? 'Đã hiển thị lại bài viết'
            : 'Đã bỏ qua các báo cáo',
      );
      refresh();
    },
    onError: (err) => error(apiErrorMessage(err, 'Không thực hiện được thao tác')),
  });

  const askDelete = async () => {
    const ok = await confirm({
      title: 'Xoá bài viết?',
      description: 'Bài viết cùng toàn bộ ảnh, cảm xúc và bình luận sẽ bị xoá vĩnh viễn.',
    });
    if (ok) remove.mutate();
  };

  const text = post.content ?? '';
  const longText = text.length > LONG_TEXT && !expanded;
  const topReactions = post.reactions.slice(0, 3);

  return (
    <article
      id={`post-${post.id}`}
      className={cn(
        'rounded-2xl border bg-surface',
        highlighted ? 'border-neon/60' : 'border-line',
        isHidden && 'opacity-80',
      )}
    >
      {/* Header */}
      <header className="flex items-start gap-3 p-4 pb-2">
        <SocialAvatar author={post.author} size={42} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold text-chalk">
            {post.author.fullName}
            {post.author.role !== 'MEMBER' && (
              <Badge variant="outline" className="px-1.5 py-0 text-[10px] text-neon">
                {roleLabel(post.author.role)}
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-muted">
            <time dateTime={post.createdAt} title={formatDateTime(post.createdAt)}>
              {timeAgo(post.createdAt)}
            </time>
            {post.editedAt && ' · đã chỉnh sửa'}
          </p>
        </div>
        {post.canModerate && post.openReports > 0 && (
          <button
            type="button"
            onClick={() => setDialog('reports')}
            className="shrink-0"
            aria-label={`Xem ${post.openReports} báo cáo`}
          >
            <Badge variant="destructive" className="gap-1">
              <ShieldAlert className="size-3" /> {post.openReports} báo cáo
            </Badge>
          </button>
        )}
        <PostMenu
          post={post}
          onEdit={() => {
            setDraft(post.content ?? '');
            setEditing(true);
          }}
          onDelete={askDelete}
          onReport={() => setDialog('report')}
          onHide={() => setDialog('hide')}
          onRestore={() => moderate.mutate({ action: 'RESTORE' })}
          onShowReports={() => setDialog('reports')}
        />
      </header>

      {isHidden && (
        <div className="mx-4 mb-2 flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-chalk">
          <EyeOff className="mt-0.5 size-3.5 shrink-0 text-danger" />
          <span>
            Bài viết đang bị ẩn khỏi Bảng tin
            {post.hiddenReason ? ` — lý do: ${post.hiddenReason}` : ''}.
          </span>
        </div>
      )}

      {/* Nội dung */}
      {editing ? (
        <form
          className="space-y-2 px-4 pb-3"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <Textarea
            aria-label="Sửa nội dung bài viết"
            value={draft}
            rows={4}
            maxLength={5000}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Hủy
            </Button>
            <Button type="submit" size="sm" isLoading={save.isPending}>
              Lưu
            </Button>
          </div>
        </form>
      ) : (
        text && (
          <div className="px-4 pb-3">
            <p className="whitespace-pre-line break-words text-sm leading-relaxed text-chalk">
              {longText ? `${text.slice(0, LONG_TEXT).trimEnd()}…` : text}
            </p>
            {longText && (
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="mt-1 text-xs font-semibold text-muted hover:text-chalk"
              >
                Xem thêm
              </button>
            )}
          </div>
        )
      )}

      {post.media.length > 0 && <MediaGrid post={post} onOpen={setViewer} />}

      {/* Số liệu */}
      {(post.reactionCount > 0 || post.commentCount > 0) && (
        <div className="flex items-center justify-between gap-3 px-4 pt-3 text-[13px] text-muted">
          {post.reactionCount > 0 ? (
            <button
              type="button"
              onClick={() => setDialog('reactions')}
              className="group flex items-center gap-2 hover:text-chalk"
            >
              <span className="flex -space-x-1.5" aria-hidden>
                {topReactions.map((r, i) => (
                  <ReactionIcon
                    key={r.type}
                    type={r.type}
                    size={20}
                    className="rounded-full ring-2 ring-surface"
                    style={{ zIndex: topReactions.length - i }}
                  />
                ))}
              </span>
              <span className="tabular-nums group-hover:underline">{post.reactionCount}</span>
            </button>
          ) : (
            <span />
          )}
          {post.commentCount > 0 && (
            <button
              type="button"
              onClick={() => setShowComments((v) => !v)}
              className="hover:text-chalk hover:underline"
            >
              {post.commentCount} bình luận
            </button>
          )}
        </div>
      )}

      {/* Thao tác */}
      <div className="mx-4 mt-2.5 grid grid-cols-2 gap-1 border-t border-line py-1.5">
        <ReactionButton
          current={post.myReaction}
          disabled={!canInteract || react.isPending}
          onPick={(type) => react.mutate(type)}
        />
        <button
          type="button"
          onClick={() => setShowComments((v) => !v)}
          className={cn(
            'flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors hover:bg-ink',
            showComments ? 'text-chalk' : 'text-muted hover:text-chalk',
          )}
          aria-expanded={showComments}
        >
          <MessageCircle className="size-[18px]" /> Bình luận
        </button>
      </div>

      {showComments && (
        <div className="px-4 pb-4">
          <CommentThread postId={post.id} canComment={canInteract} />
        </div>
      )}

      {/* Xem ảnh */}
      <Dialog
        open={viewer !== null}
        onClose={() => setViewer(null)}
        title={`Ảnh ${(viewer ?? 0) + 1}/${post.media.length}`}
        className="max-w-4xl"
      >
        {viewer !== null && post.media[viewer] && (
          <div className="relative">
            <div className="relative h-[70vh] w-full">
              <Image
                src={socialMediaUrl(post.media[viewer].url)}
                alt={`Ảnh ${viewer + 1} trong bài viết của ${post.author.fullName}`}
                fill
                unoptimized
                className="object-contain"
              />
            </div>
            {post.media.length > 1 && (
              <div className="mt-3 flex justify-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setViewer((v) => ((v ?? 0) - 1 + post.media.length) % post.media.length)
                  }
                  aria-label="Ảnh trước"
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setViewer((v) => ((v ?? 0) + 1) % post.media.length)}
                  aria-label="Ảnh sau"
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            )}
          </div>
        )}
      </Dialog>

      <ReasonDialog
        open={dialog === 'report'}
        title="Báo cáo bài viết"
        description="Cho quản trị viên biết vì sao bài viết này không phù hợp."
        label="Lý do báo cáo"
        placeholder="VD: Nội dung quảng cáo, ngôn từ xúc phạm…"
        submitLabel="Gửi báo cáo"
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          try {
            const res = await socialApi.report(post.id, reason);
            success(res.message);
            setDialog(null);
          } catch (err) {
            error(apiErrorMessage(err, 'Không gửi được báo cáo'));
          }
        }}
      />
      <ReasonDialog
        open={dialog === 'hide'}
        title="Ẩn bài viết"
        description="Bài viết sẽ không còn hiện trên Bảng tin. Tác giả nhận thông báo kèm lý do."
        label="Lý do ẩn"
        placeholder="VD: Vi phạm quy tắc cộng đồng — quảng cáo"
        submitLabel="Ẩn bài viết"
        danger
        onClose={() => setDialog(null)}
        onSubmit={(reason) =>
          moderate.mutateAsync({ action: 'HIDE', reason }).then(() => undefined)
        }
      />
      {dialog === 'reports' && (
        <ReportsDialog
          postId={post.id}
          onClose={() => setDialog(null)}
          onDismiss={() => moderate.mutate({ action: 'DISMISS_REPORTS' })}
          onHide={() => setDialog('hide')}
          busy={moderate.isPending}
          isHidden={isHidden}
        />
      )}
      {dialog === 'reactions' && (
        <ReactionsDialog postId={post.id} onClose={() => setDialog(null)} />
      )}
    </article>
  );
}

function MediaGrid({ post, onOpen }: { post: SocialPost; onOpen: (index: number) => void }) {
  const media = post.media;
  const single = media.length === 1 ? media[0] : null;
  const ratio =
    single?.width && single?.height
      ? Math.min(Math.max(single.width / single.height, 0.75), 1.9)
      : 4 / 3;

  return (
    <div
      className={cn(
        'grid gap-0.5 overflow-hidden bg-ink',
        media.length === 1 ? 'grid-cols-1' : 'grid-cols-2',
        media.length === 3 && 'grid-rows-2',
      )}
    >
      {media.map((m, index) => (
        <button
          key={m.id}
          type="button"
          onClick={() => onOpen(index)}
          className={cn(
            'relative block w-full overflow-hidden',
            media.length === 1 ? '' : 'aspect-square',
            media.length === 3 && index === 0 && 'row-span-2 aspect-auto',
          )}
          style={single ? { aspectRatio: ratio } : undefined}
          aria-label={`Xem ảnh ${index + 1}`}
        >
          <Image
            src={socialMediaUrl(m.url)}
            alt={`Ảnh ${index + 1} trong bài viết của ${post.author.fullName}`}
            fill
            unoptimized
            loading="lazy"
            className="object-cover transition-transform duration-300 hover:scale-[1.02]"
          />
        </button>
      ))}
    </div>
  );
}

/** Nút cảm xúc: bấm = Thích/bỏ cảm xúc; rê chuột hoặc nút mặt cười = chọn 6 cảm xúc */
function ReactionButton({
  current,
  disabled,
  onPick,
}: {
  current: SocialReactionType | null;
  disabled: boolean;
  onPick: (type: SocialReactionType | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const meta = current ? REACTION_META[current] : null;

  const schedule = (next: boolean, delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), delay);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div
      role="presentation"
      className="relative"
      onMouseEnter={() => !disabled && schedule(true, 400)}
      onMouseLeave={() => schedule(false, 250)}
    >
      {open && (
        <div
          role="toolbar"
          aria-label="Chọn cảm xúc"
          className="absolute bottom-full left-0 z-20 mb-2 flex w-max items-end gap-1 rounded-full border border-line bg-surface px-2 py-1.5 shadow-2xl"
        >
          {SOCIAL_REACTIONS.map((type, index) => (
            <button
              key={type}
              type="button"
              aria-label={REACTION_META[type].label}
              aria-pressed={current === type}
              onClick={() => {
                setOpen(false);
                onPick(current === type ? null : type);
              }}
              className={cn(
                'group/reaction relative flex size-11 shrink-0 items-center justify-center rounded-full transition-transform duration-200 ease-out hover:-translate-y-2 hover:scale-125 focus-visible:-translate-y-2 focus-visible:scale-125 motion-reduce:transform-none',
                current === type && 'bg-neon/10',
              )}
            >
              <ReactionIcon
                type={type}
                size={36}
                className="reaction-pop drop-shadow"
                style={{ animationDelay: `${index * 35}ms` }}
              />
              {/* Nhãn nổi khi rê chuột / focus */}
              <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[10px] font-semibold text-chalk opacity-0 transition-opacity group-hover/reaction:opacity-100 group-focus-visible/reaction:opacity-100">
                {REACTION_META[type].label}
              </span>
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setOpen(false);
          onPick(current ? null : 'LIKE');
        }}
        aria-pressed={Boolean(current)}
        className={cn(
          'flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors hover:bg-ink disabled:opacity-50',
          current ? REACTION_TEXT[current] : 'text-muted hover:text-chalk',
        )}
      >
        {current ? (
          <ReactionIcon type={current} size={20} className="reaction-pop" />
        ) : (
          <ThumbsUp className="size-[18px]" aria-hidden />
        )}
        {meta ? meta.label : 'Thích'}
      </button>
      {/* Mở bảng cảm xúc (bàn phím / cảm ứng) — đặt ở mép phải để nhãn chính vẫn căn giữa */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-label="Chọn cảm xúc khác"
        aria-expanded={open}
        className="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-chalk disabled:opacity-50"
      >
        <ChevronUp className={cn('size-4 transition-transform', !open && 'rotate-180')} />
      </button>
    </div>
  );
}

function PostMenu({
  post,
  onEdit,
  onDelete,
  onReport,
  onHide,
  onRestore,
  onShowReports,
}: {
  post: SocialPost;
  onEdit: () => void;
  onDelete: () => void;
  onReport: () => void;
  onHide: () => void;
  onRestore: () => void;
  onShowReports: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const items: Array<{
    label: string;
    icon: React.ElementType;
    onClick: () => void;
    danger?: boolean;
  }> = [];
  if (post.canEdit) items.push({ label: 'Sửa bài viết', icon: Pencil, onClick: onEdit });
  if (post.canReport) items.push({ label: 'Báo cáo bài viết', icon: Flag, onClick: onReport });
  if (post.canModerate) {
    items.push({ label: 'Xem báo cáo', icon: ShieldAlert, onClick: onShowReports });
    items.push(
      post.status === 'HIDDEN'
        ? { label: 'Hiển thị lại', icon: Eye, onClick: onRestore }
        : { label: 'Ẩn bài viết', icon: EyeOff, onClick: onHide, danger: true },
    );
  }
  if (post.canDelete)
    items.push({ label: 'Xoá bài viết', icon: Trash2, onClick: onDelete, danger: true });
  if (!items.length) return null;

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Tuỳ chọn bài viết"
        aria-expanded={open}
        className="rounded-full p-1.5 text-muted transition-colors hover:bg-ink hover:text-chalk"
      >
        <MoreHorizontal className="size-5" />
      </button>
      {open && (
        <ul className="absolute right-0 z-20 mt-1 w-48 animate-fade-in rounded-xl border border-line bg-surface py-1.5 text-sm shadow-xl">
          {items.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-ink',
                  item.danger ? 'text-danger' : 'text-chalk',
                )}
              >
                <item.icon className="size-4" /> {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReasonDialog({
  open,
  title,
  description,
  label,
  placeholder,
  submitLabel,
  danger,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  description: string;
  label: string;
  placeholder: string;
  submitLabel: string;
  danger?: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  // Textarea gắn nhãn qua id — thiếu id thì bấm vào nhãn không focus được ô nhập
  const inputId = useId();
  useEffect(() => {
    if (open) setReason('');
  }, [open]);

  return (
    <Dialog open={open} onClose={() => !busy && onClose()} title={title} description={description}>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (reason.trim().length < 3) return;
          setBusy(true);
          try {
            await onSubmit(reason.trim());
          } finally {
            setBusy(false);
          }
        }}
      >
        <Textarea
          id={inputId}
          label={label}
          value={reason}
          rows={3}
          maxLength={1000}
          placeholder={placeholder}
          onChange={(event) => setReason(event.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button
            type="submit"
            variant={danger ? 'danger' : 'primary'}
            isLoading={busy}
            disabled={reason.trim().length < 3}
          >
            {submitLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ReportsDialog({
  postId,
  onClose,
  onDismiss,
  onHide,
  busy,
  isHidden,
}: {
  postId: string;
  onClose: () => void;
  onDismiss: () => void;
  onHide: () => void;
  busy: boolean;
  isHidden: boolean;
}) {
  const query = useQuery({
    queryKey: ['social-reports', postId],
    queryFn: () => socialApi.listReports(postId),
  });
  const open = query.data?.filter((r) => r.status === 'OPEN').length ?? 0;
  const STATUS = { OPEN: 'Chờ xử lý', RESOLVED: 'Đã ẩn bài', DISMISSED: 'Đã bỏ qua' } as const;

  return (
    <Dialog
      open
      onClose={onClose}
      title="Báo cáo vi phạm"
      description="Người dùng báo cáo bài viết này"
    >
      {query.isLoading ? (
        <p className="text-sm text-muted">Đang tải…</p>
      ) : !query.data?.length ? (
        <p className="text-sm text-muted">Chưa có báo cáo nào.</p>
      ) : (
        <ul className="max-h-80 space-y-2 overflow-y-auto">
          {query.data.map((r) => (
            <li key={r.id} className="rounded-xl border border-line bg-ink p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-chalk">{r.reporter.fullName}</span>
                <Badge variant={r.status === 'OPEN' ? 'warning' : 'outline'}>
                  {STATUS[r.status]}
                </Badge>
              </div>
              <p className="mt-1 whitespace-pre-line text-sm text-chalk">{r.reason}</p>
              <p className="mt-1 text-[11px] text-muted">{formatDateTime(r.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onDismiss} disabled={busy || open === 0}>
          Bỏ qua báo cáo
        </Button>
        {!isHidden && (
          <Button variant="danger" onClick={onHide} disabled={busy}>
            <EyeOff className="size-4" /> Ẩn bài viết
          </Button>
        )}
      </div>
    </Dialog>
  );
}

function ReactionsDialog({ postId, onClose }: { postId: string; onClose: () => void }) {
  const query = useQuery({
    queryKey: ['social-reactions', postId],
    queryFn: () => socialApi.listReactions(postId),
  });
  return (
    <Dialog open onClose={onClose} title="Cảm xúc về bài viết">
      {query.isLoading ? (
        <p className="text-sm text-muted">Đang tải…</p>
      ) : (
        <ul className="max-h-80 space-y-2 overflow-y-auto">
          {query.data?.map((r) => (
            <li key={r.user.id} className="flex items-center gap-3">
              <span className="relative">
                <SocialAvatar author={r.user} size={36} />
                <ReactionIcon
                  type={r.type}
                  size={18}
                  className="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-surface"
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-chalk">
                  {r.user.fullName}
                </span>
                <span className="text-[11px] text-muted">
                  {REACTION_META[r.type].label} · {roleLabel(r.user.role)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
