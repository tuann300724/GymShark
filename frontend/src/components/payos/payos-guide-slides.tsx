'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  Landmark,
  Maximize2,
  Minimize2,
  MousePointer2,
  Plus,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Upload,
  Wallet,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/* ------------------------------------------------------------------ */
/* Khung minh hoạ dùng chung                                           */
/* ------------------------------------------------------------------ */

function Browser({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
      <div className="flex items-center gap-2 border-b border-line bg-ink px-3 py-2">
        <span className="flex gap-1">
          <span className="size-2 rounded-full bg-danger/70" />
          <span className="size-2 rounded-full bg-muted/50" />
          <span className="size-2 rounded-full bg-neon/70" />
        </span>
        <span className="ml-1 flex-1 truncate rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-[10px] text-muted">
          {url}
        </span>
      </div>
      <div className="relative min-h-0 flex-1 p-4">{children}</div>
    </div>
  );
}

/** Con trỏ chuột "đang bấm" + vòng sóng — chỉ chỗ cần thao tác */
function Pointer({ className }: { className?: string }) {
  return (
    <span className={cn('pointer-events-none absolute z-10', className)} aria-hidden>
      <span className="absolute -left-2 -top-2 size-6 animate-ping rounded-full bg-neon/40 motion-reduce:animate-none" />
      <MousePointer2 className="relative size-5 fill-chalk text-ink drop-shadow" />
    </span>
  );
}

function Field({ label, value, active }: { label: string; value: string; active?: boolean }) {
  return (
    <div>
      <p className="mb-1 text-[9px] font-semibold uppercase tracking-wider text-muted">{label}</p>
      <div
        className={cn(
          'truncate rounded-md border bg-ink px-2 py-1.5 text-[11px] text-chalk',
          active ? 'border-neon ring-2 ring-neon/30' : 'border-line',
        )}
      >
        {value}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Minh hoạ từng bước                                                  */
/* ------------------------------------------------------------------ */

function ArtRegister() {
  return (
    <Browser url="https://my.payos.vn/register">
      <div className="mx-auto flex h-full max-w-[260px] flex-col justify-center gap-2.5">
        <p className="text-center font-display text-lg font-bold uppercase text-chalk">Đăng ký</p>
        <Field label="Email hoặc số điện thoại" value="chuphonggym@gmail.com" active />
        <Field label="Mật khẩu" value="••••••••••" />
        <p className="text-[9px] font-semibold uppercase tracking-wider text-muted">Mã OTP</p>
        <div className="flex justify-between gap-1.5">
          {['4', '8', '1', '9', '2', '7'].map((d, i) => (
            <span
              key={i}
              className="flex size-8 items-center justify-center rounded-md border border-neon/40 bg-ink font-mono text-sm font-bold text-neon"
            >
              {d}
            </span>
          ))}
        </div>
        <div className="relative mt-1 rounded-md bg-neon py-1.5 text-center text-xs font-bold text-ink">
          Xác thực &amp; tạo tài khoản
          <Pointer className="right-6 top-3" />
        </div>
      </div>
    </Browser>
  );
}

function ArtOrganization() {
  return (
    <Browser url="https://my.payos.vn/organizations/new">
      <div className="grid h-full grid-cols-[1.1fr_1fr] gap-3">
        <div className="space-y-2">
          <p className="text-xs font-bold text-chalk">Loại tổ chức</p>
          {['Doanh nghiệp', 'Hộ kinh doanh', 'Cá nhân'].map((t, i) => (
            <div
              key={t}
              className={cn(
                'relative flex items-center gap-2 rounded-md border px-2 py-1.5 text-[11px]',
                i === 1 ? 'border-neon bg-neon/10 text-chalk' : 'border-line text-muted',
              )}
            >
              <span
                className={cn(
                  'flex size-3 items-center justify-center rounded-full border',
                  i === 1 ? 'border-neon' : 'border-line',
                )}
              >
                {i === 1 && <span className="size-1.5 rounded-full bg-neon" />}
              </span>
              <Building2 className="size-3" /> {t}
              {i === 1 && <Pointer className="right-3 top-2" />}
            </div>
          ))}
          <Field label="Tên tổ chức" value="Phòng Gym Hoà Bình" />
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-xs font-bold text-chalk">Giấy tờ xác thực</p>
          {['CCCD mặt trước', 'CCCD mặt sau', 'Giấy phép KD (nếu có)'].map((t, i) => (
            <div
              key={t}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-dashed border-line text-[10px] text-muted"
            >
              {i < 2 ? <Check className="size-3.5 text-neon" /> : <Upload className="size-3.5" />}
              {t}
            </div>
          ))}
        </div>
      </div>
    </Browser>
  );
}

function ArtBank() {
  return (
    <Browser url="https://my.payos.vn/banks">
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 rounded-lg border border-line bg-ink px-3 py-2.5 text-xs font-bold text-chalk">
          <span className="rounded-full bg-chalk px-2 py-0.5 text-[10px] font-black text-ink">
            MB
          </span>
          NGÂN HÀNG TMCP QUÂN ĐỘI
        </div>
        <div className="grid grid-cols-[1.4fr_1fr_auto] items-center gap-2 rounded-md border border-line px-3 py-2 text-[11px]">
          <div>
            <p className="font-semibold text-chalk">NGUYEN VAN A</p>
            <p className="font-mono text-muted">0123 4567 89</p>
          </div>
          <span className="w-fit rounded-full border border-line px-2 py-0.5 text-[9px] text-muted">
            VietQR
          </span>
          <span className="rounded-full bg-neon/15 px-2 py-0.5 text-[10px] font-semibold text-neon">
            Đã liên kết
          </span>
        </div>
        <div className="relative flex items-center justify-center gap-1.5 rounded-md border border-dashed border-neon/50 py-2 text-[11px] font-semibold text-neon">
          <Plus className="size-3.5" /> Liên kết tài khoản ngân hàng
          <Pointer className="right-16 top-3" />
        </div>
        <p className="text-center text-[10px] text-muted">
          Chọn ngân hàng → nhập số tài khoản → xác thực OTP từ app ngân hàng
        </p>
      </div>
    </Browser>
  );
}

function ArtChannel() {
  return (
    <Browser url="https://my.payos.vn/payment-channels">
      <div className="grid h-full grid-cols-[92px_1fr] gap-3">
        <div className="space-y-1 text-[10px]">
          {['Tổng quan', 'Ngân hàng', 'Giao dịch', 'Kênh thanh toán', 'Thiết lập'].map((m) => (
            <div
              key={m}
              className={cn(
                'rounded px-1.5 py-1',
                m === 'Kênh thanh toán' ? 'bg-neon font-semibold text-ink' : 'text-muted',
              )}
            >
              {m}
            </div>
          ))}
        </div>
        <div className="space-y-2 rounded-lg border border-line bg-ink p-3">
          <p className="text-xs font-bold text-chalk">Tạo kênh thanh toán</p>
          <Field label="Tên kênh" value="Phòng Gym Hoà Bình" active />
          <Field label="Tài khoản nhận tiền" value="MB · 0123 4567 89" />
          <Field label="Webhook URL (có thể để trống)" value="" />
          <div className="relative rounded-md bg-neon py-1.5 text-center text-[11px] font-bold text-ink">
            Tạo kênh
            <Pointer className="right-8 top-3" />
          </div>
        </div>
      </div>
    </Browser>
  );
}

function ArtKeys() {
  const rows = [
    ['Client ID', '1a2b3c4d-5e6f-…-9z'],
    ['API Key', '7f8e9d0c-1b2a-…-3x'],
    ['Checksum Key', '9a8b7c6d5e4f3…2a1b'],
  ];
  return (
    <Browser url="https://my.payos.vn/payment-channels/phong-gym-hoa-binh">
      <div className="space-y-2">
        <p className="text-xs font-bold text-chalk">Thông tin tích hợp</p>
        {rows.map(([k, v], i) => (
          <div
            key={k}
            className="relative grid grid-cols-[90px_1fr_auto] items-center gap-2 rounded-md border border-line bg-ink px-2.5 py-2 text-[11px]"
          >
            <span className="font-semibold text-chalk">{k}</span>
            <span className="truncate font-mono text-muted">{v}</span>
            <span className="flex items-center gap-1 rounded border border-neon/40 px-1.5 py-0.5 text-[10px] text-neon">
              <Copy className="size-3" /> Sao chép
            </span>
            {i === 0 && <Pointer className="right-3 top-4" />}
          </div>
        ))}
        <p className="flex items-center gap-1 text-[10px] text-muted">
          <ShieldCheck className="size-3 text-neon" /> Không gửi các khoá này qua tin nhắn / email.
        </p>
      </div>
    </Browser>
  );
}

function ArtPaste() {
  return (
    <Browser url="gymmaster / Tài chính / Thanh toán payOS">
      <div className="grid h-full grid-cols-[1fr_1fr] gap-3">
        <div className="space-y-2 rounded-lg border border-line bg-ink p-3">
          <p className="text-xs font-bold text-chalk">Nhập khoá payOS</p>
          <Field label="Client ID" value="1a2b3c4d-5e6f-…" />
          <Field label="API Key" value="••••••••••••" />
          <Field label="Checksum Key" value="••••••••••••" active />
          <div className="relative rounded-md bg-neon py-1.5 text-center text-[11px] font-bold text-ink">
            Kiểm tra &amp; lưu kết nối
            <Pointer className="right-6 top-3" />
          </div>
        </div>
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-neon/40 bg-neon/5 p-3 text-center">
          <span className="flex size-11 items-center justify-center rounded-full bg-neon text-ink">
            <Check className="size-6" strokeWidth={3} />
          </span>
          <p className="text-sm font-bold text-chalk">Đã kết nối payOS</p>
          <p className="text-[10px] text-muted">
            Hệ thống tạo thử QR 2.000 VND rồi huỷ ngay để kiểm tra khoá — không trừ tiền.
          </p>
        </div>
      </div>
    </Browser>
  );
}

function ArtTest() {
  return (
    <div className="grid h-full grid-cols-[1fr_auto_1fr] items-center gap-3">
      <div className="flex h-full flex-col justify-center rounded-xl border border-line bg-surface p-3 shadow-2xl">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
          Quầy bán nước
        </p>
        <div className="mx-auto grid size-24 grid-cols-6 gap-px rounded-md bg-chalk p-1.5">
          {Array.from({ length: 36 }).map((_, i) => (
            <span
              key={i}
              className={cn('rounded-[1px]', (i * 7 + (i % 5)) % 3 === 0 ? 'bg-ink' : 'bg-chalk')}
            />
          ))}
        </div>
        <p className="mt-2 text-center text-[11px] font-semibold text-chalk">
          QR payOS · 15.000 VND
        </p>
        <p className="text-center text-[10px] text-muted">payOS · tự xác nhận</p>
      </div>
      <div className="flex flex-col items-center gap-1 text-neon">
        <ScanLine className="size-6" />
        <ChevronRight className="size-4" />
      </div>
      <div className="mx-auto flex h-full w-36 flex-col items-center justify-center gap-2 rounded-[22px] border-4 border-line bg-ink p-3 text-center">
        <Smartphone className="size-4 text-muted" />
        <span className="flex size-10 items-center justify-center rounded-full bg-neon text-ink">
          <Check className="size-6" strokeWidth={3} />
        </span>
        <p className="text-xs font-bold text-chalk">Thanh toán thành công</p>
        <p className="text-[10px] text-muted">Hoá đơn được ghi nhận tự động sau vài giây</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Nội dung slide                                                      */
/* ------------------------------------------------------------------ */

interface Slide {
  title: string;
  points: React.ReactNode[];
  art: React.ReactNode;
  icon: React.ElementType;
}

function buildSlides(receiver: string): Slide[] {
  return [
    {
      title: 'Đăng ký tài khoản payOS',
      icon: Wallet,
      art: <ArtRegister />,
      points: [
        <>
          Mở <b className="text-chalk">my.payos.vn</b> → chọn <b className="text-chalk">Đăng ký</b>.
        </>,
        'Dùng email hoặc số điện thoại của chủ phòng gym.',
        'Nhập mã OTP gửi về để kích hoạt tài khoản.',
      ],
    },
    {
      title: 'Tạo tổ chức & xác thực',
      icon: Building2,
      art: <ArtOrganization />,
      points: [
        `Tạo tổ chức đứng tên nhận tiền cho ${receiver}: doanh nghiệp, hộ kinh doanh hoặc cá nhân.`,
        'Tải giấy tờ theo yêu cầu (thường là CCCD, giấy phép kinh doanh nếu có).',
        'Chờ payOS duyệt — tài khoản hiện nhãn “Đã xác thực”.',
      ],
    },
    {
      title: 'Liên kết tài khoản ngân hàng',
      icon: Landmark,
      art: <ArtBank />,
      points: [
        <>
          Vào mục <b className="text-chalk">Ngân hàng</b> → Liên kết tài khoản.
        </>,
        'Chọn ngân hàng payOS hỗ trợ, nhập số tài khoản chính chủ của tổ chức.',
        'Xác thực OTP trên app ngân hàng → trạng thái “Đã liên kết”.',
      ],
    },
    {
      title: 'Tạo kênh thanh toán',
      icon: Plus,
      art: <ArtChannel />,
      points: [
        <>
          Vào <b className="text-chalk">Kênh thanh toán</b> → <b className="text-chalk">Tạo kênh</b>
          .
        </>,
        'Đặt tên dễ nhận biết (vd tên phòng gym), chọn tài khoản vừa liên kết.',
        'Ô Webhook có thể để trống — Gym Master tự đăng ký sau.',
      ],
    },
    {
      title: 'Sao chép 3 khoá tích hợp',
      icon: Copy,
      art: <ArtKeys />,
      points: [
        'Mở kênh vừa tạo → phần thông tin tích hợp.',
        <>
          Sao chép <b className="text-chalk">Client ID</b>, <b className="text-chalk">API Key</b>,{' '}
          <b className="text-chalk">Checksum Key</b>.
        </>,
        'Giữ bí mật — ai có khoá có thể tạo mã thu tiền thay bạn.',
      ],
    },
    {
      title: 'Dán khoá vào Gym Master',
      icon: Eye,
      art: <ArtPaste />,
      points: [
        <>
          Tại trang này, dán 3 khoá vào ô <b className="text-chalk">Nhập khoá payOS</b>.
        </>,
        <>
          Bấm <b className="text-chalk">Kiểm tra &amp; lưu kết nối</b> → thấy “Đã kết nối payOS”.
        </>,
        'Báo “chưa đăng ký webhook” khi chạy nội bộ là bình thường — hệ thống tự hỏi payOS mỗi 10 giây.',
      ],
    },
    {
      title: 'Thử một giao dịch',
      icon: ScanLine,
      art: <ArtTest />,
      points: [
        'Bán 1 chai nước (hoặc tạo hoá đơn) bằng phương thức Chuyển khoản.',
        'Khách quét QR bằng app ngân hàng, giữ nguyên số tiền và nội dung.',
        'Vài giây sau màn hình báo “Thanh toán thành công” — hoá đơn tự ghi nhận.',
      ],
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Trình chiếu                                                         */
/* ------------------------------------------------------------------ */

const STAGE_W = 600;
const STAGE_H = 340;

/** Vẽ minh hoạ trên khung cố định 600×340 rồi phóng to/thu nhỏ vừa khung chứa (giống slide). */
function ScaledStage({ children }: { children: React.ReactNode }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const fit = () =>
      setScale(Math.min(box.clientWidth / STAGE_W, box.clientHeight / STAGE_H) || 1);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={boxRef} className="absolute inset-0 flex items-center justify-center">
      <div
        className="shrink-0 p-4"
        style={{ width: STAGE_W, height: STAGE_H, transform: `scale(${scale})` }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Hướng dẫn kết nối payOS dạng slide có hình minh hoạ.
 * ←/→ chuyển slide, nút "Trình chiếu" mở toàn màn hình để hướng dẫn trực tiếp cho doanh nghiệp.
 */
export function PayosGuideSlides({ receiver }: { receiver: string }) {
  const slides = buildSlides(receiver);
  const [index, setIndex] = useState(0);
  const [nativeFull, setNativeFull] = useState(false);
  /** Trình duyệt chặn Fullscreen API (vd khung nhúng) → phủ kín cửa sổ bằng CSS */
  const [overlay, setOverlay] = useState(false);
  const fullscreen = nativeFull || overlay;
  const rootRef = useRef<HTMLDivElement>(null);
  const slide = slides[index];
  const total = slides.length;

  const go = useCallback((next: number) => setIndex(() => (next + total) % total), [total]);

  useEffect(() => {
    const onChange = () => setNativeFull(document.fullscreenElement === rootRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = async () => {
    if (overlay) return setOverlay(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (rootRef.current?.requestFullscreen) await rootRef.current.requestFullscreen();
      else setOverlay(true);
    } catch {
      setOverlay(true);
    }
  };

  // ← / → chuyển bước, Esc thoát chế độ phủ màn hình
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const root = rootRef.current;
      if (!root) return;
      if (e.key === 'Escape' && overlay) return setOverlay(false);
      const inside =
        overlay || document.fullscreenElement === root || root.contains(document.activeElement);
      if (!inside) return;
      if (e.key === 'ArrowRight') setIndex((i) => (i + 1) % total);
      else if (e.key === 'ArrowLeft') setIndex((i) => (i - 1 + total) % total);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total, overlay]);

  const Icon = slide.icon;

  return (
    <div
      ref={rootRef}
      role="region"
      aria-roledescription="trình chiếu"
      aria-label="Hướng dẫn kết nối payOS"
      className={cn(
        'flex flex-col rounded-2xl',
        fullscreen && 'h-screen justify-center overflow-y-auto bg-ink p-6 sm:p-10',
        overlay && 'fixed inset-0 z-[100] rounded-none',
      )}
    >
      <div className={cn('mx-auto w-full', fullscreen && 'max-w-6xl')}>
        {/* Hình minh hoạ */}
        <div
          className={cn(
            'relative overflow-hidden rounded-xl border border-line bg-ink',
            fullscreen ? 'mx-auto aspect-[16/9] max-h-[62vh]' : 'aspect-[16/10]',
          )}
        >
          <div
            className="pointer-events-none absolute inset-0 opacity-60"
            style={{
              background:
                'radial-gradient(circle at 20% 0%, rgb(var(--neon) / 0.10), transparent 55%)',
            }}
          />
          <ScaledStage>
            <div key={index} className="h-full animate-fade-in motion-reduce:animate-none">
              {slide.art}
            </div>
          </ScaledStage>
          <span className="absolute left-3 top-3 rounded-full border border-neon/40 bg-ink/90 px-2.5 py-0.5 font-display text-xs font-bold text-neon">
            Bước {index + 1}/{total}
          </span>
        </div>

        {/* Nội dung */}
        <div className={cn('mt-4 flex items-start gap-3', fullscreen && 'mt-6')}>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-neon/40 bg-neon/10 text-neon">
            <Icon className="size-5" />
          </span>
          <div className="min-w-0">
            <p
              className={cn(
                'font-display font-bold uppercase tracking-tight text-chalk',
                fullscreen ? 'text-3xl' : 'text-lg',
              )}
            >
              {slide.title}
            </p>
            <ul
              className={cn(
                'mt-1.5 space-y-1 text-muted',
                fullscreen ? 'text-base leading-relaxed' : 'text-xs leading-relaxed',
              )}
            >
              {slide.points.map((pt, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-[0.45em] size-1.5 shrink-0 rounded-full bg-neon" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Điều khiển */}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => go(index - 1)}
            aria-label="Bước trước"
            className="flex size-9 items-center justify-center rounded-full border border-line text-chalk transition-colors hover:border-neon/60 hover:text-neon"
          >
            <ChevronLeft className="size-4" />
          </button>
          <div className="flex flex-1 items-center justify-center gap-1.5">
            {slides.map((s, i) => (
              <button
                key={s.title}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Bước ${i + 1}: ${s.title}`}
                aria-current={i === index ? 'step' : undefined}
                className={cn(
                  'h-1.5 rounded-full transition-all',
                  i === index ? 'w-7 bg-neon' : 'w-2.5 bg-line hover:bg-muted',
                )}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => go(index + 1)}
            aria-label="Bước tiếp"
            className="flex size-9 items-center justify-center rounded-full bg-neon text-ink transition-colors hover:bg-neon-hover"
          >
            <ChevronRight className="size-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-semibold text-chalk transition-colors hover:border-neon/60"
          >
            {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            {fullscreen ? 'Thoát' : 'Trình chiếu'}
          </button>
        </div>
      </div>
    </div>
  );
}
