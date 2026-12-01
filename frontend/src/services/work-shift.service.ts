import apiClient from '@/lib/axios';

export type ShiftDisplayStatus =
  | 'UPCOMING'
  | 'NOT_CHECKED_IN'
  | 'IN_PROGRESS'
  | 'FORGOT_OUT'
  | 'COMPLETED'
  | 'ABSENT'
  | 'CANCELLED';

export interface ShiftTemplate {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
}

export interface WorkShift {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  clockInAt: string | null;
  clockOutAt: string | null;
  note: string | null;
  templateId: string | null;
  staffId: string;
  branchId: string | null;
  staff: { id: string; fullName: string; jobTitle: string | null };
  branch: { id: string; name: string } | null;
  displayStatus: ShiftDisplayStatus;
  plannedMinutes: number;
  workedMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  canClockIn: boolean;
  canClockOut: boolean;
}

export interface ShiftStaffOption {
  id: string;
  fullName: string;
  jobTitle: string | null;
  branchId: string | null;
  branch: { id: string; name: string } | null;
}

export interface ShiftSummaryRow {
  staffId: string;
  fullName: string;
  jobTitle: string | null;
  shifts: number;
  plannedMinutes: number;
  workedMinutes: number;
  lateCount: number;
  lateMinutes: number;
  earlyLeaveCount: number;
  absentCount: number;
  forgotOutCount: number;
}

export interface BulkShiftPayload {
  staffIds: string[];
  slots: Array<{ startAt: string; endAt: string }>;
  title: string;
  templateId?: string;
  branchId?: string | null;
  note?: string;
}

export interface BulkShiftResult {
  message: string;
  created: number;
  skipped: Array<{ staffName: string; startAt: string; reason: string }>;
}

export const workShiftApi = {
  list: async (from: Date, to: Date, staffId?: string) => {
    const res = await apiClient.get<{ isOwner: boolean; items: WorkShift[] }>('/work-shifts', {
      params: { from: from.toISOString(), to: to.toISOString(), ...(staffId ? { staffId } : {}) },
    });
    return res.data;
  },
  summary: async (from: Date, to: Date) => {
    const res = await apiClient.get<ShiftSummaryRow[]>('/work-shifts/summary', {
      params: { from: from.toISOString(), to: to.toISOString() },
    });
    return res.data;
  },
  myCurrent: async () => {
    const res = await apiClient.get<{ active: WorkShift | null; next: WorkShift | null }>(
      '/work-shifts/me/current',
    );
    return res.data;
  },
  staffOptions: async () => {
    const res = await apiClient.get<ShiftStaffOption[]>('/work-shifts/staff-options');
    return res.data;
  },
  templates: async () => {
    const res = await apiClient.get<ShiftTemplate[]>('/work-shifts/templates');
    return res.data;
  },
  createTemplate: async (payload: { name: string; startTime: string; endTime: string }) => {
    const res = await apiClient.post<ShiftTemplate>('/work-shifts/templates', payload);
    return res.data;
  },
  updateTemplate: async (id: string, payload: Partial<Omit<ShiftTemplate, 'id'>>) => {
    const res = await apiClient.patch<ShiftTemplate>(`/work-shifts/templates/${id}`, payload);
    return res.data;
  },
  deleteTemplate: async (id: string) => {
    const res = await apiClient.delete<{ message: string }>(`/work-shifts/templates/${id}`);
    return res.data;
  },
  bulkCreate: async (payload: BulkShiftPayload) => {
    const res = await apiClient.post<BulkShiftResult>('/work-shifts/bulk', payload);
    return res.data;
  },
  update: async (
    id: string,
    payload: { title?: string; startAt?: string; endAt?: string; note?: string | null },
  ) => {
    const res = await apiClient.patch<WorkShift>(`/work-shifts/${id}`, payload);
    return res.data;
  },
  cancel: async (id: string) => {
    const res = await apiClient.post<WorkShift>(`/work-shifts/${id}/cancel`);
    return res.data;
  },
  remove: async (id: string) => {
    const res = await apiClient.delete<{ message: string }>(`/work-shifts/${id}`);
    return res.data;
  },
  adjust: async (
    id: string,
    payload: { clockInAt?: string | null; clockOutAt?: string | null; reason: string },
  ) => {
    const res = await apiClient.post<WorkShift>(`/work-shifts/${id}/adjust`, payload);
    return res.data;
  },
  clockIn: async (id: string) => {
    const res = await apiClient.post<WorkShift>(`/work-shifts/${id}/clock-in`);
    return res.data;
  },
  clockOut: async (id: string) => {
    const res = await apiClient.post<WorkShift>(`/work-shifts/${id}/clock-out`);
    return res.data;
  },
};
