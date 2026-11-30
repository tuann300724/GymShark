import apiClient from '@/lib/axios';

export const SOCIAL_REACTIONS = ['LIKE', 'LOVE', 'HAHA', 'WOW', 'SAD', 'ANGRY'] as const;
export type SocialReactionType = (typeof SOCIAL_REACTIONS)[number];
export type SocialFeedFilter = 'ACTIVE' | 'HIDDEN' | 'REPORTED' | 'ALL';

/** Thông tin công khai của người đăng — không có email/SĐT */
export interface SocialAuthor {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  role: string;
}

export interface SocialReactionSummary {
  type: SocialReactionType;
  count: number;
}

export interface SocialPost {
  id: string;
  content: string | null;
  status: 'ACTIVE' | 'HIDDEN';
  hiddenReason: string | null;
  hiddenAt: string | null;
  createdAt: string;
  editedAt: string | null;
  author: SocialAuthor;
  media: Array<{ id: string; width: number | null; height: number | null; url: string }>;
  reactionCount: number;
  commentCount: number;
  reactions: SocialReactionSummary[];
  myReaction: SocialReactionType | null;
  openReports: number;
  canEdit: boolean;
  canDelete: boolean;
  canModerate: boolean;
  canReport: boolean;
}

export interface SocialFeedPage {
  items: SocialPost[];
  nextCursor: string | null;
}

export interface SocialComment {
  id: string;
  content: string;
  createdAt: string;
  parentId: string | null;
  author: SocialAuthor;
  canDelete: boolean;
  replies?: SocialComment[];
}

export interface SocialReactionState {
  reactionCount: number;
  reactions: SocialReactionSummary[];
  myReaction: SocialReactionType | null;
}

export interface SocialImageInput {
  dataUrl: string;
  width?: number;
  height?: number;
}

export interface SocialReport {
  id: string;
  reason: string;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  createdAt: string;
  reporter: SocialAuthor;
}

/** URL tuyệt đối của ảnh bài viết (API trả đường dẫn tương đối `/social/media/:id`) */
export function socialMediaUrl(path: string): string {
  const base = (apiClient.defaults.baseURL ?? '').replace(/\/$/, '');
  return `${base}${path}`;
}

export const socialApi = {
  listPosts: async (params: {
    cursor?: string | null;
    limit?: number;
    filter?: SocialFeedFilter;
  }): Promise<SocialFeedPage> => {
    const query: Record<string, string | number> = { limit: params.limit ?? 10 };
    if (params.cursor) query.cursor = params.cursor;
    if (params.filter && params.filter !== 'ACTIVE') query.filter = params.filter;
    const res = await apiClient.get<SocialFeedPage>('/social/posts', { params: query });
    return res.data;
  },
  getPost: async (id: string): Promise<SocialPost> => {
    const res = await apiClient.get<SocialPost>(`/social/posts/${id}`);
    return res.data;
  },
  createPost: async (payload: {
    content?: string;
    images?: SocialImageInput[];
  }): Promise<SocialPost> => {
    const res = await apiClient.post<SocialPost>('/social/posts', payload);
    return res.data;
  },
  updatePost: async (id: string, content: string): Promise<SocialPost> => {
    const res = await apiClient.patch<SocialPost>(`/social/posts/${id}`, { content });
    return res.data;
  },
  deletePost: async (id: string) => {
    const res = await apiClient.delete<{ message: string }>(`/social/posts/${id}`);
    return res.data;
  },
  react: async (id: string, type: SocialReactionType): Promise<SocialReactionState> => {
    const res = await apiClient.put<SocialReactionState>(`/social/posts/${id}/reaction`, { type });
    return res.data;
  },
  unreact: async (id: string): Promise<SocialReactionState> => {
    const res = await apiClient.delete<SocialReactionState>(`/social/posts/${id}/reaction`);
    return res.data;
  },
  listReactions: async (
    id: string,
  ): Promise<Array<{ type: SocialReactionType; user: SocialAuthor }>> => {
    const res = await apiClient.get(`/social/posts/${id}/reactions`);
    return res.data;
  },
  listComments: async (id: string): Promise<SocialComment[]> => {
    const res = await apiClient.get<SocialComment[]>(`/social/posts/${id}/comments`);
    return res.data;
  },
  addComment: async (
    id: string,
    payload: { content: string; parentId?: string },
  ): Promise<SocialComment[]> => {
    const res = await apiClient.post<SocialComment[]>(`/social/posts/${id}/comments`, payload);
    return res.data;
  },
  deleteComment: async (commentId: string): Promise<SocialComment[]> => {
    const res = await apiClient.delete<SocialComment[]>(`/social/comments/${commentId}`);
    return res.data;
  },
  report: async (id: string, reason: string) => {
    const res = await apiClient.post<{ message: string }>(`/social/posts/${id}/report`, { reason });
    return res.data;
  },
  listReports: async (id: string): Promise<SocialReport[]> => {
    const res = await apiClient.get<SocialReport[]>(`/social/posts/${id}/reports`);
    return res.data;
  },
  moderate: async (
    id: string,
    action: 'HIDE' | 'RESTORE' | 'DISMISS_REPORTS',
    reason?: string,
  ): Promise<SocialPost> => {
    const res = await apiClient.patch<SocialPost>(`/social/posts/${id}/moderate`, {
      action,
      reason,
    });
    return res.data;
  },
};
