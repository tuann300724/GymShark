import apiClient from '@/lib/axios';
import type {
  AdminCheckInRecord,
  CheckInsListResponse,
  CheckInResult,
  CurrentlyInsideRecord,
  DailyAttendanceReport,
  HourlyAttendanceReport,
  CurrentCheckIn,
  MemberAttendanceReport,
  MemberCheckIn,
} from './types';

export const checkinApi = {
  /** Lịch sử check-in cá nhân + thống kê */
  getMyCheckins: async (
    page = 1,
    limit = 10,
    filters?: { month?: string; fromDate?: string; toDate?: string },
  ): Promise<{
    data: MemberCheckIn[];
    total: number;
    page: number;
    limit: number;
    stats: { total: number; month: number; week: number; avgDuration: number };
  }> => {
    const res = await apiClient.get('/checkins/me/history', {
      params: { page, limit, ...filters },
    });
    return res.data;
  },

  /** Trạng thái hiện tại: đang trong phòng hay chưa */
  getMyCurrent: async (): Promise<CurrentCheckIn> => {
    const res = await apiClient.get('/checkins/me/current');
    return res.data;
  },

  /** Mã 6 số đang hiện tại quầy (nhân viên) */
  getCounterCode: async (): Promise<{ code: string; expiresInMs: number }> => {
    const res = await apiClient.get('/checkins/counter-code');
    return res.data;
  },

  /** Member tự check-in bằng mã tại quầy */
  checkIn: async (counterCode: string): Promise<CheckInResult> => {
    const res = await apiClient.post('/checkins', { counterCode });
    return res.data;
  },

  /** Member tự check-out */
  checkOut: async (): Promise<CheckInResult> => {
    const res = await apiClient.post('/checkins/checkout');
    return res.data;
  },

  /** Lễ tân check-in giúp hội viên */
  staffCheckIn: async (memberId: string, note?: string): Promise<CheckInResult> => {
    const res = await apiClient.post('/checkins/staff', { memberId, method: 'STAFF', note });
    return res.data;
  },

  /** Admin/Staff check-out cho một phiên đang mở */
  adminCheckOut: async (checkInId: string): Promise<CheckInResult> => {
    const res = await apiClient.post(`/checkins/${checkInId}/checkout`);
    return res.data;
  },

  /** Hội viên tự quét khuôn mặt để check-in (1:1 — vector tính ngay trên máy) */
  faceCheckIn: async (embedding: number[], counterCode: string): Promise<CheckInResult> => {
    const res = await apiClient.post('/checkins/face', { embedding, counterCode });
    return res.data;
  },

  /** Lễ tân quét khuôn mặt 1:N tại quầy — server tự nhận diện hội viên */
  faceScan: async (embedding: number[]): Promise<CheckInResult> => {
    const res = await apiClient.post('/checkins/face-scan', { embedding });
    return res.data;
  },

  /** Lịch sử toàn hệ thống (admin) */
  getAdminCheckins: async (
    params: {
      page?: number;
      limit?: number;
      search?: string;
      status?: string;
      fromDate?: string;
      toDate?: string;
      sortBy?: string;
      sortOrder?: string;
    } = {},
  ): Promise<CheckInsListResponse> => {
    const res = await apiClient.get('/checkins', { params });
    return res.data;
  },

  /** Hội viên đang có mặt trong phòng */
  getCurrentlyInside: async (): Promise<CurrentlyInsideRecord[]> => {
    const res = await apiClient.get('/checkins/currently-inside');
    return res.data;
  },

  /** Báo cáo daily (số lượt theo ngày) */
  getDailyReport: async (from?: string, to?: string): Promise<DailyAttendanceReport> => {
    const res = await apiClient.get('/reports/checkins/daily', { params: { from, to } });
    return res.data;
  },

  /** Báo cáo theo giờ trong ngày (biểu đồ) */
  getHourlyReport: async (date?: string): Promise<HourlyAttendanceReport> => {
    const res = await apiClient.get('/reports/checkins/hourly', { params: { date } });
    return res.data;
  },

  /** Thống kê chuyên cần theo hội viên */
  getMemberAttendance: async (
    params: {
      from?: string;
      to?: string;
      search?: string;
      tier?: string;
      partnerId?: string;
    } = {},
  ): Promise<MemberAttendanceReport> => {
    const res = await apiClient.get('/reports/checkins/members', { params });
    return res.data;
  },
};

/** Lấy danh sách hội viên để staff chọn check-in (tái sử dụng admin members API) */
export const searchMembersForCheckIn = async (search: string) => {
  const res = await apiClient.get('/members', {
    params: { search, limit: 10 },
  });
  return res.data as { data: any[]; total: number };
};

/** Đối tác: tìm hội viên có gói còn hiệu lực để check-in tay tại cơ sở. */
export const searchFacilityMembersForCheckIn = async (search: string) => {
  const res = await apiClient.get('/checkins/facility-members', {
    params: { search },
  });
  return res.data as { data: any[]; total: number };
};

/** Danh sách hội viên đủ điều kiện tập; lượt đến vẫn thống kê theo cơ sở đối tác. */
export const getFacilityMembers = async (params: {
  search?: string;
  page?: number;
  limit?: number;
}) => {
  const res = await apiClient.get<{
    data: Array<{
      id: string;
      code: string;
      fullName: string;
      phone?: string | null;
      avatarUrl?: string | null;
      visitCount: number;
      lastVisit: string | null;
    }>;
    total: number;
    page: number;
    limit: number;
  }>('/checkins/facility-members', { params });
  return res.data;
};
