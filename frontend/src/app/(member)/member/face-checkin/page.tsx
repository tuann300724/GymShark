import { redirect } from 'next/navigation';

/** Đường dẫn cũ — quét khuôn mặt giờ nằm trong trang check-in (cần mã tại quầy) */
export default function FaceCheckinPage() {
  redirect('/member/checkin');
}
