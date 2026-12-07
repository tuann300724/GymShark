'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Layers, MousePointer2, ScanFace, Users } from 'lucide-react';
import { publicApi } from '@/services/package.service';
import { StaggerGroup, StaggerItem } from '@/components/ui/motion';
import { Reveal } from './reveal';
import { VietnamMap3D } from './vietnam-map-3d';
import { CountUp } from './effects';

const FEATURES = [
  {
    icon: Layers,
    title: 'Một thẻ — nhiều phòng tập',
    desc: 'Mua gói theo hạng, tập ở bất kỳ phòng đối tác nào cùng hạng hoặc thấp hơn trong mạng lưới.',
  },
  {
    icon: ScanFace,
    title: 'Check-in bằng khuôn mặt',
    desc: 'Đến phòng nào cũng chỉ cần quét mặt tại quầy — không thẻ cứng, không mã QR.',
  },
  {
    icon: Building2,
    title: 'Phòng tập được thẩm định',
    desc: 'Mỗi phòng đối tác được Gym Master đánh giá cơ sở vật chất và xếp hạng Standard / Plus / Premium.',
  },
];

/**
 * Thành phố của cơ sở để gom nhãn trên bản đồ:
 * "…, Thành phố Biên Hòa, Tỉnh Đồng Nai" → "Biên Hòa" (tỉnh → lấy thành phố thuộc tỉnh);
 * "…, Quận 1, Thành phố Hồ Chí Minh" → "TP. Hồ Chí Minh" (thành phố trực thuộc TW).
 */
function cityOf(address?: string | null): string | null {
  const parts = (address ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && !/^\d+$/.test(s) && !/^việt nam$/i.test(s));
  const last = parts[parts.length - 1];
  if (!last) return null;
  const strip = (s: string) => s.replace(/^(thành phố|tp\.?|thị xã|tỉnh)\s+/i, '').trim();
  if (/^tỉnh\s+/i.test(last)) {
    const prev = parts[parts.length - 2];
    return prev && /^(thành phố|tp\.?|thị xã)\s+/i.test(prev) ? strip(prev) : strip(last);
  }
  const city = strip(last);
  return city === 'Hồ Chí Minh' ? 'TP. Hồ Chí Minh' : city;
}

/** Bản đồ các cơ sở trong mạng lưới, kèm giá trị cốt lõi */
export function NetworkMap() {
  const { data: homeStats } = useQuery({
    queryKey: ['public-home-stats'],
    queryFn: publicApi.getHomeStats,
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });
  const { data: branches = [] } = useQuery({
    queryKey: ['public-branches'],
    queryFn: publicApi.getBranches,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const pinned = branches
    .filter((b) => b.latitude != null && b.longitude != null)
    .map((b) => ({
      name: b.name,
      latitude: b.latitude!,
      longitude: b.longitude!,
      area: cityOf(b.address),
    }));

  return (
    <section className="pt-20 lg:pt-24">
      <div className="container-x grid items-center gap-10 lg:grid-cols-2 xl:grid-cols-[1fr_580px] lg:gap-14">
        <div>
          <Reveal>
            <p className="meta-label">Mạng lưới cơ sở</p>
            <h2 className="section-title mt-2">Phòng tập trên khắp cả nước</h2>
          </Reveal>
          <StaggerGroup className="mt-8 grid gap-6">
            {FEATURES.map((f) => (
              <StaggerItem key={f.title}>
                <div className="flex gap-3.5">
                  <f.icon className="mt-0.5 size-5 shrink-0 text-neon" />
                  <div>
                    <h3 className="text-sm font-bold text-chalk">{f.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{f.desc}</p>
                  </div>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>

        {/* ===== Bản đồ Việt Nam 3D — vị trí cơ sở trong mạng lưới ===== */}
        <Reveal delay={140} className="relative">
          <div className="relative aspect-square max-h-[580px] overflow-hidden rounded-2xl border border-line bg-ink">
            <VietnamMap3D
              branches={pinned}
              className="absolute inset-0 size-full cursor-grab active:cursor-grabbing"
            />
            <span className="pointer-events-none absolute bottom-4 right-4 hidden items-center gap-1.5 text-[11px] text-muted sm:flex">
              <MousePointer2 className="size-3.5" /> Kéo để xoay
            </span>
          </div>

          {/* Thẻ nổi: số cơ sở */}
          <div
            data-map-avoid
            className="absolute -bottom-4 left-4 flex items-center gap-3 rounded-xl border border-line bg-surface/95 px-4 py-3 shadow-2xl backdrop-blur-sm lg:-left-6"
          >
            <span className="flex size-10 items-center justify-center rounded-sm border border-neon/25 bg-neon/10 text-neon">
              <Building2 size={18} />
            </span>
            <span>
              <span className="block font-display text-xl font-bold leading-none text-chalk">
                {branches.length ? (
                  <>
                    <CountUp value={branches.length} /> cơ sở
                  </>
                ) : (
                  'Đang mở rộng'
                )}
              </span>
              <span className="mt-1 block text-[11px] uppercase tracking-wider text-muted">
                Trong mạng lưới Gym Master
              </span>
            </span>
          </div>
          {(homeStats?.totalCheckIns ?? 0) > 0 && (
            <div
              data-map-avoid
              className="absolute right-4 top-4 hidden items-center gap-2 rounded-full border border-line bg-surface/95 px-3 py-1.5 text-[11px] font-semibold text-chalk backdrop-blur-sm sm:flex"
            >
              <Users className="size-3.5 text-neon" />
              <CountUp value={homeStats?.totalCheckIns ?? 0} /> lượt check-in
            </div>
          )}
        </Reveal>
      </div>
    </section>
  );
}
