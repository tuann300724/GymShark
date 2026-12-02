'use client';

import { PayosSettings } from '@/components/payos/payos-settings';

/** ADMIN: kết nối payOS cho tài khoản nhận tiền của Gym Master */
export default function AdminPayosPage() {
  return <PayosSettings area="system" />;
}
