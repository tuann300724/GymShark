'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import type { SocialAuthor, SocialReactionType } from '@/services/social.service';
import { getStoredUser, type StoredUser } from '@/lib/auth';
import { cn, formatDate } from '@/lib/utils';

/** Người đang đăng nhập — đọc sau khi mount để không lệch HTML server/client */
export function useStoredUser() {
  const [user, setUser] = useState<StoredUser | null>(null);
  useEffect(() => setUser(getStoredUser()), []);
  return user;
}

/** Nhãn cảm xúc — icon vector nằm ở reaction-icon.tsx */
export const REACTION_META: Record<SocialReactionType, { label: string }> = {
  LIKE: { label: 'Thích' },
  LOVE: { label: 'Yêu thích' },
  HAHA: { label: 'Haha' },
  WOW: { label: 'Wow' },
  SAD: { label: 'Buồn' },
  ANGRY: { label: 'Phẫn nộ' },
};

const ROLE_LABEL: Record<string, string> = {
  MEMBER: 'Hội viên',
  TRAINER: 'Huấn luyện viên',
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  STAFF: 'Nhân viên',
};

export function roleLabel(role: string) {
  return ROLE_LABEL[role] ?? role;
}

/** "Vừa xong", "5 phút", "3 giờ", "2 ngày" — quá 7 ngày hiện ngày cụ thể */
export function timeAgo(value: string) {
  const diff = Math.max(0, Date.now() - new Date(value).getTime());
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'Vừa xong';
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} ngày`;
  return formatDate(value);
}

export function apiErrorMessage(err: unknown, fallback: string) {
  const message = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  if (Array.isArray(message)) return message.join(', ');
  return typeof message === 'string' && message ? message : fallback;
}

export function SocialAvatar({
  author,
  size = 40,
  className,
}: {
  author: { fullName: SocialAuthor['fullName']; avatarUrl?: string | null };
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-ink font-display font-bold uppercase text-neon',
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {author.avatarUrl ? (
        <Image
          src={author.avatarUrl}
          alt={`Ảnh đại diện của ${author.fullName}`}
          fill
          unoptimized
          className="object-cover"
        />
      ) : (
        (author.fullName?.trim().charAt(0) ?? '?')
      )}
    </span>
  );
}
