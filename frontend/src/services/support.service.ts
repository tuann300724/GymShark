import apiClient from '@/lib/axios';

/** MEMBER / PARTNER = phía khách (hội viên hoặc đối tác), STAFF = đội ngũ Gym Master */
export type SupportSide = 'MEMBER' | 'PARTNER' | 'STAFF';
export type SupportKind = 'ALL' | 'MEMBER' | 'PARTNER';
export type SupportStatus = 'OPEN' | 'RESOLVED';

export interface SupportMessage {
  id: string;
  conversationId: string;
  senderSide: SupportSide;
  content: string | null;
  imageData: string | null;
  createdAt: string;
  sender: { id: string; fullName: string; avatarUrl: string | null; role: string };
}

export interface SupportMemberInfo {
  id: string;
  code: string;
  fullName: string;
  avatarUrl: string | null;
  phone: string;
  email?: string | null;
  activePackage?: string | null;
  activeUntil?: string | null;
}

export interface SupportPartnerInfo {
  id: string;
  businessName: string;
  phone: string | null;
  email?: string | null;
  status?: string;
  partnershipType?: string | null;
  gymTier?: string | null;
  user?: { avatarUrl: string | null } | null;
}

export interface SupportConversation {
  id: string;
  status: SupportStatus;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  lastSenderRole: SupportSide | null;
  /** Số tin phía khách (hội viên / đối tác) chưa đọc */
  memberUnread: number;
  staffUnread: number;
  /** Hội thoại thuộc đúng 1 bên: hội viên HOẶC đối tác */
  member: SupportMemberInfo | null;
  partner: SupportPartnerInfo | null;
}

/** Tên + ảnh hiển thị của bên khách trong hội thoại */
export function supportCounterpart(conv: Pick<SupportConversation, 'member' | 'partner'>) {
  if (conv.partner) {
    return {
      fullName: conv.partner.businessName,
      avatarUrl: conv.partner.user?.avatarUrl ?? null,
      isPartner: true,
    };
  }
  return {
    fullName: conv.member?.fullName ?? 'Hội viên',
    avatarUrl: conv.member?.avatarUrl ?? null,
    isPartner: false,
  };
}

export interface SupportThread<C> {
  conversation: C;
  messages: SupportMessage[];
}

export interface SupportListResponse {
  data: SupportConversation[];
  total: number;
  page: number;
  limit: number;
  unreadTotal: number;
  openTotal: number;
}

export interface SendSupportPayload {
  content?: string;
  imageData?: string;
}

export const supportApi = {
  // Hội viên
  myThread: async () =>
    (await apiClient.get<SupportThread<{ id: string; status: SupportStatus }>>('/support/me')).data,
  sendMine: async (payload: SendSupportPayload) =>
    (await apiClient.post<SupportMessage>('/support/me/messages', payload)).data,
  myUnread: async () => (await apiClient.get<{ count: number }>('/support/me/unread')).data,

  // Đối tác (chủ + nhân viên đối tác dùng chung 1 hội thoại)
  partnerThread: async () =>
    (
      await apiClient.get<SupportThread<{ id: string; status: SupportStatus }>>(
        '/support/partner/me',
      )
    ).data,
  sendPartner: async (payload: SendSupportPayload) =>
    (await apiClient.post<SupportMessage>('/support/partner/me/messages', payload)).data,
  partnerUnread: async () =>
    (await apiClient.get<{ count: number }>('/support/partner/me/unread')).data,

  // Đội ngũ CSKH
  list: async (params: { search?: string; status?: string; kind?: SupportKind }) =>
    (await apiClient.get<SupportListResponse>('/support/conversations', { params })).data,
  thread: async (id: string) =>
    (await apiClient.get<SupportThread<SupportConversation>>(`/support/conversations/${id}`)).data,
  reply: async (id: string, payload: SendSupportPayload) =>
    (await apiClient.post<SupportMessage>(`/support/conversations/${id}/messages`, payload)).data,
  setStatus: async (id: string, status: SupportStatus) =>
    (await apiClient.patch(`/support/conversations/${id}/status`, { status })).data,
  staffUnread: async () => (await apiClient.get<{ count: number }>('/support/unread')).data,
};
