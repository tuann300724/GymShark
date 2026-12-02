'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { membershipApi } from '@/services/membership.service';
import { packageApi } from '@/services/package.service';
import { trainerApi } from '@/services/trainer.service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { useToast } from '@/components/ui/toast';
import {
  CreditCard,
  AlertTriangle,
  Dumbbell,
  RefreshCw,
  CalendarDays,
  Wallet,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRightLeft,
  CircleDollarSign,
} from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';
import { MEMBERSHIP_STATUS_META } from '@/lib/status';
import { PackageChangeDialog } from '@/components/member/package-change-dialog';

const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Tiền mặt', desc: 'Thanh toán tại quầy lễ tân' },
  { value: 'BANK_TRANSFER', label: 'Chuyển khoản ngân hàng', desc: 'Momo / VCB / ACB...' },
];

const EXPIRING_SOON_DAYS = 7;

export default function MemberMembershipPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [renewOpen, setRenewOpen] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState('CASH');
  const [selectedPackageId, setSelectedPackageId] = useState<string>('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [changeType, setChangeType] = useState<'CANCEL_REFUND' | 'FREEZE'>('CANCEL_REFUND');
  const [changeReason, setChangeReason] = useState('');
  const [freezeDays, setFreezeDays] = useState('14');
  const [packageChangeOpen, setPackageChangeOpen] = useState(false);

  const { data: membershipData, isLoading } = useQuery({
    queryKey: ['member-memberships'],
    queryFn: membershipApi.getMyMemberships,
    retry: 0,
  });

  const { data: trainerInfo } = useQuery({
    queryKey: ['member-trainer-dash'],
    queryFn: trainerApi.myTrainer,
    retry: 0,
  });

  const { data: packages } = useQuery({
    queryKey: ['public-packages'],
    queryFn: packageApi.getPublicPackages,
    staleTime: 5 * 60 * 1000,
    retry: 0,
  });

  const { data: changeRequests = [] } = useQuery({
    queryKey: ['member-membership-changes'],
    queryFn: membershipApi.getChangeRequests,
  });

  const current = membershipData?.current;
  const pending = membershipData?.pending;
  /** Gói đã gia hạn, chưa tới ngày kích hoạt — không cảnh báo "sắp hết hạn" nữa */
  const upcoming = membershipData?.upcoming;
  const history = membershipData?.history || [];
  const activeChanges = changeRequests.filter(
    (request: any) => !['COMPLETED', 'REJECTED'].includes(request.status),
  );
  const currentChange = activeChanges.find((request: any) => request.membershipId === current?.id);

  const changeTypeLabel: Record<string, string> = {
    CANCEL_REFUND: 'Chấm dứt hợp đồng và xem xét hoàn tiền',
    FREEZE: 'Bảo lưu hợp đồng',
    PACKAGE_DOWNGRADE: 'Hạ gói & hoàn chênh lệch',
  };
  const changeStatusLabel: Record<string, string> = {
    REQUESTED: 'Chờ quản lý đề xuất',
    AWAITING_MEMBER_CONFIRMATION: 'Chờ bạn xác nhận mức hoàn',
    PENDING_MANAGER_APPROVAL: 'Chờ quản lý phê duyệt',
    PENDING_PAYOUT: 'Đã duyệt, chờ ghi nhận chi hoàn',
    COMPLETED: 'Hoàn tất',
    REJECTED: 'Đã từ chối',
  };

  /** Payment PENDING gắn với yêu cầu đang chờ — dùng để hủy */
  const pendingPaymentId = pending?.payments?.find((p) => p.status === 'PENDING')?.id;

  const remainingDays = current
    ? Math.max(
        0,
        Math.ceil((new Date(current.endDate).getTime() - Date.now()) / (24 * 60 * 60 * 1000)),
      )
    : 0;
  // Chỉ nhắc khi THẬT SỰ sắp hết hạn và CHƯA gia hạn gói tiếp nối
  const expiringSoon = !!current && remainingDays <= EXPIRING_SOON_DAYS && !upcoming;

  const progress = current
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((Date.now() - new Date(current.startDate).getTime()) /
              (new Date(current.endDate).getTime() - new Date(current.startDate).getTime())) *
              100,
          ),
        ),
      )
    : 0;

  const renewMutation = useMutation({
    mutationFn: () =>
      membershipApi.renew({
        packageId: selectedPackageId || current?.packageId || '',
        paymentMethod: selectedMethod,
      }),
    onSuccess: (res: any) => {
      toast.success(
        'Yêu cầu gia hạn đã được gửi!',
        `Gói ${res.membership?.package?.name || ''} sẽ kích hoạt sau khi thanh toán được lễ tân xác nhận${
          res.membership?.startDate ? ` (từ ${formatDate(res.membership.startDate)})` : ''
        }.`,
      );
      setRenewOpen(false);
      queryClient.invalidateQueries({ queryKey: ['member-memberships'] });
      queryClient.invalidateQueries({ queryKey: ['member-stats'] });
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Gia hạn thất bại';
      toast.error('Gia hạn thất bại', Array.isArray(msg) ? msg.join(', ') : msg);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => membershipApi.cancelPendingPayment(pendingPaymentId || ''),
    onSuccess: () => {
      toast.success('Đã hủy yêu cầu', 'Bạn có thể đăng ký gói khác bất cứ lúc nào.');
      setCancelOpen(false);
      queryClient.invalidateQueries({ queryKey: ['member-memberships'] });
      queryClient.invalidateQueries({ queryKey: ['member-stats'] });
      queryClient.invalidateQueries({ queryKey: ['member-payments'] });
      queryClient.invalidateQueries({ queryKey: ['member-notif-badge'] });
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể hủy yêu cầu';
      toast.error('Hủy thất bại', Array.isArray(msg) ? msg.join(', ') : msg);
    },
  });

  const openRenew = () => {
    setSelectedPackageId(current?.packageId || '');
    setSelectedMethod('CASH');
    setRenewOpen(true);
  };

  const changeMutation = useMutation({
    mutationFn: () =>
      membershipApi.createChangeRequest(current?.id || '', {
        type: changeType,
        reason: changeReason.trim() || undefined,
        ...(changeType === 'FREEZE' ? { freezeDays: Number(freezeDays) } : {}),
      }),
    onSuccess: (res: any) => {
      toast.success('Đã gửi yêu cầu', res.message);
      setChangeOpen(false);
      setChangeReason('');
      queryClient.invalidateQueries({ queryKey: ['member-memberships'] });
      queryClient.invalidateQueries({ queryKey: ['member-membership-changes'] });
      queryClient.invalidateQueries({ queryKey: ['member-notif-badge'] });
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể gửi yêu cầu';
      toast.error('Gửi yêu cầu thất bại', Array.isArray(msg) ? msg.join(', ') : msg);
    },
  });

  const actionMutation = useMutation({
    mutationFn: async ({
      requestId,
      action,
    }: {
      requestId: string;
      action: 'confirm' | 'decline';
    }) =>
      action === 'confirm'
        ? membershipApi.confirmChangeRequest(requestId)
        : membershipApi.declineChangeRequest(requestId),
    onSuccess: (res: any) => {
      toast.success('Đã xác nhận yêu cầu', res.message);
      queryClient.invalidateQueries({ queryKey: ['member-membership-changes'] });
      queryClient.invalidateQueries({ queryKey: ['member-memberships'] });
      queryClient.invalidateQueries({ queryKey: ['member-notif-badge'] });
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Không thể xác nhận yêu cầu';
      toast.error('Thao tác thất bại', Array.isArray(msg) ? msg.join(', ') : msg);
    },
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold uppercase tracking-tight text-chalk sm:text-3xl">
          Gói tập của tôi
        </h1>
        <p className="mt-1 text-sm text-muted">
          Theo dõi gói tập hiện tại và lịch sử đăng ký của bạn.
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      ) : !current && pending ? (
        <Card className="overflow-hidden border-neon/40 bg-neon/5">
          <CardContent className="p-8">
            <div className="flex flex-col items-center gap-5 text-center">
              <div className="flex size-16 items-center justify-center rounded-2xl border border-neon/25 bg-neon/10">
                <Wallet className="size-8 text-neon" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold uppercase tracking-tight text-chalk">
                  Gói {pending.package?.name || 'tập'} đang chờ xác nhận
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted">
                  Yêu cầu đăng ký của bạn đã được tiếp nhận
                  {pending.startDate && pending.endDate
                    ? ` (${formatDate(pending.startDate)} → ${formatDate(pending.endDate)})`
                    : ''}
                  . Vui lòng đến quầy lễ tân để hoàn tất thanh toán{' '}
                  {pending.finalAmount ? `${formatCurrency(pending.finalAmount)}` : ''} — gói tập sẽ
                  tự động kích hoạt sau khi được xác nhận.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Badge variant="warning">
                  <Wallet className="mr-1 size-3.5" /> Đang chờ thanh toán
                </Badge>
                <Link href="/packages">
                  <Button variant="outline" size="sm">
                    Xem gói khác
                  </Button>
                </Link>
                {pendingPaymentId && (
                  <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
                    <XCircle className="size-3.5" /> Hủy yêu cầu
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      ) : !current ? (
        <EmptyState
          icon={CreditCard}
          title="Bạn chưa có gói tập nào"
          description="Hãy chọn một gói tập phù hợp để bắt đầu hành trình fitness của bạn."
          action={
            <Link href="/packages">
              <Button>
                Chọn gói tập
                <ChevronRight className="size-4" />
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          {/* Expiring warning */}
          {expiringSoon && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-amber-300">
              <AlertTriangle className="mt-0.5 size-5 shrink-0" />
              <div>
                <p className="text-sm font-semibold">Gói tập của bạn sắp hết hạn.</p>
                <p className="mt-0.5 text-xs">
                  Còn {remainingDays} ngày ({formatDate(current.endDate)}). Gia hạn ngay để tiếp tục
                  tập luyện không gián đoạn.
                </p>
              </div>
            </div>
          )}

          {currentChange && (
            <div className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4 text-muted">
              <Clock className="mt-0.5 size-5 shrink-0 text-neon" />
              <div>
                <p className="text-sm font-semibold text-chalk">
                  {changeTypeLabel[currentChange.type]} · {changeStatusLabel[currentChange.status]}
                </p>
                <p className="mt-0.5 text-xs">
                  {currentChange.reason || 'Yêu cầu đang được xử lý theo quy trình của phòng tập.'}
                </p>
              </div>
            </div>
          )}
          {pending && (
            <div className="flex flex-col gap-3 rounded-xl border border-neon/40 bg-neon/5 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <Wallet className="mt-0.5 size-5 shrink-0 text-neon" />
                <div>
                  <p className="text-sm font-semibold text-chalk">
                    Gói {pending.package?.name || 'tập'} đang chờ thanh toán
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    Cần thanh toán{' '}
                    <b className="text-neon">
                      {formatCurrency(
                        pending.payments?.find((p) => p.status === 'PENDING')?.amount ??
                          pending.finalAmount ??
                          0,
                      )}
                    </b>
                    . Gói mới kích hoạt ngay khi thanh toán được xác nhận.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                {pendingPaymentId && (
                  <Link href={`/member/payments/${pendingPaymentId}`}>
                    <Button size="sm">Thanh toán ngay</Button>
                  </Link>
                )}
                {pendingPaymentId && (
                  <Button variant="outline" size="sm" onClick={() => setCancelOpen(true)}>
                    Hủy
                  </Button>
                )}
              </div>
            </div>
          )}

          {current.freezeStartedAt &&
            current.freezeEndsAt &&
            new Date(current.freezeEndsAt).getTime() >= Date.now() && (
              <div className="rounded-xl border border-line bg-surface p-3 text-xs text-muted">
                Hợp đồng đang được bảo lưu đến {formatDate(current.freezeEndsAt)}. Hạn sử dụng đã
                được gia hạn tương ứng.
              </div>
            )}

          {/* Current membership */}
          <Card className="overflow-hidden border-neon/30">
            <div className="relative p-6 text-chalk sm:p-8">
              <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
                <div>
                  <div className="flex items-center gap-2">
                    <CreditCard className="size-5 text-neon" />
                    <p className="meta-label">Gói tập hiện tại</p>
                  </div>
                  <h2 className="mt-2 font-display text-2xl font-bold uppercase">
                    {current.package?.name || 'Gói tập'}
                  </h2>
                  <div className="mt-3 grid grid-cols-2 gap-4 text-sm sm:grid-cols-5">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Giá
                      </p>
                      <p className="font-bold text-chalk">{formatCurrency(current.price)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Bắt đầu
                      </p>
                      <p className="font-bold text-chalk">{formatDate(current.startDate)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Hết hạn
                      </p>
                      <p className="font-bold text-chalk">{formatDate(current.endDate)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Trạng thái
                      </p>
                      <p className="font-bold text-neon">
                        {MEMBERSHIP_STATUS_META[current.status]?.label || current.status}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Buổi PT trong gói
                      </p>
                      <p className="font-bold text-chalk">
                        {current.ptSessionsIncluded == null
                          ? 'Không bao gồm'
                          : Math.max(0, current.ptSessionsIncluded - (current.ptSessionsUsed ?? 0))}
                        {current.ptSessionsIncluded == null ? '' : ' buổi'}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <Button onClick={openRenew}>
                    <RefreshCw className="size-4" />
                    Gia hạn
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!!currentChange || !!pending}
                    title={
                      pending
                        ? 'Đang có hoá đơn chờ thanh toán'
                        : currentChange
                          ? 'Gói đang có yêu cầu thay đổi chưa hoàn tất'
                          : undefined
                    }
                    onClick={() => setPackageChangeOpen(true)}
                  >
                    <ArrowRightLeft className="size-3.5" />
                    Nâng / hạ gói
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs text-muted"
                    disabled={!!currentChange}
                    onClick={() => {
                      setChangeType('CANCEL_REFUND');
                      setChangeOpen(true);
                    }}
                  >
                    <CircleDollarSign className="size-3.5" />
                    Yêu cầu thay đổi hợp đồng
                  </Button>
                </div>
              </div>

              <div className="relative mt-6">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-muted">Thời gian còn lại</span>
                  <span className="font-display font-bold text-neon">{remainingDays} ngày</span>
                </div>
                <Progress value={progress} />
              </div>
            </div>
          </Card>

          {trainerInfo?.trainer && (
            <Card className="border-neon/25">
              <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-neon/25 bg-neon/10">
                    <Dumbbell className="size-5 text-neon" />
                  </span>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-neon">
                      HLV đang phụ trách
                    </p>
                    <p className="font-bold text-chalk">{trainerInfo.trainer.user.fullName}</p>
                    <p className="text-xs text-muted">
                      {trainerInfo.trainer.specialization}
                      {current.ptSessionsIncluded == null
                        ? ' · HLV hỗ trợ không đồng nghĩa gói có quota buổi PT'
                        : ''}
                    </p>
                  </div>
                </div>
                <Link href="/member/schedule">
                  <Button variant="outline" size="sm">
                    Xem lịch tập
                  </Button>
                </Link>
              </CardContent>
            </Card>
          )}

          {/* Gói ĐÃ gia hạn — chưa tới ngày kích hoạt */}
          {upcoming && (
            <Card className="overflow-hidden border-neon/30 bg-neon/5">
              <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-neon/25 bg-neon/10">
                    <CheckCircle2 className="size-5 text-neon" />
                  </span>
                  <div className="min-w-0">
                    <p className="meta-label">Gói đã gia hạn — sắp có hiệu lực</p>
                    <h3 className="mt-1 font-display text-lg font-bold uppercase text-chalk">
                      {upcoming.package?.name || 'Gói tập'}
                    </h3>
                    <p className="mt-1 text-xs text-muted">
                      Tự động kích hoạt {formatDate(upcoming.startDate)} →{' '}
                      {formatDate(upcoming.endDate)} ·{' '}
                      {formatCurrency(upcoming.finalAmount || upcoming.price)}
                    </p>
                  </div>
                </div>
                <Badge variant="success" className="w-fit shrink-0">
                  Sắp kích hoạt
                </Badge>
              </CardContent>
            </Card>
          )}

          {/* History */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarDays className="size-4 text-neon" />
                Lịch sử gói tập
              </CardTitle>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="Chưa có lịch sử gói tập"
                  className="border-0 bg-transparent py-8"
                />
              ) : (
                <div className="divide-y divide-line">
                  {history.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-chalk">
                          {m.package?.name || 'Gói tập'}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {formatDate(m.startDate)} → {formatDate(m.endDate)}
                        </p>
                      </div>
                      <p className="text-sm font-bold text-neon">{formatCurrency(m.price)}</p>
                      <Badge
                        variant={MEMBERSHIP_STATUS_META[m.status]?.variant || 'outline'}
                        className="w-fit shrink-0"
                      >
                        {MEMBERSHIP_STATUS_META[m.status]?.label || m.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {changeRequests.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ArrowRightLeft className="size-4 text-neon" />
              Yêu cầu thay đổi hợp đồng
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {changeRequests.map((request: any) => (
              <div key={request.id} className="rounded-xl border border-line bg-ink p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-chalk">
                      {changeTypeLabel[request.type]} ·{' '}
                      {request.membership?.package?.name || 'Gói tập'}
                      {request.targetPackage ? ` → ${request.targetPackage.name}` : ''}
                    </p>
                    {request.type === 'PACKAGE_DOWNGRADE' && request.bankAccountNumber && (
                      <p className="mt-1 text-xs text-muted">
                        Nhận hoàn: {request.bankName} · {request.bankAccountNumber} ·{' '}
                        {request.bankAccountName}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-muted">
                      {changeStatusLabel[request.status] || request.status}
                      {request.freezeDays ? ` · ${request.freezeDays} ngày` : ''}
                      {request.proposedRefundAmount !== null &&
                      request.proposedRefundAmount !== undefined
                        ? ` · Đề xuất hoàn ${formatCurrency(request.proposedRefundAmount)}`
                        : ''}
                    </p>
                    {(request.reason || request.reviewNote) && (
                      <p className="mt-2 text-xs text-muted">
                        {request.reason || request.reviewNote}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {request.isRequester && request.status === 'AWAITING_MEMBER_CONFIRMATION' && (
                      <>
                        <Button
                          size="sm"
                          isLoading={actionMutation.isPending}
                          onClick={() =>
                            actionMutation.mutate({
                              requestId: request.id,
                              action: 'confirm',
                            })
                          }
                        >
                          Xác nhận
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          isLoading={actionMutation.isPending}
                          onClick={() =>
                            actionMutation.mutate({
                              requestId: request.id,
                              action: 'decline',
                            })
                          }
                        >
                          Từ chối
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Renew dialog */}
      <Dialog
        open={renewOpen}
        onClose={() => setRenewOpen(false)}
        title="Gia hạn gói tập"
        description="Gia hạn đúng gói bạn đang tập. Muốn đổi sang gói khác, dùng nút “Nâng / hạ gói”."
      >
        <div className="space-y-5">
          {current && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                Gói gia hạn
              </p>
              {(() => {
                const pkg = packages?.find((p) => p.id === current.packageId) || current.package;
                return (
                  <div className="rounded-xl border border-neon bg-neon/10 p-4">
                    <p className="text-sm font-semibold text-chalk">
                      {pkg?.name || current.package?.name || 'Gói tập'}
                    </p>
                    <p className="mt-1 font-display text-xl font-bold text-neon">
                      {formatCurrency(pkg?.price ?? current.price)}
                    </p>
                    <p className="mt-1 text-[11px] text-muted">
                      {pkg?.durationDays ? `${pkg.durationDays} ngày · ` : ''}Bắt đầu nối tiếp sau{' '}
                      {formatDate(upcoming?.endDate || current.endDate)}
                    </p>
                  </div>
                );
              })()}
            </div>
          )}

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
              <Wallet className="size-3.5" />
              Phương thức thanh toán
            </p>
            <div className="space-y-2">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setSelectedMethod(m.value)}
                  className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                    selectedMethod === m.value
                      ? 'border-neon bg-neon/10'
                      : 'border-line hover:border-neon/40'
                  }`}
                >
                  <CheckCircle2
                    className={`size-4 shrink-0 ${selectedMethod === m.value ? 'text-neon' : 'text-muted'}`}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-chalk">{m.label}</p>
                    <p className="text-[11px] text-muted">{m.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setRenewOpen(false)}>
              Hủy
            </Button>
            <Button
              type="button"
              isLoading={renewMutation.isPending}
              disabled={!selectedPackageId}
              onClick={() => renewMutation.mutate()}
            >
              <RefreshCw className="size-4" />
              Xác nhận gia hạn
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Yêu cầu thay đổi hợp đồng */}
      <Dialog
        open={changeOpen}
        onClose={() => setChangeOpen(false)}
        title="Yêu cầu thay đổi hợp đồng"
        description="Phòng tập xử lý theo đúng trạng thái, lịch sử thanh toán và dịch vụ đã sử dụng."
        className="max-w-md"
      >
        <div className="space-y-4 text-sm">
          <Select
            label="Loại yêu cầu"
            value={changeType}
            onChange={(e) => setChangeType(e.target.value as typeof changeType)}
            options={[
              { value: 'CANCEL_REFUND', label: 'Chấm dứt hợp đồng và xem xét hoàn tiền' },
              { value: 'FREEZE', label: 'Bảo lưu hợp đồng' },
            ]}
          />
          {changeType === 'CANCEL_REFUND' && (
            <div className="rounded-xl border border-line bg-ink p-4 text-xs text-muted">
              Quản lý tính khoản hoàn theo thời gian và quota PT chưa sử dụng. Bạn xác nhận số tiền
              trước khi phê duyệt; ADMIN ghi nhận việc chi tiền sau khi được duyệt.
            </div>
          )}
          {changeType === 'FREEZE' && (
            <>
              <Input
                label="Số ngày bảo lưu"
                type="number"
                min={1}
                max={30}
                value={freezeDays}
                onChange={(e) => setFreezeDays(e.target.value)}
              />
              <p className="text-xs text-muted">
                Có thể bảo lưu một lần, tối đa 30 ngày. Trong thời gian này không thể check-in và
                hạn hợp đồng được kéo dài tương ứng sau khi quản lý phê duyệt.
              </p>
            </>
          )}
          <div>
            <label
              htmlFor="membership-change-reason"
              className="mb-1.5 block text-xs font-semibold text-muted"
            >
              Lý do (khuyến nghị)
            </label>
            <Textarea
              id="membership-change-reason"
              rows={3}
              maxLength={500}
              placeholder="Nhập lý do yêu cầu..."
              value={changeReason}
              onChange={(e) => setChangeReason(e.target.value)}
            />
            <p className="mt-1 text-right text-[10px] text-muted">{changeReason.length}/500</p>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setChangeOpen(false)}>
              Đóng
            </Button>
            <Button
              type="button"
              isLoading={changeMutation.isPending}
              onClick={() => changeMutation.mutate()}
            >
              <ArrowRightLeft className="size-4" />
              Gửi yêu cầu
            </Button>
          </div>
        </div>
      </Dialog>

      <PackageChangeDialog
        open={packageChangeOpen}
        onClose={() => setPackageChangeOpen(false)}
        packages={packages || []}
        currentPackageId={current?.packageId}
      />

      {/* Cancel pending request dialog */}
      <Dialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Hủy yêu cầu đăng ký?"
        description="Yêu cầu đang chờ thanh toán sẽ bị hủy và bạn có thể đăng ký lại bất cứ lúc nào."
        className="max-w-md"
      >
        <div className="space-y-4 text-sm">
          {pending && (
            <div className="rounded-xl border border-line bg-ink p-4">
              <p className="text-xs text-muted">Gói tập</p>
              <p className="font-semibold text-chalk">{pending.package?.name || 'Gói tập'}</p>
              <p className="mt-2 text-xs text-muted">Số tiền</p>
              <p className="font-display text-lg font-extrabold text-neon">
                {pending.finalAmount ? formatCurrency(pending.finalAmount) : '—'}
              </p>
            </div>
          )}
          <p className="text-xs text-muted">
            Nếu bạn đã chuyển khoản nhưng chưa thấy kích hoạt, hãy{' '}
            <b className="text-chalk">không hủy</b> mà liên hệ lễ tân để được đối soát.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setCancelOpen(false)}>
              Giữ lại
            </Button>
            <Button
              type="button"
              variant="danger"
              isLoading={cancelMutation.isPending}
              disabled={!pendingPaymentId}
              onClick={() => cancelMutation.mutate()}
            >
              <XCircle className="size-4" />
              Hủy yêu cầu
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
