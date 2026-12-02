'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogIn, LogOut, Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { getStoredUser } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { workShiftApi, type WorkShift } from '@/services/work-shift.service';
import { useIsPartnerArea } from '@/components/partner/branch-scope';
import { fmtMinutes, fmtTime } from './shift-meta';

const CLOCK_IN_EARLY_MIN = 30;

/** Đồng hồ tick mỗi 30s — để nút "Vào ca" tự sáng khi tới giờ (không gọi API) */
function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function canClockInAt(shift: WorkShift, now: number) {
  const start = new Date(shift.startAt).getTime();
  const end = new Date(shift.endAt).getTime();
  return shift.status === 'SCHEDULED' && now >= start - CLOCK_IN_EARLY_MIN * 60_000 && now <= end;
}

function errorMessage(err: unknown, fallback: string) {
  const message = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  if (Array.isArray(message)) return message.join(', ');
  return typeof message === 'string' ? message : fallback;
}

/** Ca hiện tại của nhân viên đối tác + vào ca / ra ca */
function useMyShift(enabled = true) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const now = useNow();
  const query = useQuery({
    queryKey: ['work-shifts', 'me-current'],
    queryFn: workShiftApi.myCurrent,
    enabled,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['work-shifts'] });
  const clockIn = useMutation({
    mutationFn: (id: string) => workShiftApi.clockIn(id),
    onSuccess: (s) => {
      toast.success('Đã vào ca', `${s.title} · lúc ${fmtTime(s.clockInAt!)}`);
      refresh();
    },
    onError: (err) => toast.error('Không vào ca được', errorMessage(err, 'Vui lòng thử lại.')),
  });
  const clockOut = useMutation({
    mutationFn: (id: string) => workShiftApi.clockOut(id),
    onSuccess: (s) => {
      toast.success('Đã ra ca', `Làm ${fmtMinutes(s.workedMinutes)}`);
      refresh();
    },
    onError: (err) => toast.error('Không ra ca được', errorMessage(err, 'Vui lòng thử lại.')),
  });
  const active = query.data?.active ?? null;
  const next = query.data?.next ?? null;
  return {
    query,
    active,
    next,
    now,
    nextCanClockIn: next ? canClockInAt(next, now) : false,
    clockIn,
    clockOut,
  };
}

/** Thẻ lớn trên trang "Ca làm của tôi" */
export function ShiftClockCard() {
  const { query, active, next, now, nextCanClockIn, clockIn, clockOut } = useMyShift();
  if (query.isLoading) return <div className="h-32 animate-pulse rounded-2xl bg-surface" />;

  const shift = active ?? next;
  const elapsed = active?.clockInAt
    ? Math.max(0, Math.round((now - new Date(active.clockInAt).getTime()) / 60_000))
    : 0;

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-4">
        <span
          className={cn(
            'flex size-12 items-center justify-center rounded-2xl border',
            active ? 'border-neon/60 bg-neon/10 text-neon' : 'border-line bg-ink text-muted',
          )}
        >
          <Timer className="size-6" />
        </span>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            {active ? 'Đang trong ca' : next ? 'Ca sắp tới' : 'Hôm nay'}
          </p>
          {shift ? (
            <>
              <p className="font-display text-xl font-bold text-chalk">
                {shift.title} · {fmtTime(shift.startAt)}–{fmtTime(shift.endAt)}
              </p>
              <p className="text-xs text-muted">
                {active
                  ? `Vào lúc ${fmtTime(active.clockInAt!)} · đã làm ${fmtMinutes(elapsed)}`
                  : `${new Date(shift.startAt).toLocaleDateString('vi-VN')}${shift.branch ? ` · ${shift.branch.name}` : ''}${
                      !nextCanClockIn
                        ? ` · vào ca được từ ${fmtTime(new Date(new Date(shift.startAt).getTime() - CLOCK_IN_EARLY_MIN * 60_000))}`
                        : ''
                    }`}
              </p>
            </>
          ) : (
            <p className="font-display text-xl font-bold text-chalk">
              Không có ca trong 12 giờ tới
            </p>
          )}
        </div>
      </div>
      {active ? (
        <Button
          variant="outline"
          size="lg"
          isLoading={clockOut.isPending}
          onClick={() => clockOut.mutate(active.id)}
        >
          <LogOut className="size-5" /> Ra ca
        </Button>
      ) : next ? (
        <Button
          size="lg"
          disabled={!nextCanClockIn}
          isLoading={clockIn.isPending}
          onClick={() => clockIn.mutate(next.id)}
        >
          <LogIn className="size-5" /> Vào ca
        </Button>
      ) : null}
    </section>
  );
}

/** Nút gọn trên header khu đối tác — chỉ nhân viên (không phải chủ) và khi có ca */
export function HeaderShiftClock() {
  const isPartnerArea = useIsPartnerArea();
  const [isStaff, setIsStaff] = useState(false);
  useEffect(() => setIsStaff(Boolean(getStoredUser()?.partnerStaff)), []);
  const enabled = isPartnerArea && isStaff;
  const { active, next, nextCanClockIn, clockIn, clockOut } = useMyShift(enabled);
  if (!enabled || (!active && !next)) return null;

  if (active) {
    return (
      <button
        type="button"
        onClick={() => clockOut.mutate(active.id)}
        disabled={clockOut.isPending}
        className="hidden items-center gap-1.5 rounded-full border border-neon/50 bg-neon/10 px-3 py-1.5 text-[11px] font-semibold text-neon transition-colors hover:bg-neon/20 md:inline-flex"
        title={`Đang trong ca ${active.title} — bấm để ra ca`}
      >
        <span className="size-2 animate-pulse rounded-full bg-neon motion-reduce:animate-none" />
        Ra ca {fmtTime(active.endAt)}
      </button>
    );
  }
  if (next && nextCanClockIn) {
    return (
      <button
        type="button"
        onClick={() => clockIn.mutate(next.id)}
        disabled={clockIn.isPending}
        className="hidden items-center gap-1.5 rounded-full bg-neon px-3 py-1.5 text-[11px] font-bold text-ink transition-opacity hover:opacity-90 md:inline-flex"
        title={`${next.title} ${fmtTime(next.startAt)}–${fmtTime(next.endAt)}`}
      >
        <LogIn className="size-3.5" /> Vào ca {fmtTime(next.startAt)}
      </button>
    );
  }
  return (
    <Link
      href="/partner/shifts"
      className="hidden items-center gap-1.5 rounded-full border border-line bg-ink px-3 py-1.5 text-[11px] font-semibold text-muted hover:text-chalk md:inline-flex"
    >
      <Timer className="size-3.5 text-neon" /> Ca {fmtTime(next!.startAt)}
    </Link>
  );
}

/**
 * Nhân viên phòng gym đối tác phải "Vào ca" mới thao tác tại quầy (check-in, bán nước).
 * Chủ đối tác / admin / lễ tân hệ thống: required = false, không bị chặn.
 */
export function useShiftGate() {
  const isPartnerArea = useIsPartnerArea();
  const [isStaff, setIsStaff] = useState(false);
  useEffect(() => setIsStaff(Boolean(getStoredUser()?.partnerStaff)), []);
  const required = isPartnerArea && isStaff;
  const shift = useMyShift(required);
  const blocked = required && (shift.query.isLoading || !shift.active);
  return { required, blocked, shift };
}

/** Thông báo + nút vào ca nhanh, hiện ở đầu trang thao tác tại quầy khi nhân viên chưa vào ca */
export function ShiftRequiredNotice({ gate }: { gate: ReturnType<typeof useShiftGate> }) {
  if (!gate.required || !gate.blocked || gate.shift.query.isLoading) return null;
  const { next, nextCanClockIn, clockIn } = gate.shift;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-danger/40 bg-danger/10 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <Timer className="mt-0.5 size-5 shrink-0 text-danger" />
        <div>
          <p className="text-sm font-semibold text-chalk">Bạn chưa vào ca làm</p>
          <p className="mt-0.5 text-xs text-muted">
            {next
              ? `Ca kế tiếp: ${next.title} (${fmtTime(next.startAt)} – ${fmtTime(next.endAt)}). Vào ca để check-in hội viên và bán hàng.`
              : 'Hôm nay bạn chưa có ca nào đang mở. Liên hệ chủ phòng gym để được xếp ca.'}
          </p>
        </div>
      </div>
      {next && nextCanClockIn ? (
        <Button
          size="sm"
          className="shrink-0"
          isLoading={clockIn.isPending}
          onClick={() => clockIn.mutate(next.id)}
        >
          <LogIn className="size-4" /> Vào ca ngay
        </Button>
      ) : (
        <Link href="/partner/shifts" className="shrink-0">
          <Button size="sm" variant="outline">
            Xem ca làm của tôi
          </Button>
        </Link>
      )}
    </div>
  );
}
