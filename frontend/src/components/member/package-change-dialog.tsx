'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownRight, ArrowUpRight, Landmark, Loader2 } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { membershipApi } from '@/services/membership.service';
import type { MembershipPackage } from '@/services/types';
import { cn, formatCurrency } from '@/lib/utils';

interface Props {
  open: boolean;
  onClose: () => void;
  packages: MembershipPackage[];
  currentPackageId?: string;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-xs">
      <span className="text-muted">{label}</span>
      <span className={cn('font-semibold text-chalk', strong && 'text-sm')}>{value}</span>
    </div>
  );
}

/**
 * Hội viên tự nâng / hạ gói giữa chừng.
 * Giá trị còn lại của gói hiện tại = số tiền đã trả × phần chưa dùng (lượt hoặc ngày).
 * Nâng gói → hoá đơn chuyển khoản phần bù; hạ gói → phiếu gửi admin kèm tài khoản nhận hoàn.
 */
export function PackageChangeDialog({ open, onClose, packages, currentPackageId }: Props) {
  const toast = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [packageId, setPackageId] = useState('');
  const [reason, setReason] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountName, setBankAccountName] = useState('');

  useEffect(() => {
    if (open) {
      setPackageId('');
      setReason('');
    }
  }, [open]);

  const choices = packages.filter((p) => p.id !== currentPackageId);

  const quoteQuery = useQuery({
    queryKey: ['package-change-quote', packageId],
    queryFn: () => membershipApi.quotePackageChange(packageId),
    enabled: open && !!packageId,
    retry: 0,
  });
  const quote = quoteQuery.data;
  const isUpgrade = quote?.direction === 'UPGRADE';
  const needsBank = !!quote && !isUpgrade && quote.refundAmount > 0;
  const bankValid =
    !needsBank ||
    (bankName.trim().length > 1 &&
      /^[0-9]{6,20}$/.test(bankAccountNumber.trim()) &&
      bankAccountName.trim().length > 1);

  const submit = useMutation({
    mutationFn: () =>
      membershipApi.requestPackageChange({
        packageId,
        reason: reason.trim() || undefined,
        ...(needsBank
          ? {
              bankName: bankName.trim(),
              bankAccountNumber: bankAccountNumber.trim(),
              bankAccountName: bankAccountName.trim(),
            }
          : {}),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['member-memberships'] });
      queryClient.invalidateQueries({ queryKey: ['member-membership-changes'] });
      queryClient.invalidateQueries({ queryKey: ['member-payments'] });
      onClose();
      if (res.kind === 'UPGRADE' && res.payment) {
        toast.success('Đã tạo hoá đơn nâng gói', res.message);
        router.push(`/member/payments/${res.payment.id}`);
      } else {
        toast.success('Đã gửi phiếu hạ gói', res.message);
      }
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể gửi yêu cầu đổi gói';
      toast.error('Đổi gói thất bại', Array.isArray(msg) ? msg.join(', ') : msg);
    },
  });

  const quoteError = (quoteQuery.error as any)?.response?.data?.message;
  const unit = quote?.basis === 'VISITS' ? 'lượt' : 'ngày';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nâng / hạ gói tập"
      description="Phần gói hiện tại chưa dùng được quy ra tiền để trừ vào gói mới."
      className="max-w-2xl"
    >
      <div className="space-y-5 text-sm">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
            Chọn gói muốn chuyển sang
          </p>
          <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
            {choices.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPackageId(p.id)}
                className={cn(
                  'rounded-xl border p-3 text-left transition-colors',
                  packageId === p.id
                    ? 'border-neon bg-neon/10'
                    : 'border-line hover:border-neon/40',
                )}
              >
                <p className="line-clamp-2 text-xs font-semibold text-chalk">{p.name}</p>
                <p className="mt-1 text-sm font-bold text-neon">{formatCurrency(p.price)}</p>
                <p className="text-[10px] text-muted">
                  {p.type === 'CREDIT_BASED' && p.visitLimit
                    ? `${p.visitLimit} lượt · ${p.durationDays} ngày`
                    : `${p.durationDays} ngày`}
                </p>
              </button>
            ))}
          </div>
        </div>

        {packageId && quoteQuery.isPending && (
          <p className="flex items-center gap-2 text-xs text-muted">
            <Loader2 className="size-3.5 animate-spin" /> Đang tính chênh lệch...
          </p>
        )}
        {quoteError && (
          <p className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
            {Array.isArray(quoteError) ? quoteError.join(', ') : quoteError}
          </p>
        )}

        {quote && (
          <div className="rounded-xl border border-line bg-ink p-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
              Bảng tính
            </p>
            <Row
              label={`Gói hiện tại · ${quote.current.packageName}`}
              value={formatCurrency(quote.paidAmount)}
            />
            <Row
              label={`Đã dùng ${quote.used}/${quote.total} ${unit} · còn ${quote.remaining} ${unit}`}
              value={`${Math.round((quote.remaining / quote.total) * 100)}%`}
            />
            <Row
              label="Giá trị còn lại được quy đổi"
              value={`− ${formatCurrency(quote.creditAmount)}`}
            />
            <Row
              label={`Gói mới · ${quote.target.name}`}
              value={formatCurrency(quote.newPackagePrice)}
            />
            <div
              className={cn(
                'mt-3 flex items-center justify-between gap-3 rounded-lg border p-3',
                isUpgrade ? 'border-neon/40 bg-neon/10' : 'border-line bg-surface',
              )}
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold text-chalk">
                {isUpgrade ? (
                  <ArrowUpRight className="size-4 text-neon" />
                ) : (
                  <ArrowDownRight className="size-4 text-neon" />
                )}
                {isUpgrade
                  ? 'Bạn cần thanh toán thêm'
                  : quote.refundAmount > 0
                    ? 'Bạn được hoàn lại'
                    : 'Không phát sinh chênh lệch'}
              </span>
              <span className="font-display text-xl font-bold text-neon">
                {formatCurrency(isUpgrade ? quote.amountToPay : quote.refundAmount)}
              </span>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              {isUpgrade
                ? 'Sau khi tạo, bạn chuyển khoản theo hoá đơn. Thanh toán được xác nhận thì gói mới kích hoạt ngay, gói cũ kết thúc.'
                : 'Phiếu được gửi tới phòng tập. Khi được duyệt, gói mới kích hoạt ngay và khoản chênh lệch được chuyển hoàn vào tài khoản bạn khai bên dưới.'}{' '}
              Gói đã gia hạn trước (nếu có) sẽ tự nối tiếp sau gói mới.
            </p>
          </div>
        )}

        {needsBank && (
          <div className="space-y-3 rounded-xl border border-line bg-surface p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
              <Landmark className="size-3.5" /> Tài khoản nhận tiền hoàn
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Ngân hàng"
                placeholder="VD: Vietcombank"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
              />
              <Input
                label="Số tài khoản"
                inputMode="numeric"
                placeholder="Chỉ gồm chữ số"
                value={bankAccountNumber}
                onChange={(e) => setBankAccountNumber(e.target.value.replace(/\D/g, ''))}
              />
            </div>
            <Input
              label="Tên chủ tài khoản"
              placeholder="VD: NGUYEN VAN A"
              value={bankAccountName}
              onChange={(e) => setBankAccountName(e.target.value.toUpperCase())}
            />
          </div>
        )}

        {quote && (
          <Textarea
            label="Ghi chú (không bắt buộc)"
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            Đóng
          </Button>
          <Button
            type="button"
            disabled={!quote || !bankValid}
            isLoading={submit.isPending}
            onClick={() => submit.mutate()}
          >
            {isUpgrade ? 'Tạo hoá đơn thanh toán' : 'Gửi phiếu hạ gói'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
