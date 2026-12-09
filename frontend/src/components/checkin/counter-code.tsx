'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { checkinApi } from '@/services/checkin.service';
import { cn } from '@/lib/utils';

/** Mã 6 số tại quầy, tự đổi mỗi phút — hội viên nhập vào điện thoại để tự check-in. */
export function CounterCode({ className }: { className?: string }) {
  const { data, isError, error } = useQuery({
    queryKey: ['counter-code'],
    queryFn: checkinApi.getCounterCode,
    // Lấy mã mới ngay khi mã cũ hết hạn; lỗi thì thử lại sau 15 giây
    refetchInterval: (query) =>
      query.state.status === 'error' ? 15_000 : (query.state.data?.expiresInMs ?? 15_000) + 300,
    refetchIntervalInBackground: true,
    staleTime: 0,
    retry: 1,
  });

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-xl border border-line bg-surface px-4 py-3',
        className,
      )}
    >
      <div>
        <p className="text-sm font-semibold text-chalk">Mã tự check-in tại quầy</p>
        <p className="mt-0.5 text-xs text-muted">
          {isError
            ? ((error as any)?.response?.data?.message ?? 'Chưa lấy được mã, đang thử lại...')
            : 'Hội viên nhập mã này trên điện thoại. Mã đổi mỗi phút.'}
        </p>
      </div>
      <p className="font-mono text-3xl font-bold tabular-nums tracking-[0.2em] text-neon">
        {data && !isError ? data.code : '------'}
      </p>
    </div>
  );
}
