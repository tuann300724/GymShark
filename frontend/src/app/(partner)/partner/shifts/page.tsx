'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Trash2,
  UserX,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
import { Tabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { AssignShiftDialog } from '@/components/shifts/assign-shift-dialog';
import { ShiftClockCard } from '@/components/shifts/shift-clock';
import { ShiftDetailDialog } from '@/components/shifts/shift-detail-dialog';
import {
  addDays,
  fmtDay,
  fmtMinutes,
  fmtTime,
  sameDay,
  SHIFT_STATUS_META,
  startOfWeek,
} from '@/components/shifts/shift-meta';
import { getStoredUser } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { workShiftApi, type WorkShift } from '@/services/work-shift.service';

const DAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function errorMessage(err: unknown, fallback: string) {
  const message = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  if (Array.isArray(message)) return message.join(', ');
  return typeof message === 'string' ? message : fallback;
}

/** Ô ca trong lưới tuần */
function ShiftChip({ shift, onOpen }: { shift: WorkShift; onOpen: () => void }) {
  const meta = SHIFT_STATUS_META[shift.displayStatus];
  const tone =
    shift.displayStatus === 'ABSENT'
      ? 'border-danger/50 bg-danger/10'
      : shift.displayStatus === 'IN_PROGRESS'
        ? 'border-neon/60 bg-neon/10'
        : shift.displayStatus === 'CANCELLED'
          ? 'border-line bg-ink opacity-60'
          : 'border-line bg-ink';
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'w-full rounded-lg border px-2 py-1.5 text-left transition-colors hover:border-neon/60',
        tone,
      )}
      title={`${shift.title} · ${meta.label}`}
    >
      <span className="block font-mono text-[11px] font-semibold text-chalk">
        {fmtTime(shift.startAt)}–{fmtTime(shift.endAt)}
      </span>
      <span className="block truncate text-[10px] text-muted">{shift.title}</span>
      <span
        className={cn(
          'mt-0.5 block text-[10px] font-semibold',
          shift.displayStatus === 'ABSENT' || shift.lateMinutes > 0
            ? 'text-danger'
            : shift.displayStatus === 'IN_PROGRESS' || shift.displayStatus === 'COMPLETED'
              ? 'text-neon'
              : 'text-muted',
        )}
      >
        {meta.label}
        {shift.lateMinutes > 0 ? ` · trễ ${shift.lateMinutes}p` : ''}
      </span>
    </button>
  );
}

export default function PartnerShiftsPage() {
  const [isStaff, setIsStaff] = useState<boolean | null>(null);
  useEffect(() => setIsStaff(Boolean(getStoredUser()?.partnerStaff)), []);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const weekEnd = addDays(weekStart, 7);
  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );
  const [selected, setSelected] = useState<WorkShift | null>(null);

  const shiftsQuery = useQuery({
    queryKey: ['work-shifts', 'list', weekStart.toISOString()],
    queryFn: () => workShiftApi.list(weekStart, weekEnd),
    enabled: isStaff !== null,
  });
  const isOwner = shiftsQuery.data?.isOwner ?? !isStaff;

  const header = (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-bold uppercase tracking-tight text-chalk">
          <CalendarClock className="size-6 text-neon" />
          {isStaff ? 'Ca làm của tôi' : 'Ca làm nhân viên'}
        </h1>
        <p className="mt-1 text-xs text-muted">
          {isStaff
            ? 'Vào ca khi bắt đầu làm (sớm tối đa 30 phút) và ra ca khi kết thúc.'
            : 'Tạo mẫu ca, phân ca theo tuần, theo dõi vào ca / ra ca và bảng công của nhân viên.'}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Tuần trước"
          onClick={() => setWeekStart(addDays(weekStart, -7))}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <button
          type="button"
          onClick={() => setWeekStart(startOfWeek(new Date()))}
          className="min-w-[150px] rounded-sm border border-line bg-ink px-3 py-2 text-center text-xs font-semibold text-chalk hover:border-neon/50"
          title="Về tuần này"
        >
          {fmtDay(weekStart)} – {fmtDay(addDays(weekStart, 6))}
        </button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Tuần sau"
          onClick={() => setWeekStart(addDays(weekStart, 7))}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );

  if (isStaff === null) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-6">
      {header}
      {isStaff ? (
        <StaffView
          loading={shiftsQuery.isLoading}
          error={shiftsQuery.isError}
          shifts={shiftsQuery.data?.items ?? []}
          days={days}
          onOpen={setSelected}
          onRetry={() => shiftsQuery.refetch()}
        />
      ) : (
        <OwnerView
          weekStart={weekStart}
          weekEnd={weekEnd}
          days={days}
          loading={shiftsQuery.isLoading}
          error={shiftsQuery.isError}
          shifts={shiftsQuery.data?.items ?? []}
          onOpen={setSelected}
          onRetry={() => shiftsQuery.refetch()}
        />
      )}
      <ShiftDetailDialog shift={selected} canManage={isOwner} onClose={() => setSelected(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Nhân viên
// ---------------------------------------------------------------------------

function StaffView({
  loading,
  error,
  shifts,
  days,
  onOpen,
  onRetry,
}: {
  loading: boolean;
  error: boolean;
  shifts: WorkShift[];
  days: Date[];
  onOpen: (s: WorkShift) => void;
  onRetry: () => void;
}) {
  const worked = shifts.reduce((sum, s) => sum + s.workedMinutes, 0);
  return (
    <>
      <ShiftClockCard />
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold uppercase text-chalk">Lịch tuần</h2>
          <span className="text-xs text-muted">
            {shifts.filter((s) => s.displayStatus !== 'CANCELLED').length} ca · đã làm{' '}
            {fmtMinutes(worked)}
          </span>
        </div>
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : error ? (
          <ErrorState title="Không tải được lịch ca" onRetry={onRetry} />
        ) : shifts.length === 0 ? (
          <EmptyState icon={CalendarClock} title="Tuần này bạn chưa có ca nào" />
        ) : (
          <ul className="divide-y divide-line">
            {days.map((day, i) => {
              const items = shifts.filter((s) => sameDay(new Date(s.startAt), day));
              if (!items.length) return null;
              return (
                <li key={i} className="flex gap-4 py-3">
                  <div className="w-14 shrink-0 text-center">
                    <p className="text-[11px] font-semibold uppercase text-muted">
                      {DAY_LABELS[i]}
                    </p>
                    <p className="font-display text-lg font-bold text-chalk">{fmtDay(day)}</p>
                  </div>
                  <div className="grid flex-1 gap-2 sm:grid-cols-2">
                    {items.map((s) => (
                      <ShiftChip key={s.id} shift={s} onOpen={() => onOpen(s)} />
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------
// Chủ đối tác
// ---------------------------------------------------------------------------

function OwnerView({
  weekStart,
  weekEnd,
  days,
  loading,
  error,
  shifts,
  onOpen,
  onRetry,
}: {
  weekStart: Date;
  weekEnd: Date;
  days: Date[];
  loading: boolean;
  error: boolean;
  shifts: WorkShift[];
  onOpen: (s: WorkShift) => void;
  onRetry: () => void;
}) {
  const [tab, setTab] = useState<'week' | 'summary' | 'templates'>('week');
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignStaff, setAssignStaff] = useState<string | undefined>(undefined);
  const staffQuery = useQuery({
    queryKey: ['shift-staff-options'],
    queryFn: workShiftApi.staffOptions,
  });

  // Hàng = nhân viên có ca trong tuần + nhân viên đang hoạt động (để phân ca nhanh)
  const rows = useMemo(() => {
    const map = new Map<string, { id: string; fullName: string; jobTitle: string | null }>();
    for (const s of staffQuery.data ?? []) map.set(s.id.toLowerCase(), s);
    for (const s of shifts) {
      if (!map.has(s.staffId.toLowerCase())) map.set(s.staffId.toLowerCase(), s.staff);
    }
    return Array.from(map.values()).sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'));
  }, [staffQuery.data, shifts]);

  const live = shifts.filter((s) => s.displayStatus !== 'CANCELLED');
  const now = new Date();

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Ca trong tuần" value={live.length} icon={CalendarClock} />
        <StatCard
          title="Đang trong ca"
          value={live.filter((s) => s.displayStatus === 'IN_PROGRESS').length}
          icon={Users}
        />
        <StatCard
          title="Lượt đi trễ"
          value={live.filter((s) => s.lateMinutes > 0).length}
          icon={Clock}
        />
        <StatCard
          title="Vắng / quên ra ca"
          value={
            live.filter((s) => s.displayStatus === 'ABSENT' || s.displayStatus === 'FORGOT_OUT')
              .length
          }
          icon={UserX}
        />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          tabs={[
            { value: 'week', label: 'Lịch tuần' },
            { value: 'summary', label: 'Bảng công' },
            { value: 'templates', label: 'Mẫu ca' },
          ]}
          value={tab}
          onChange={(v) => setTab(v as typeof tab)}
        />
        <Button
          onClick={() => {
            setAssignStaff(undefined);
            setAssignOpen(true);
          }}
        >
          <CalendarPlus className="size-4" /> Phân ca
        </Button>
      </div>

      {tab === 'week' &&
        (loading ? (
          <Skeleton className="h-72 w-full" />
        ) : error ? (
          <ErrorState title="Không tải được lịch ca" onRetry={onRetry} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Chưa có nhân viên để phân ca"
            description="Tạo tài khoản nhân viên trước, sau đó quay lại phân ca."
          />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full min-w-[980px] table-fixed text-left text-sm">
              <thead className="border-b border-line bg-ink text-[11px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="w-[180px] p-3 font-semibold">Nhân viên</th>
                  {days.map((d, i) => (
                    <th
                      key={i}
                      className={cn(
                        'px-2 py-3 text-center font-semibold',
                        sameDay(d, now) && 'text-neon',
                      )}
                    >
                      {DAY_LABELS[i]} <span className="font-mono">{fmtDay(d)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((person) => (
                  <tr key={person.id} className="align-top">
                    <td className="p-3">
                      <p className="truncate font-semibold text-chalk">{person.fullName}</p>
                      <p className="truncate text-[11px] text-muted">
                        {person.jobTitle || 'Nhân viên'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setAssignStaff(person.id);
                          setAssignOpen(true);
                        }}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-neon hover:underline"
                      >
                        <Plus className="size-3" /> Phân ca
                      </button>
                    </td>
                    {days.map((d, i) => {
                      const items = shifts.filter(
                        (s) =>
                          s.staffId.toLowerCase() === person.id.toLowerCase() &&
                          sameDay(new Date(s.startAt), d),
                      );
                      return (
                        <td
                          key={i}
                          className={cn('space-y-1 px-1.5 py-2', sameDay(d, now) && 'bg-neon/5')}
                        >
                          {items.map((s) => (
                            <ShiftChip key={s.id} shift={s} onOpen={() => onOpen(s)} />
                          ))}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {tab === 'summary' && <SummaryPanel from={weekStart} to={weekEnd} />}
      {tab === 'templates' && <TemplatesPanel />}

      <AssignShiftDialog
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        defaultFrom={weekStart}
        defaultStaffId={assignStaff}
      />
    </>
  );
}

function SummaryPanel({ from, to }: { from: Date; to: Date }) {
  const query = useQuery({
    queryKey: ['work-shift-summary', from.toISOString()],
    queryFn: () => workShiftApi.summary(from, to),
  });
  if (query.isLoading) return <Skeleton className="h-48 w-full" />;
  if (query.isError)
    return <ErrorState title="Không tải được bảng công" onRetry={() => query.refetch()} />;
  if (!query.data?.length)
    return <EmptyState icon={CalendarClock} title="Tuần này chưa có ca nào" />;
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="border-b border-line bg-ink text-[11px] uppercase tracking-wider text-muted">
          <tr>
            <th className="px-4 py-3 font-semibold">Nhân viên</th>
            <th className="px-4 py-3 text-right font-semibold">Số ca</th>
            <th className="px-4 py-3 text-right font-semibold">Giờ theo lịch</th>
            <th className="px-4 py-3 text-right font-semibold">Giờ thực tế</th>
            <th className="px-4 py-3 text-right font-semibold">Đi trễ</th>
            <th className="px-4 py-3 text-right font-semibold">Về sớm</th>
            <th className="px-4 py-3 text-right font-semibold">Vắng</th>
            <th className="px-4 py-3 text-right font-semibold">Quên ra ca</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {query.data.map((r) => (
            <tr key={r.staffId}>
              <td className="px-4 py-3">
                <p className="font-semibold text-chalk">{r.fullName}</p>
                <p className="text-[11px] text-muted">{r.jobTitle || 'Nhân viên'}</p>
              </td>
              <td className="px-4 py-3 text-right text-chalk">{r.shifts}</td>
              <td className="px-4 py-3 text-right text-muted">{fmtMinutes(r.plannedMinutes)}</td>
              <td className="px-4 py-3 text-right font-semibold text-neon">
                {fmtMinutes(r.workedMinutes)}
              </td>
              <td
                className={cn('px-4 py-3 text-right', r.lateCount ? 'text-danger' : 'text-muted')}
              >
                {r.lateCount ? `${r.lateCount} lần · ${r.lateMinutes}p` : '0'}
              </td>
              <td
                className={cn(
                  'px-4 py-3 text-right',
                  r.earlyLeaveCount ? 'text-danger' : 'text-muted',
                )}
              >
                {r.earlyLeaveCount}
              </td>
              <td
                className={cn('px-4 py-3 text-right', r.absentCount ? 'text-danger' : 'text-muted')}
              >
                {r.absentCount}
              </td>
              <td
                className={cn(
                  'px-4 py-3 text-right',
                  r.forgotOutCount ? 'text-danger' : 'text-muted',
                )}
              >
                {r.forgotOutCount}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TemplatesPanel() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { confirm } = useConfirm();
  const query = useQuery({ queryKey: ['shift-templates'], queryFn: workShiftApi.templates });
  const [form, setForm] = useState({ name: '', startTime: '06:00', endTime: '14:00' });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['shift-templates'] });

  const create = useMutation({
    mutationFn: () => workShiftApi.createTemplate({ ...form, name: form.name.trim() }),
    onSuccess: () => {
      toast.success('Đã thêm mẫu ca');
      setForm({ name: '', startTime: form.endTime, endTime: form.startTime });
      refresh();
    },
    onError: (err) => toast.error('Không thêm được mẫu ca', errorMessage(err, 'Vui lòng thử lại.')),
  });
  const toggle = useMutation({
    mutationFn: (t: { id: string; isActive: boolean }) =>
      workShiftApi.updateTemplate(t.id, { isActive: !t.isActive }),
    onSuccess: refresh,
    onError: (err) => toast.error(errorMessage(err, 'Không cập nhật được')),
  });
  const remove = useMutation({
    mutationFn: (id: string) => workShiftApi.deleteTemplate(id),
    onSuccess: () => {
      toast.success('Đã xoá mẫu ca');
      refresh();
    },
    onError: (err) => toast.error(errorMessage(err, 'Không xoá được')),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="mb-3 font-display text-lg font-bold uppercase text-chalk">Mẫu ca</h2>
        {query.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : !query.data?.length ? (
          <EmptyState
            icon={CalendarClock}
            title="Chưa có mẫu ca"
            description="Tạo mẫu như Ca sáng 06:00–14:00, Ca chiều 14:00–22:00 để phân ca nhanh."
          />
        ) : (
          <ul className="divide-y divide-line">
            {query.data.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold text-chalk">{t.name}</p>
                  <p className="font-mono text-xs text-muted">
                    {t.startTime}–{t.endTime}
                    {t.endTime <= t.startTime ? ' (qua đêm)' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggle.mutate(t)}
                    className="shrink-0"
                    title={t.isActive ? 'Bấm để tạm ẩn' : 'Bấm để dùng lại'}
                  >
                    <Badge variant={t.isActive ? 'success' : 'outline'}>
                      {t.isActive ? 'Đang dùng' : 'Tạm ẩn'}
                    </Badge>
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Xoá mẫu ${t.name}`}
                    onClick={async () => {
                      if (
                        await confirm({
                          title: `Xoá mẫu "${t.name}"?`,
                          description: 'Các ca đã phân theo mẫu này vẫn giữ nguyên.',
                          type: 'danger',
                        })
                      )
                        remove.mutate(t.id);
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <form
        className="h-fit space-y-4 rounded-2xl border border-line bg-surface p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (form.name.trim()) create.mutate();
        }}
      >
        <h2 className="font-display text-lg font-bold uppercase text-chalk">Thêm mẫu ca</h2>
        <Input
          id="tpl-name"
          label="Tên ca"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="VD: Ca sáng"
          maxLength={100}
          required
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            id="tpl-start"
            label="Bắt đầu"
            type="time"
            value={form.startTime}
            onChange={(e) => setForm({ ...form, startTime: e.target.value })}
            required
          />
          <Input
            id="tpl-end"
            label="Kết thúc"
            type="time"
            value={form.endTime}
            onChange={(e) => setForm({ ...form, endTime: e.target.value })}
            required
          />
        </div>
        <Button
          type="submit"
          className="w-full"
          isLoading={create.isPending}
          disabled={!form.name.trim()}
        >
          <Plus className="size-4" /> Thêm mẫu ca
        </Button>
      </form>
    </div>
  );
}
