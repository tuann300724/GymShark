'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Headset } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { supportApi } from '@/services/support.service';
import { SupportThread } from './support-thread';

const QUICK_QUESTIONS = [
  'Gói của tôi tập được ở phòng nào?',
  'Tôi muốn gia hạn / đổi gói',
  'Tôi chưa nhận được xác nhận thanh toán',
  'Hướng dẫn đăng ký khuôn mặt',
];

/** Hội viên ↔ đội ngũ chăm sóc khách hàng Gym Master — luôn có sẵn, không cần mở hội thoại */
export function MemberSupportChat() {
  const qc = useQueryClient();
  const toast = useToast();
  const thread = useQuery({
    queryKey: ['support-thread', 'me'],
    queryFn: supportApi.myThread,
    refetchInterval: 20_000, // dự phòng khi socket mất kết nối
  });

  // Mở thread = đã đọc → làm mới huy hiệu chưa đọc
  const refreshUnread = () => qc.invalidateQueries({ queryKey: ['support-unread', 'me'] });

  const send = useMutation({
    mutationFn: supportApi.sendMine,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['support-thread', 'me'] });
      void refreshUnread();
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
          <p className="font-semibold text-chalk">Chăm sóc khách hàng Gym Master</p>
          <p className="text-xs text-muted">
            Hỏi về gói tập, thanh toán, phòng đối tác… Đội ngũ thường phản hồi trong giờ làm việc
            (7:00 – 22:00).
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
          mySide="MEMBER"
          loading={thread.isLoading}
          sending={send.isPending}
          onSend={(payload) => send.mutateAsync(payload)}
          emptyTitle="Chúng tôi có thể giúp gì?"
          emptyHint="Gửi câu hỏi cho đội ngũ Gym Master — bạn sẽ nhận thông báo khi có trả lời."
          quickReplies={QUICK_QUESTIONS}
        />
      </div>
    </Card>
  );
}
