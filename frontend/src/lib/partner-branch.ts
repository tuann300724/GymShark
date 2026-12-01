/**
 * Cơ sở đối tác đang chọn ở header khu /partner. Lưu localStorage và gửi kèm mọi request
 * qua header `X-Branch-Id` (lib/axios.ts) — backend tự lọc danh sách / ghi nhận cơ sở.
 * Rỗng = "Tất cả cơ sở". Nhân viên được gắn cơ sở thì backend luôn khoá vào cơ sở của họ.
 */
const STORAGE_KEY = 'gym_partner_branch';
export const PARTNER_BRANCH_EVENT = 'gym:partner-branch';

export function getSelectedBranchId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(STORAGE_KEY) || null;
}

export function setSelectedBranchId(branchId: string | null) {
  if (typeof window === 'undefined') return;
  if (branchId) localStorage.setItem(STORAGE_KEY, branchId);
  else localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new CustomEvent(PARTNER_BRANCH_EVENT, { detail: branchId }));
}
