import type { MemberMe } from '@/services/types';

/**
 * Nhãn phân loại hội viên (giống nhãn "CHỦ ĐỐI TÁC · Gym Cộng đồng Premium" bên đối tác):
 * - Cộng đồng: "THÀNH VIÊN CỘNG ĐỒNG" (không kèm tên gói)
 * - Phòng gym đối tác: "HỘI VIÊN PHÒNG GYM · <tên phòng gym> · <cơ sở>"
 */
export function getMemberAffiliation(me?: MemberMe | null): {
  kind: 'TRAINER' | 'COMMUNITY' | 'GYM' | 'MEMBER';
  label: string;
  tag: string | null;
} {
  if (me?.isTrainer) return { kind: 'TRAINER', label: 'HUẤN LUYỆN VIÊN', tag: null };
  const aff = me?.affiliation;
  if (aff?.type === 'COMMUNITY') {
    return { kind: 'COMMUNITY', label: 'THÀNH VIÊN CỘNG ĐỒNG', tag: null };
  }
  if (aff?.type === 'GYM') {
    const tag = [aff.gymName, aff.branchName].filter(Boolean).join(' · ');
    return { kind: 'GYM', label: 'HỘI VIÊN PHÒNG GYM', tag: tag || null };
  }
  return { kind: 'MEMBER', label: 'HỘI VIÊN', tag: null };
}
