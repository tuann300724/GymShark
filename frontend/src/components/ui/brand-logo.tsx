import Image from 'next/image';

import { cn } from '@/lib/utils';

interface BrandLogoProps {
  /** Kích thước hiển thị (px) — logo là hình vuông. */
  size?: number;
  className?: string;
  priority?: boolean;
}

/** Logo hình GymMaster (cá mập + tạ) — nguồn `public/images/gymmaster-logo.png`. */
export function BrandLogo({ size = 40, className, priority }: BrandLogoProps) {
  return (
    <Image
      src="/images/gymmaster-logo.png"
      alt="Logo GymMaster"
      width={size}
      height={size}
      priority={priority}
      className={cn('shrink-0 select-none', className)}
    />
  );
}
