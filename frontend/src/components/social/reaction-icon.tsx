/**
 * Bộ icon cảm xúc vector theo bảng màu dự án (neon / danger / chalk / ink) — thay cho emoji hệ điều hành
 * để hiển thị đồng nhất trên mọi máy và tự đổi màu theo theme sáng/tối.
 */
import type { CSSProperties, ReactNode } from 'react';
import type { SocialReactionType } from '@/services/social.service';
import { cn } from '@/lib/utils';

/** Màu chữ của nhãn khi người dùng đã chọn cảm xúc đó */
export const REACTION_TEXT: Record<SocialReactionType, string> = {
  LIKE: 'text-neon',
  LOVE: 'text-danger',
  HAHA: 'text-neon',
  WOW: 'text-neon',
  SAD: 'text-chalk',
  ANGRY: 'text-danger',
};

function Face({ tone, children }: { tone: 'neon' | 'danger' | 'chalk'; children: ReactNode }) {
  const fill = { neon: 'fill-neon', danger: 'fill-danger', chalk: 'fill-chalk' }[tone];
  return (
    <>
      <circle cx="16" cy="16" r="15" className={fill} />
      <circle cx="16" cy="16" r="15" className="fill-none stroke-ink/20" strokeWidth="1" />
      {children}
    </>
  );
}

const ink = 'fill-ink';
const inkStroke = 'fill-none stroke-ink';

function Glyph({ type }: { type: SocialReactionType }) {
  switch (type) {
    case 'LIKE':
      return (
        <>
          <circle cx="16" cy="16" r="15" className="fill-neon" />
          {/* Ngón cái */}
          <path
            className={ink}
            d="M9 14.5h3.2v9H9a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Zm4.4 9V14.6l3.4-5.4c.4-.6 1.2-.8 1.8-.4.5.3.8 1 .6 1.6l-.9 3.4h4.2a2 2 0 0 1 2 2.4l-1.2 5.6a2.2 2.2 0 0 1-2.2 1.7h-7.7Z"
          />
        </>
      );
    case 'LOVE':
      return (
        <>
          <circle cx="16" cy="16" r="15" className="fill-danger" />
          <path
            className="fill-chalk"
            d="M16 24.2s-7.4-4.4-7.4-9.6A4.2 4.2 0 0 1 16 12a4.2 4.2 0 0 1 7.4 2.6c0 5.2-7.4 9.6-7.4 9.6Z"
          />
        </>
      );
    case 'HAHA':
      return (
        <Face tone="neon">
          <path
            className={inkStroke}
            strokeWidth="2"
            strokeLinecap="round"
            d="M9 12.5l3 1.6-3 1.6"
          />
          <path
            className={inkStroke}
            strokeWidth="2"
            strokeLinecap="round"
            d="M23 12.5l-3 1.6 3 1.6"
          />
          <path className={ink} d="M8.6 18h14.8c0 4.4-3.3 7.4-7.4 7.4S8.6 22.4 8.6 18Z" />
          <path className="fill-danger" d="M12 22.6a5.6 5.6 0 0 1 8 0 6 6 0 0 1-8 0Z" />
        </Face>
      );
    case 'WOW':
      return (
        <Face tone="neon">
          <path
            className={inkStroke}
            strokeWidth="1.6"
            strokeLinecap="round"
            d="M9 9.6l3.2-1M23 9.6l-3.2-1"
          />
          <ellipse cx="11.6" cy="13.6" rx="1.8" ry="2.4" className={ink} />
          <ellipse cx="20.4" cy="13.6" rx="1.8" ry="2.4" className={ink} />
          <ellipse cx="16" cy="21.4" rx="3.2" ry="4" className={ink} />
        </Face>
      );
    case 'SAD':
      return (
        <Face tone="chalk">
          <path
            className={inkStroke}
            strokeWidth="1.6"
            strokeLinecap="round"
            d="M8.8 11.6l3.4-1.4M23.2 11.6l-3.4-1.4"
          />
          <circle cx="11.8" cy="15" r="1.8" className={ink} />
          <circle cx="20.2" cy="15" r="1.8" className={ink} />
          <path
            className={inkStroke}
            strokeWidth="2"
            strokeLinecap="round"
            d="M11.6 23.4c2.6-2.6 6.2-2.6 8.8 0"
          />
          {/* Giọt nước mắt neon */}
          <path
            className="fill-neon stroke-ink/40"
            strokeWidth="0.6"
            d="M21.6 17.4c1 1.6 1.8 2.6 1.8 3.6a1.8 1.8 0 0 1-3.6 0c0-1 .8-2 1.8-3.6Z"
          />
        </Face>
      );
    case 'ANGRY':
      return (
        <Face tone="danger">
          <path
            className={inkStroke}
            strokeWidth="2"
            strokeLinecap="round"
            d="M8.6 11l4.2 2.2M23.4 11l-4.2 2.2"
          />
          <circle cx="11.8" cy="15.6" r="1.8" className={ink} />
          <circle cx="20.2" cy="15.6" r="1.8" className={ink} />
          <path
            className={inkStroke}
            strokeWidth="2.2"
            strokeLinecap="round"
            d="M11.4 23c2.8-1.8 6.4-1.8 9.2 0"
          />
        </Face>
      );
  }
}

export function ReactionIcon({
  type,
  size = 20,
  className,
  style,
}: {
  type: SocialReactionType;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      aria-hidden
      className={cn('shrink-0', className)}
      style={style}
    >
      <Glyph type={type} />
    </svg>
  );
}
