'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Headset } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { supportApi } from '@/services/support.service';
import { SupportThread } from './support-thread';

const QUICK_QUESTIONS = [
  'Tôi muốn gia hạn hợp đồng hợp tác',
  'Hỏi về hoa hồng / đối soát lượt tập',
  'Đề nghị xếp hạng lại phòng gym',
  'Báo lỗi khi sử dụng hệ thống',
];

/**
 * Đối tác ↔ đội ngũ Gym Master. Cả doanh nghiệp (chủ + nhân viên đối tác) dùng chung
 * một hội thoại, nên ai trong phòng gym cũng xem và tiếp nối được.
 */
export function PartnerSupportChat() {
  const qc = useQueryClient();
  const toast = useToast();
  const thread = useQuery({
    queryKey: ['support-thread', 'partner'],
    queryFn: supportApi.partnerThread,
    refetchInterval: 20_000, // dự phòng khi socket mất kết nối
  });

  const send = useMutation({
    mutationFn: supportApi.sendPartner,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['support-thread', 'partner'] });
      void qc.invalidateQueries({ queryKey: ['support-unread', 'partner'] });
    },
    onError: (err: any) =>
      toast.error('Không gửi được tin nhắn', err?.response?.data?.message || 'Vui lòng thử lại.'),
  });

  const resolved = thread.data?.conversation.status === 'RESOLVED';

  return (
    <Card className="flex h-[min(680px,calc(100vh-15rem))] min-h-[460px] flex-col overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <span className="relative flex size-11 shrink-0 items-center justify-center rounded-full border border-neon/40 bg-neon/10 text-neon">
          <Headset className="size-5" />
          <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-surface bg-neon" />
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-chalk">Đội ngũ quản trị Gym Master</p>
          <p className="text-xs text-muted">
            Trao đổi về hợp đồng, hoa hồng, xếp hạng phòng, sự cố hệ thống… Mọi tài khoản của doanh
            nghiệp đều xem được hội thoại này.
          </p>
        </div>
        {resolved && (
          <span className="ml-auto shrink-0 rounded-full border border-line px-2.5 py-1 text-[11px] font-semibold text-muted">
            Đã giải quyết
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1">
        <SupportThread
          messages={thread.data?.messages ?? []}
          mySide="PARTNER"
          loading={thread.isLoading}
          sending={send.isPending}
          onSend={(payload) => send.mutateAsync(payload)}
          emptyTitle="Cần Gym Master hỗ trợ gì?"
          emptyHint="Gửi tin nhắn cho đội ngũ quản trị — bạn sẽ nhận thông báo khi có trả lời."
          quickReplies={QUICK_QUESTIONS}
        />
      </div>
    </Card>
  );
}
