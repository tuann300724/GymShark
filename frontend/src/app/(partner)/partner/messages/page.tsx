'use client';

import { MessagesSquare } from 'lucide-react';
import { PartnerSupportChat } from '@/components/support/partner-support-chat';

/** Đối tác nhắn tin với đội ngũ quản trị Gym Master (kênh CSKH dùng chung với hội viên) */
export default function PartnerMessagesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-bold uppercase tracking-tight text-chalk">
          <MessagesSquare className="size-6 text-neon" /> Nhắn tin Gym Master
        </h1>
        <p className="mt-1 text-xs text-muted">
          Liên hệ trực tiếp đội ngũ quản trị nền tảng. Tin trả lời hiện ngay và báo trên chuông.
        </p>
      </div>
      <PartnerSupportChat />
    </div>
  );
}
