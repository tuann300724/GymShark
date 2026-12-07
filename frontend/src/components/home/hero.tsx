'use client';

import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, MapPin } from 'lucide-react';
import { publicApi } from '@/services/package.service';
import { Reveal } from './reveal';
import { CountUp } from './effects';

export function Hero() {
  const sectionRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    // React không ghi thuộc tính muted vào HTML → trình duyệt có thể chặn tự phát
    video.muted = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) video.pause();
    else video.play().catch(() => {});
  }, []);

  const { data: homeStats } = useQuery({
    queryKey: ['public-home-stats'],
    queryFn: publicApi.getHomeStats,
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  // Ánh sáng mờ bám theo chuột (CSS variables, không re-render)
  const onPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const el = sectionRef.current;
    if (!el || event.pointerType !== 'mouse') return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    el.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };

  return (
    // Class dark: chữ nằm trên video tối nên banner luôn dùng bảng màu tối, kể cả giao diện sáng
    <section
      ref={sectionRef}
      onPointerMove={onPointerMove}
      className="dark relative isolate overflow-hidden bg-ink"
    >
      <video
        ref={videoRef}
        src="/videos/hero.mp4"
        autoPlay
        muted
        loop
        playsInline
        aria-hidden
        tabIndex={-1}
        className="pointer-events-none absolute inset-0 -z-10 size-full object-cover lg:left-auto lg:right-0 lg:w-4/5"
      />
      {/* Lớp phủ tối để chữ dễ đọc: đậm bên trái, nhạt dần sang phải */}
      <div
        className="absolute inset-0 -z-10 bg-ink/70 lg:bg-transparent lg:bg-gradient-to-r lg:from-ink lg:from-20% lg:via-ink/75 lg:via-[46%] lg:to-transparent lg:to-70%"
        aria-hidden
      />
      {/* Đáy video đen dần để hoà vào phần bên dưới */}
      <div
        className="absolute inset-x-0 bottom-0 -z-10 h-1/2 bg-gradient-to-t from-ink via-ink/60 to-transparent"
        aria-hidden
      />
      <div className="hero-spotlight pointer-events-none absolute inset-0" aria-hidden />
      <div className="container-x relative flex items-center py-16 lg:min-h-[min(calc(100svh-5rem),52rem)] lg:py-20">
        {/* ===== Nội dung ===== */}
        <div>
          <Reveal>
            <div className="flex items-center gap-3">
              <span className="relative flex size-2" aria-hidden>
                <span className="absolute inline-flex size-full rounded-full bg-neon opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex size-2 rounded-full bg-neon" />
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-neon">
                Mạng lưới phòng gym liên kết
              </span>
            </div>
          </Reveal>

          <Reveal delay={80}>
            {/* leading > 1 để dấu tiếng Việt (Ộ, Ả, Ớ…) không đè lên dòng trên/dưới */}
            <h1 className="mt-6 font-display text-[clamp(3rem,8vw,5.5rem)] font-extrabold uppercase leading-[1.04] tracking-tight text-chalk">
              Một thẻ tập.
              <br />
              <span className="text-neon">Cả mạng lưới.</span>
            </h1>
          </Reveal>

          <Reveal delay={160}>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-chalk/80 sm:text-lg">
              Gym Master kết nối các phòng gym đối tác thành một mạng lưới chung: hội viên mua một
              gói, tập ở nhiều phòng gần nhà, gần chỗ làm; chủ phòng gym có sẵn công cụ quản lý hội
              viên, gói tập, check-in và doanh thu.
            </p>
          </Reveal>

          <Reveal delay={240}>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/packages"
                className="group inline-flex h-12 items-center justify-center gap-2.5 rounded-sm bg-neon px-6 text-[15px] font-bold text-ink shadow-[0_0_28px_-10px_rgba(183,255,0,0.55)] transition-all hover:bg-neon-hover hover:shadow-[0_0_36px_-8px_rgba(183,255,0,0.7)] active:translate-y-px"
              >
                <MapPin className="size-4 transition-transform group-hover:-translate-y-0.5" />
                Tìm phòng tập gần bạn
              </Link>
              <Link
                href="/partner/register"
                className="group inline-flex h-12 items-center justify-center gap-2.5 rounded-sm border border-chalk/30 bg-ink/40 px-6 text-[15px] font-semibold text-chalk transition-colors hover:border-neon/60 hover:text-neon active:translate-y-px"
              >
                Đưa phòng gym vào mạng lưới
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </Link>
            </div>
          </Reveal>

          <Reveal delay={300}>
            <dl className="mt-10 grid max-w-lg grid-cols-3 divide-x divide-chalk/20 border-y border-chalk/20">
              {[
                { label: 'Phòng đối tác', value: homeStats?.totalPartners ?? 0 },
                { label: 'Cơ sở đang mở', value: homeStats?.totalBranches ?? 0 },
                { label: 'Hội viên', value: homeStats?.totalMembers ?? 0 },
              ].map((s) => (
                <div key={s.label} className="p-4 first:pl-0">
                  <dt className="text-[10px] font-semibold uppercase tracking-[0.16em] text-chalk/70">
                    {s.label}
                  </dt>
                  <dd className="mt-1.5 font-display text-3xl font-bold leading-none text-chalk">
                    <CountUp value={s.value} />
                  </dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
