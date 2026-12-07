'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink, Landmark, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { getStoredUser } from '@/lib/auth';
import { bankNameOf, vietQrUrl } from '@/lib/banks';
import { formatCurrency } from '@/lib/utils';
import { paymentApi } from '@/services/payment.service';
import { payosApi, type CounterBank, type PayosArea } from '@/services/payos.service';

/** Đơn vị thu tiền tại quầy đã kết nối payOS chưa (MANAGER / STAFF không có quyền xem → undefined). */
export function useCounterPayos(enabled: boolean) {
  const user = enabled ? getStoredUser() : null;
  const isPartner = user?.role === 'PARTNER';
  const area: PayosArea | null = isPartner ? 'partner' : user?.role === 'ADMIN' ? 'system' : null;
  const query = useQuery({
    queryKey: ['payos-channel', area],
    queryFn: () => payosApi.channel(area!),
    enabled: enabled && area !== null,
    // Chủ phòng kết nối payOS ở tab khác rồi quay lại → gợi ý tự cập nhật
    refetchOnWindowFocus: 'always',
    retry: 1,
  });
  return {
    isPartner,
    canConnect: area !== null && !user?.partnerStaff,
    settingsHref: isPartner ? '/partner/payos' : '/admin/payos',
    connected: query.data?.connected,
    checking: query.isLoading && enabled && area !== null,
  };
}

/** Ghi chú dưới ô "Chuyển khoản": đã có payOS / gợi ý kết nối / nhận chuyển khoản tại quầy. */
export function CounterTransferNotice({
  payos,
  result = 'kích hoạt thẻ',
}: {
  payos: ReturnType<typeof useCounterPayos>;
  /** Việc xảy ra sau khi nhận được tiền */
  result?: string;
}) {
  const [declined, setDeclined] = useState(false);

  if (payos.checking) {
    return (
      <p className="rounded-lg border border-line bg-surface p-3 text-[11px] text-muted">
        Đang kiểm tra kết nối payOS...
      </p>
    );
  }

  if (payos.connected === false && payos.canConnect && !declined) {
    return (
      <div className="space-y-3 rounded-lg border border-neon/70 bg-neon/10 p-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold text-chalk">
            <QrCode className="size-3.5 text-neon" /> Chưa kết nối payOS. Bạn có muốn kết nối?
          </p>
          <p className="mt-1 text-[11px] text-muted">
            Có payOS, hệ thống tự nhận biết tiền vào và {result}. Không kết nối thì nhân viên kiểm
            tra tiền và xác nhận tại quầy.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Mở tab mới để không mất hồ sơ đang làm dở */}
          <Link
            href={payos.settingsHref}
            target="_blank"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neon/70 px-3 text-xs font-semibold text-neon transition-colors hover:bg-neon/10"
          >
            Kết nối payOS <ExternalLink className="size-3.5" />
          </Link>
          <Button type="button" variant="ghost" size="sm" onClick={() => setDeclined(true)}>
            Không, nhận tại quầy
          </Button>
        </div>
      </div>
    );
  }

  const manual = payos.connected === false;
  return (
    <div className="rounded-lg border border-neon/70 bg-neon/10 p-3">
      <span className="flex items-center gap-1.5 text-xs font-bold text-chalk">
        <Landmark className="size-3.5 text-neon" />
        {manual ? 'Chuyển khoản tại quầy' : 'Chuyển khoản bằng QR'}
      </span>
      <span className="mt-1 block text-[11px] text-muted">
        {manual
          ? `Hội viên chuyển khoản tại quầy, nhân viên kiểm tra tiền đã vào rồi bấm xác nhận để ${result}.`
          : `Hệ thống tự ${result} sau khi nhận được đúng số tiền và nội dung.`}
      </span>
    </div>
  );
}

/** Phòng gym chưa có payOS: QR tài khoản của chính phòng gym (nếu đã khai báo) để khách chuyển. */
export function CounterBankPanel({
  bank,
  amount,
  content,
}: {
  bank: CounterBank | null;
  amount: number;
  content: string;
}) {
  return (
    <div className="rounded-xl border border-dashed border-line p-4 text-center">
      <p className="mb-3 flex items-center justify-center gap-2 text-xs font-semibold text-chalk">
        <Landmark className="size-4 text-neon" /> Chuyển khoản tại quầy
      </p>
      {bank ? (
        <>
          {/* VietQR được sinh động từ dịch vụ ngoài nên dùng img thay vì next/image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={vietQrUrl({ ...bank, amount, content })}
            alt={`Mã VietQR chuyển khoản ${bankNameOf(bank.bankCode)}`}
            className="mx-auto w-56 rounded-xl border border-line"
          />
          <p className="mt-2 text-[11px] text-muted">
            {bankNameOf(bank.bankCode)} · {bank.accountNumber}
            {bank.accountName ? ` · ${bank.accountName}` : ''}
          </p>
        </>
      ) : (
        <p className="text-xs text-muted">
          Phòng gym chưa khai báo tài khoản ngân hàng. Hãy cho hội viên quét mã QR hoặc chuyển vào
          số tài khoản đặt tại quầy.
        </p>
      )}
      <div className="mt-3 rounded-lg border border-line bg-ink px-3 py-2 text-left">
        <p className="text-[11px] text-muted">
          Số tiền: <b className="text-chalk">{formatCurrency(String(amount))}</b>
        </p>
        <p className="mt-1 text-[11px] text-muted">
          Nội dung: <b className="break-all font-mono text-neon">{content}</b>
        </p>
      </div>
    </div>
  );
}

/** Nhân viên xác nhận đã thấy tiền vào tài khoản. `onSettled` để màn hình tải lại trạng thái hoá đơn. */
export function CounterConfirmButton({
  paymentId,
  onSettled,
}: {
  paymentId: string;
  onSettled: () => void;
}) {
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: () => paymentApi.confirm(paymentId, { note: 'Đã nhận chuyển khoản tại quầy' }),
    onError: (err: any) => {
      const msg = err.response?.data?.message;
      toast.error(
        'Chưa xác nhận được',
        Array.isArray(msg) ? msg.join(' · ') : msg || 'Vui lòng thử lại.',
      );
    },
    onSettled,
  });
  return (
    <div className="space-y-2">
      <p className="text-center text-[11px] text-muted">
        Chỉ bấm khi đã thấy tiền vào tài khoản. Thẻ được kích hoạt ngay sau khi xác nhận.
      </p>
      <Button
        type="button"
        className="w-full"
        isLoading={mutation.isPending}
        disabled={mutation.isSuccess}
        onClick={() => mutation.mutate()}
      >
        <CheckCircle2 className="size-4" /> Đã nhận tiền chuyển khoản
      </Button>
    </div>
  );
}
