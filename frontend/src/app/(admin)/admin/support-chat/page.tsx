'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CheckCircle2, Headset, RotateCcw, Search, UserRound } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/toast';
import { SupportThread } from '@/components/support/support-thread';
import { SocialAvatar, timeAgo } from '@/components/social/social-meta';
import {
  supportApi,
  supportCounterpart,
  type SupportKind,
  type SupportStatus,
} from '@/services/support.service';
import { cn, formatDate } from '@/lib/utils';

const FILTERS = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'UNREAD', label: 'Chưa đọc' },
  { value: 'OPEN', label: 'Đang xử lý' },
  { value: 'RESOLVED', label: 'Đã giải quyết' },
] as const;

const KINDS: Array<{ value: SupportKind; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'MEMBER', label: 'Hội viên' },
  { value: 'PARTNER', label: 'Đối tác' },
];

const PARTNERSHIP_LABEL: Record<string, string> = {
  OWNER: 'Tự quản lý',
  COMMUNITY: 'Gym Cộng đồng',
};

const QUICK_REPLIES = [
  'Chào bạn, Gym Master có thể hỗ trợ gì cho bạn ạ?',
  'Bạn vui lòng cho mình xin mã hoá đơn để kiểm tra nhé.',
  'Yêu cầu của bạn đã được xử lý xong. Cảm ơn bạn!',
];

function SupportChatContent() {
  const qc = useQueryClient();
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeId = searchParams.get('c');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('ALL');
  const [kind, setKind] = useState<SupportKind>('ALL');

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const list = useQuery({
    queryKey: ['support-conversations', debounced, filter, kind],
    queryFn: () => supportApi.list({ search: debounced || undefined, status: filter, kind }),
    refetchInterval: 30_000,
  });

  const thread = useQuery({
    queryKey: ['support-thread', activeId],
    queryFn: () => supportApi.thread(activeId!),
    enabled: Boolean(activeId),
    refetchInterval: 20_000,
  });

  // Mở thread = đã đọc → cập nhật danh sách + huy hiệu sidebar
  useEffect(() => {
    if (!thread.data) return;
    void qc.invalidateQueries({ queryKey: ['support-conversations'] });
    void qc.invalidateQueries({ queryKey: ['support-unread', 'staff'] });
  }, [thread.data, qc]);

  const open = (id: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('c', id);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const reply = useMutation({
    mutationFn: (payload: { content?: string; imageData?: string }) =>
      supportApi.reply(activeId!, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['support-thread', activeId] });
      void qc.invalidateQueries({ queryKey: ['support-conversations'] });
    },
    onError: (err: any) =>
      toast.error('Không gửi được', err?.response?.data?.message || 'Vui lòng thử lại.'),
  });

  const setStatus = useMutation({
    mutationFn: (status: SupportStatus) => supportApi.setStatus(activeId!, status),
    onSuccess: (_data, status) => {
      toast.success(status === 'RESOLVED' ? 'Đã đánh dấu giải quyết' : 'Đã mở lại hội thoại');
      void qc.invalidateQueries({ queryKey: ['support-thread', activeId] });
      void qc.invalidateQueries({ queryKey: ['support-conversations'] });
    },
  });

  const conv = thread.data?.conversation;
  const rows = list.data?.data ?? [];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="meta-label">Chăm sóc khách hàng</p>
          <h1 className="mt-1 font-display text-3xl font-bold uppercase tracking-tight text-chalk">
            Trò chuyện CSKH
          </h1>
          <p className="mt-1 text-sm text-muted">
            Trả lời hội viên và đối tác phòng gym — tin mới hiện ngay và báo trên chuông.
          </p>
        </div>
        <div className="flex gap-3 text-sm">
          <span className="rounded-full border border-line px-3 py-1.5 text-muted">
            Chưa đọc{' '}
            <b className="font-display text-base text-neon">{list.data?.unreadTotal ?? 0}</b>
          </span>
          <span className="rounded-full border border-line px-3 py-1.5 text-muted">
            Đang xử lý{' '}
            <b className="font-display text-base text-chalk">{list.data?.openTotal ?? 0}</b>
          </span>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        {/* Danh sách hội thoại */}
        <Card className="flex h-[min(720px,calc(100vh-14rem))] min-h-[480px] flex-col overflow-hidden">
          <div className="space-y-3 border-b border-line p-3">
            <label className="flex items-center gap-2 rounded-lg border border-line bg-ink px-3 focus-within:border-neon/60">
              <Search className="size-4 text-muted" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Tìm hội viên, đối tác, SĐT…"
                aria-label="Tìm hội thoại"
                className="h-10 w-full bg-transparent text-sm text-chalk placeholder:text-muted focus:outline-none"
              />
            </label>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-line bg-ink p-1">
              {KINDS.map((k) => (
                <button
                  key={k.value}
                  type="button"
                  aria-pressed={kind === k.value}
                  onClick={() => setKind(k.value)}
                  className={cn(
                    'rounded-md py-1.5 text-xs font-semibold transition-colors',
                    kind === k.value ? 'bg-neon text-ink' : 'text-muted hover:text-chalk',
                  )}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setFilter(f.value)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors',
                    filter === f.value
                      ? 'border-neon/50 bg-neon/10 text-neon'
                      : 'border-line text-muted hover:text-chalk',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {list.isLoading ? (
              <div className="flex justify-center py-10">
                <Spinner />
              </div>
            ) : rows.length === 0 ? (
              <p className="px-6 py-12 text-center text-sm text-muted">
                {debounced || filter !== 'ALL'
                  ? 'Không có hội thoại phù hợp.'
                  : 'Chưa có ai nhắn tin.'}
              </p>
            ) : (
              <ul>
                {rows.map((row) => {
                  const who = supportCounterpart(row);
                  return (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => open(row.id)}
                        className={cn(
                          'flex w-full gap-3 border-b border-l-2 border-b-line px-3 py-3 text-left transition-colors',
                          activeId === row.id
                            ? 'border-l-neon bg-neon/5'
                            : 'border-l-transparent hover:bg-ink',
                        )}
                      >
                        <SocialAvatar author={who} size={40} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span
                              className={cn(
                                'truncate text-sm',
                                row.staffUnread > 0
                                  ? 'font-bold text-chalk'
                                  : 'font-semibold text-chalk',
                              )}
                            >
                              {who.fullName}
                            </span>
                            {who.isPartner && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-neon/40 px-1.5 text-[10px] font-semibold text-neon">
                                <Building2 className="size-2.5" /> Đối tác
                              </span>
                            )}
                            {row.lastMessageAt && (
                              <span className="shrink-0 text-[10px] text-muted">
                                {timeAgo(row.lastMessageAt)}
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 flex items-center gap-2">
                            <span
                              className={cn(
                                'truncate text-xs',
                                row.staffUnread > 0 ? 'text-chalk' : 'text-muted',
                              )}
                            >
                              {row.lastSenderRole === 'STAFF' && 'Bạn: '}
                              {row.lastMessagePreview}
                            </span>
                            {row.staffUnread > 0 ? (
                              <span className="ml-auto flex min-w-5 shrink-0 items-center justify-center rounded-full bg-neon px-1.5 text-[10px] font-bold text-ink">
                                {row.staffUnread}
                              </span>
                            ) : row.status === 'RESOLVED' ? (
                              <CheckCircle2 className="ml-auto size-3.5 shrink-0 text-muted" />
                            ) : null}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        {/* Hội thoại đang mở */}
        <Card className="flex h-[min(720px,calc(100vh-14rem))] min-h-[480px] flex-col overflow-hidden">
          {!activeId ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <span className="flex size-14 items-center justify-center rounded-2xl border border-line bg-ink text-neon">
                <Headset className="size-7" />
              </span>
              <p className="mt-4 font-display text-lg font-bold uppercase text-chalk">
                Chọn một hội thoại
              </p>
              <p className="mt-1 max-w-sm text-sm text-muted">
                Hội thoại có tin chưa đọc được xếp lên đầu danh sách bên trái.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
                {conv?.partner ? (
                  <>
                    <SocialAvatar author={supportCounterpart(conv)} size={42} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate font-semibold text-chalk">
                        {conv.partner.businessName}
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-neon/40 px-1.5 text-[10px] font-semibold text-neon">
                          <Building2 className="size-2.5" /> Đối tác
                        </span>
                      </p>
                      <p className="truncate text-xs text-muted">
                        {[
                          conv.partner.partnershipType
                            ? PARTNERSHIP_LABEL[conv.partner.partnershipType]
                            : null,
                          conv.partner.phone,
                          conv.partner.email,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Chưa có thông tin liên hệ'}
                      </p>
                    </div>
                    <Link href={`/admin/partners/${conv.partner.id}`}>
                      <Button variant="outline" size="sm">
                        <Building2 className="size-3.5" /> Hồ sơ đối tác
                      </Button>
                    </Link>
                    {conv.status === 'OPEN' ? (
                      <Button
                        size="sm"
                        isLoading={setStatus.isPending}
                        onClick={() => setStatus.mutate('RESOLVED')}
                      >
                        <CheckCircle2 className="size-3.5" /> Đã giải quyết
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        isLoading={setStatus.isPending}
                        onClick={() => setStatus.mutate('OPEN')}
                      >
                        <RotateCcw className="size-3.5" /> Mở lại
                      </Button>
                    )}
                  </>
                ) : conv?.member ? (
                  <>
                    <SocialAvatar author={conv.member} size={42} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-chalk">{conv.member.fullName}</p>
                      <p className="truncate text-xs text-muted">
                        {conv.member.code} · {conv.member.phone}
                        {conv.member.activePackage ? (
                          <>
                            {' · '}
                            <span className="text-neon">{conv.member.activePackage}</span>
                            {conv.member.activeUntil &&
                              ` (đến ${formatDate(conv.member.activeUntil)})`}
                          </>
                        ) : (
                          ' · Chưa có gói đang hoạt động'
                        )}
                      </p>
                    </div>
                    <Link href={`/admin/members/${conv.member.id}`}>
                      <Button variant="outline" size="sm">
                        <UserRound className="size-3.5" /> Hồ sơ
                      </Button>
                    </Link>
                    {conv.status === 'OPEN' ? (
                      <Button
                        size="sm"
                        isLoading={setStatus.isPending}
                        onClick={() => setStatus.mutate('RESOLVED')}
                      >
                        <CheckCircle2 className="size-3.5" /> Đã giải quyết
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        isLoading={setStatus.isPending}
                        onClick={() => setStatus.mutate('OPEN')}
                      >
                        <RotateCcw className="size-3.5" /> Mở lại
                      </Button>
                    )}
                  </>
                ) : (
                  <Spinner />
                )}
              </div>
              <div className="min-h-0 flex-1">
                <SupportThread
                  messages={thread.data?.messages ?? []}
                  mySide="STAFF"
                  loading={thread.isLoading}
                  sending={reply.isPending}
                  onSend={(payload) => reply.mutateAsync(payload)}
                  emptyTitle="Chưa có tin nhắn"
                  emptyHint="Gửi lời chào để bắt đầu hỗ trợ."
                  quickReplies={QUICK_REPLIES}
                />
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function SupportChatPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <SupportChatContent />
    </Suspense>
  );
}
