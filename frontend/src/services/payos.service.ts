import { useQuery } from '@tanstack/react-query';
import apiClient from '@/lib/axios';

/** Mã QR payOS của một hoá đơn / giỏ nước (không chứa khoá bí mật). */
export interface PayosLink {
  enabled: true;
  id: string;
  orderCode: string;
  amount: number;
  description: string;
  checkoutUrl: string | null;
  qrCode: string | null;
  bin: string | null;
  accountNumber: string | null;
  accountName: string | null;
  status: 'PENDING' | 'PAID' | 'CANCELLED' | 'EXPIRED' | string;
  paidAt: string | null;
  expiresAt: string | null;
  paymentStatus?: string;
}

/** Tài khoản của phòng gym đối tác, dùng nhận chuyển khoản tại quầy khi chưa có payOS. */
export interface CounterBank {
  bankCode: string;
  accountNumber: string;
  accountName: string | null;
}

export type PayosLinkResult =
  | PayosLink
  | {
      enabled: false;
      paymentStatus?: string;
      reason?: string;
      counterBank?: CounterBank | null;
    };

export interface PayosChannelStatus {
  connected: boolean;
  source: 'DATABASE' | 'ENV' | null;
  clientId: string | null;
  verifiedAt: string | null;
  webhookUrl: string;
  webhookConfirmedAt: string | null;
  lastError: string | null;
  updatedAt: string | null;
  linkStats: Record<string, number>;
}

export type PayosArea = 'system' | 'partner';

export const payosApi = {
  paymentLink: async (paymentId: string): Promise<PayosLinkResult> => {
    const res = await apiClient.post(`/payments/${paymentId}/payos-link`);
    return res.data;
  },

  channel: async (area: PayosArea): Promise<PayosChannelStatus> => {
    const res = await apiClient.get(`/payos/${area}/channel`);
    return res.data;
  },

  saveChannel: async (
    area: PayosArea,
    body: { clientId: string; apiKey: string; checksumKey: string },
  ): Promise<{ webhook: { ok: boolean; message: string }; status: PayosChannelStatus }> => {
    const res = await apiClient.put(`/payos/${area}/channel`, body);
    return res.data;
  },

  registerWebhook: async (area: PayosArea): Promise<{ ok: boolean; message: string }> => {
    const res = await apiClient.post(`/payos/${area}/channel/webhook`);
    return res.data;
  },

  disconnect: async (area: PayosArea): Promise<{ message: string }> => {
    const res = await apiClient.delete(`/payos/${area}/channel`);
    return res.data;
  },
};

/** Ảnh QR (VietQR) từ thông tin payOS trả về — quét bằng mọi app ngân hàng. */
export function payosQrUrl(link: PayosLink, format: 'svg' | 'png' = 'svg') {
  return `https://img.vietqr.io/image/${link.bin}-${link.accountNumber}-qr_only.${format}?amount=${Math.round(
    link.amount,
  )}&addInfo=${encodeURIComponent(link.description)}&accountName=${encodeURIComponent(
    link.accountName ?? '',
  )}`;
}

/** Thông tin tài khoản để hiển thị cạnh QR payOS (cùng dạng với BankInfo cũ). */
export function payosBank(link: PayosLink) {
  return {
    bankName: 'payOS · tự xác nhận',
    shortName: link.bin ?? '',
    accountNumber: link.accountNumber ?? '',
    accountName: link.accountName ?? '',
  };
}

/**
 * QR payOS của hoá đơn chuyển khoản. Trả null khi đơn vị nhận tiền chưa kết nối payOS
 * (khi đó màn hình dùng QR chuyển khoản cũ).
 */
export function usePayosPaymentLink(paymentId: string | undefined | null, enabled = true) {
  const query = useQuery({
    queryKey: ['payos-link', paymentId],
    queryFn: () => payosApi.paymentLink(paymentId!),
    enabled: Boolean(paymentId) && enabled,
    staleTime: 5 * 60_000,
    retry: 0,
  });
  return {
    link: query.data?.enabled ? (query.data as PayosLink) : null,
    counterBank: (query.data && 'counterBank' in query.data && query.data.counterBank) || null,
    loading: query.isLoading && Boolean(paymentId) && enabled,
  };
}
