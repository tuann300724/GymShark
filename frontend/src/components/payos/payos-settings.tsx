'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  CircleAlert,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  PlugZap,
  QrCode,
  ShieldCheck,
  Unplug,
  Webhook,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { useToast } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { payosApi, type PayosArea } from '@/services/payos.service';
import { PayosGuideSlides } from './payos-guide-slides';
import { cn, formatDateTime } from '@/lib/utils';

const errorMessage = (e: any, fallback: string) => {
  const m = e?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || fallback;
};

const LINK_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Đang chờ',
  PAID: 'Đã thanh toán',
  CANCELLED: 'Đã huỷ',
  EXPIRED: 'Hết hạn',
};

/**
 * Kết nối payOS + hướng dẫn tạo kênh thanh toán.
 * area = 'system' (ADMIN — tài khoản Gym Master) | 'partner' (chủ phòng gym đối tác).
 */
export function PayosSettings({ area }: { area: PayosArea }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { confirm } = useConfirm();
  const [clientId, setClientId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [checksumKey, setChecksumKey] = useState('');
  const isPartner = area === 'partner';
  const receiver = isPartner ? 'phòng gym của bạn' : 'Gym Master';

  const statusQuery = useQuery({
    queryKey: ['payos-channel', area],
    queryFn: () => payosApi.channel(area),
    retry: 0,
  });
  const status = statusQuery.data;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['payos-channel', area] });

  const save = useMutation({
    mutationFn: () => payosApi.saveChannel(area, { clientId, apiKey, checksumKey }),
    onSuccess: (res) => {
      toast.success('Đã kết nối payOS', 'payOS xác nhận khoá hợp lệ.');
      if (!res.webhook.ok)
        toast.toast({ type: 'info', title: 'Webhook', description: res.webhook.message });
      setClientId('');
      setApiKey('');
      setChecksumKey('');
      refresh();
    },
    onError: (e) => toast.error('Chưa kết nối được', errorMessage(e, 'Khoá payOS không hợp lệ')),
  });

  const webhook = useMutation({
    mutationFn: () => payosApi.registerWebhook(area),
    onSuccess: (res) => {
      if (res.ok) toast.success('Đã đăng ký webhook', res.message);
      else
        toast.toast({ type: 'info', title: 'Chưa đăng ký được webhook', description: res.message });
      refresh();
    },
    onError: (e) => toast.error('Đăng ký webhook thất bại', errorMessage(e, 'Thử lại sau')),
  });

  const disconnect = useMutation({
    mutationFn: () => payosApi.disconnect(area),
    onSuccess: (res) => {
      toast.success('Đã ngắt kết nối', res.message);
      refresh();
    },
    onError: (e) => toast.error('Thao tác thất bại', errorMessage(e, 'Thử lại sau')),
  });

  const copy = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text);
    toast.success(`Đã sao chép ${label}`);
  };

  const canSubmit = clientId.trim() && apiKey.trim() && checksumKey.trim();

  return (
    <div className="space-y-6">
      <div>
        <p className="meta-label">Thanh toán tự động</p>
        <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-bold uppercase tracking-tight text-chalk">
          <QrCode className="size-6 text-neon" />
          Kết nối payOS
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Khách quét QR chuyển khoản → tiền vào thẳng tài khoản ngân hàng của {receiver} → hệ thống
          tự xác nhận hoá đơn trong vài giây, không cần lễ tân đối soát tay.
          {isPartner &&
            ' Áp dụng cho bán nước tại quầy và hoá đơn gói tập của hội viên riêng của phòng.'}
        </p>
      </div>

      {/* ---------- Trạng thái ---------- */}
      {statusQuery.isLoading ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : statusQuery.isError ? (
        <ErrorState
          title="Không tải được trạng thái payOS"
          description={errorMessage(
            statusQuery.error,
            'Chỉ quản trị viên / chủ phòng gym mới xem được mục này.',
          )}
          onRetry={() => statusQuery.refetch()}
        />
      ) : status ? (
        <Card className={cn(status.connected ? 'border-neon/40' : 'border-line')}>
          <CardContent className="grid grid-cols-1 gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  'flex size-11 shrink-0 items-center justify-center rounded-xl border',
                  status.connected
                    ? 'border-neon/40 bg-neon/10 text-neon'
                    : 'border-line bg-ink text-muted',
                )}
              >
                {status.connected ? <PlugZap className="size-5" /> : <Unplug className="size-5" />}
              </span>
              <div className="min-w-0 space-y-1 text-sm">
                <p className="font-semibold text-chalk">
                  {status.connected ? 'Đã kết nối payOS' : 'Chưa kết nối payOS'}
                </p>
                {status.connected ? (
                  <>
                    <p className="text-xs text-muted">
                      {status.source === 'ENV'
                        ? 'Đang dùng khoá trong biến môi trường máy chủ (PAYOS_*).'
                        : `Client ID ${status.clientId} · xác minh ${
                            status.verifiedAt ? formatDateTime(status.verifiedAt) : '—'
                          }`}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {Object.entries(status.linkStats).map(([k, v]) => (
                        <span
                          key={k}
                          className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted"
                        >
                          {LINK_STATUS_LABEL[k] ?? k}: <b className="text-chalk">{v}</b>
                        </span>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-muted">
                    Chuyển khoản đang dùng cách cũ (QR tĩnh + lễ tân / Casso đối soát). Làm theo
                    hướng dẫn bên dưới để bật tự xác nhận.
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-line bg-ink p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
                <Webhook className="size-3.5" /> Webhook URL
              </p>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] text-chalk">
                  {status.webhookUrl}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copy(status.webhookUrl, 'Webhook URL')}
                  aria-label="Sao chép Webhook URL"
                >
                  <Copy className="size-3.5" />
                </Button>
              </div>
              <p className="flex items-start gap-1.5 text-[11px] text-muted">
                {status.webhookConfirmedAt ? (
                  <>
                    <CheckCircle2 className="mt-px size-3.5 shrink-0 text-neon" />
                    payOS đã xác nhận webhook lúc {formatDateTime(status.webhookConfirmedAt)}.
                  </>
                ) : (
                  <>
                    <CircleAlert className="mt-px size-3.5 shrink-0" />
                    {status.lastError ||
                      'Chưa đăng ký webhook. Hệ thống vẫn tự hỏi payOS trạng thái giao dịch mỗi 10 giây.'}
                  </>
                )}
              </p>
              {status.connected && status.source === 'DATABASE' && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="outline"
                    isLoading={webhook.isPending}
                    onClick={() => webhook.mutate()}
                  >
                    <Link2 className="size-3.5" /> Đăng ký webhook
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger"
                    isLoading={disconnect.isPending}
                    onClick={async () => {
                      const ok = await confirm({
                        title: 'Ngắt kết nối payOS?',
                        description:
                          'Hoá đơn chuyển khoản mới sẽ quay về QR tĩnh và đối soát thủ công. Khoá đã lưu bị vô hiệu.',
                        type: 'danger',
                      });
                      if (ok) disconnect.mutate();
                    }}
                  >
                    <Unplug className="size-3.5" /> Ngắt kết nối
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        {/* ---------- Hướng dẫn ---------- */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Hướng dẫn tạo kênh payOS</CardTitle>
            <CardDescription>
              7 bước, khoảng 10–15 phút. Bấm “Trình chiếu” để xem toàn màn hình, dùng phím ← → để
              chuyển bước.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PayosGuideSlides receiver={receiver} />
            <div className="mt-6 rounded-xl border border-line bg-ink p-4 text-xs leading-relaxed text-muted">
              <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-chalk">
                <ShieldCheck className="size-4 text-neon" /> Lưu ý bảo mật
              </p>
              <ul className="list-disc space-y-1 pl-4">
                <li>
                  API Key và Checksum Key được mã hoá trước khi lưu và không bao giờ hiển thị lại.
                </li>
                <li>
                  Không gửi khoá qua tin nhắn/email. Nghi lộ khoá → tạo lại khoá trên payOS rồi lưu
                  lại ở đây.
                </li>
                <li>
                  Giao dịch chỉ được xác nhận khi đúng mã đơn và đủ số tiền; payOS ký số mọi thông
                  báo, hệ thống kiểm tra chữ ký trước khi ghi nhận.
                </li>
              </ul>
            </div>
          </CardContent>
        </Card>

        {/* ---------- Nhập khoá ---------- */}
        <Card className="h-fit xl:sticky xl:top-20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="size-4 text-neon" />
              {status?.connected && status.source === 'DATABASE'
                ? 'Cập nhật khoá payOS'
                : 'Nhập khoá payOS'}
            </CardTitle>
            <CardDescription>
              Lấy ở my.payos.vn → Kênh thanh toán → thông tin tích hợp. Hệ thống tạo thử một mã QR
              2.000 VND rồi huỷ ngay để kiểm tra khoá.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (canSubmit) save.mutate();
              }}
            >
              <Input
                label="Client ID"
                value={clientId}
                autoComplete="off"
                onChange={(e) => setClientId(e.target.value)}
                placeholder="vd: 1a2b3c4d-...."
              />
              <PasswordInput
                label="API Key"
                value={apiKey}
                autoComplete="new-password"
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Dán API Key"
              />
              <PasswordInput
                label="Checksum Key"
                value={checksumKey}
                autoComplete="new-password"
                onChange={(e) => setChecksumKey(e.target.value)}
                placeholder="Dán Checksum Key"
              />
              <Button
                type="submit"
                className="w-full"
                disabled={!canSubmit}
                isLoading={save.isPending}
              >
                <PlugZap className="size-4" /> Kiểm tra &amp; lưu kết nối
              </Button>
              <a
                href="https://my.payos.vn"
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1.5 text-xs font-semibold text-neon hover:underline"
              >
                Mở trang quản lý payOS <ExternalLink className="size-3.5" />
              </a>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
