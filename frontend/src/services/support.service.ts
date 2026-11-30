import apiClient from '@/lib/axios';

export type SupportSide = 'MEMBER' | 'STAFF';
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

export interface SupportConversation {
  id: string;
  status: SupportStatus;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  lastSenderRole: SupportSide | null;
  memberUnread: number;
  staffUnread: number;
  member: SupportMemberInfo;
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

  // Đội ngũ CSKH
  list: async (params: { search?: string; status?: string }) =>
    (await apiClient.get<SupportListResponse>('/support/conversations', { params })).data,
  thread: async (id: string) =>
    (await apiClient.get<SupportThread<SupportConversation>>(`/support/conversations/${id}`)).data,
  reply: async (id: string, payload: SendSupportPayload) =>
    (await apiClient.post<SupportMessage>(`/support/conversations/${id}/messages`, payload)).data,
  setStatus: async (id: string, status: SupportStatus) =>
    (await apiClient.patch(`/support/conversations/${id}/status`, { status })).data,
  staffUnread: async () => (await apiClient.get<{ count: number }>('/support/unread')).data,
};
