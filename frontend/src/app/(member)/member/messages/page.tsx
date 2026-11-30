'use client';

import React, { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Headset, MessageSquare } from 'lucide-react';
import { MemberGuard } from '@/components/guards/member-guard';
import ChatClient from '@/components/chat/chat-client';
import { MemberSupportChat } from '@/components/support/member-support-chat';
import { Spinner } from '@/components/ui/spinner';
import { chatApi } from '@/services/chat.service';
import { supportApi } from '@/services/support.service';
import { cn } from '@/lib/utils';

type Tab = 'support' | 'trainer';

function MemberMessagesContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const trainerId = searchParams.get('trainer');
  // Vào từ trang HLV (?trainer=) → tab HLV; mặc định mở kênh chăm sóc khách hàng
  const tab: Tab =
    searchParams.get('tab') === 'trainer' || (trainerId && searchParams.get('tab') !== 'support')
      ? 'trainer'
      : 'support';

  const { data: supportUnread } = useQuery({
    queryKey: ['support-unread', 'me'],
    queryFn: supportApi.myUnread,
    refetchInterval: 30_000,
  });
  const { data: chatUnread } = useQuery({
    queryKey: ['chat-unread'],
    queryFn: chatApi.unreadCount,
  });

  const setTab = (next: Tab) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', next);
    if (next === 'support') params.delete('trainer');
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const tabs: { value: Tab; label: string; icon: typeof Headset; count: number }[] = [
    {
      value: 'support',
      label: 'Chăm sóc khách hàng',
      icon: Headset,
      count: tab === 'support' ? 0 : (supportUnread?.count ?? 0),
    },
    {
      value: 'trainer',
      label: 'Huấn luyện viên',
      icon: MessageSquare,
      count: chatUnread?.count ?? 0,
    },
  ];

  return (
    <MemberGuard>
      <div className="space-y-5">
        <div role="tablist" aria-label="Loại hội thoại" className="flex flex-wrap gap-2">
          {tabs.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={tab === item.value}
              onClick={() => setTab(item.value)}
              className={cn(
                'flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors',
                tab === item.value
                  ? 'border-neon/50 bg-neon/10 text-neon'
                  : 'border-line text-muted hover:text-chalk',
              )}
            >
              <item.icon className="size-4" />
              {item.label}
              {item.count > 0 && (
                <span className="flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[10px] font-bold text-chalk">
                  {item.count > 99 ? '99+' : item.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {tab === 'support' ? (
          <div>
            <h1 className="font-display text-3xl font-bold uppercase tracking-tight text-chalk">
              Tin nhắn
            </h1>
            <p className="mb-5 mt-1 text-sm text-muted">
              Trao đổi trực tiếp với đội ngũ Gym Master bất cứ lúc nào.
            </p>
            <MemberSupportChat />
          </div>
        ) : (
          <ChatClient
            myRole="MEMBER"
            trainerId={trainerId}
            emptyHint="Bạn chưa có hội thoại. Vào trang Huấn luyện viên để nhắn trực tiếp HLV bạn muốn tập cùng."
          />
        )}
      </div>
    </MemberGuard>
  );
}

export default function MemberMessagesPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <MemberMessagesContent />
    </Suspense>
  );
}
