'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

/** Thanh mảnh trên đầu trang, hiện ngay khi bấm link mà trang mới chưa sẵn sàng. */
export function RouteProgress() {
  const pathname = usePathname();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(false);
    let show: ReturnType<typeof setTimeout>;
    let giveUp: ReturnType<typeof setTimeout>;

    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
        return;
      const link = (event.target as Element | null)?.closest?.('a');
      if (!link?.href || (link.target && link.target !== '_self') || link.download) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname)
        return;

      clearTimeout(show);
      clearTimeout(giveUp);
      // Trang mở gần như tức thì thì không cần nháy thanh
      show = setTimeout(() => setLoading(true), 100);
      // Điều hướng bị huỷ hoặc chuyển về chính trang cũ
      giveUp = setTimeout(() => setLoading(false), 10_000);
    };

    document.addEventListener('click', onClick, true);
    return () => {
      clearTimeout(show);
      clearTimeout(giveUp);
      document.removeEventListener('click', onClick, true);
    };
  }, [pathname]);

  if (!loading) return null;
  return (
    <div
      role="progressbar"
      aria-label="Đang chuyển trang"
      className="pointer-events-none fixed inset-x-0 top-0 z-[200] h-0.5 overflow-hidden"
    >
      <div className="size-full origin-left animate-route-progress bg-neon motion-reduce:animate-none" />
    </div>
  );
}
