'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { BranchSelectField, usePartnerBranchScope } from '@/components/partner/branch-scope';
import { cn } from '@/lib/utils';
import { workShiftApi, type BulkShiftResult } from '@/services/work-shift.service';
import { addDays, atTime, fmtTime, toDateInput, WEEKDAYS } from './shift-meta';

const CUSTOM = '__custom__';

function errorMessage(err: unknown, fallback: string) {
  const message = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  if (Array.isArray(message)) return message.join(', ');
  return typeof message === 'string' ? message : fallback;
}

/**
 * Phân ca hàng loạt: chọn nhân viên × mẫu ca (hoặc giờ tự nhập) × khoảng ngày + thứ trong tuần.
 * Trình duyệt tính sẵn từng khung giờ theo giờ địa phương rồi gửi ISO (tránh lệch múi giờ).
 */
export function AssignShiftDialog({
  open,
  onClose,
  defaultFrom,
  defaultStaffId,
}: {
  open: boolean;
  onClose: () => void;
  defaultFrom: Date;
  defaultStaffId?: string;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const branchScope = usePartnerBranchScope();

  const staffQuery = useQuery({
    queryKey: ['shift-staff-options'],
    queryFn: workShiftApi.staffOptions,
    enabled: open,
  });
  const templatesQuery = useQuery({
    queryKey: ['shift-templates'],
    queryFn: workShiftApi.templates,
    enabled: open,
  });
  const templates = useMemo(
    () => (templatesQuery.data ?? []).filter((t) => t.isActive),
    [templatesQuery.data],
  );

  const [staffIds, setStaffIds] = useState<string[]>([]);
  const [templateId, setTemplateId] = useState<string>(CUSTOM);
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('16:00');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [result, setResult] = useState<BulkShiftResult | null>(null);

  useEffect(() => {
    if (!open) return;
    const today = new Date();
    const from = defaultFrom < today ? today : defaultFrom;
    setStaffIds(defaultStaffId ? [defaultStaffId] : []);
    setFromDate(toDateInput(from));
    setToDate(toDateInput(addDays(defaultFrom, 6) < from ? from : addDays(defaultFrom, 6)));
    setWeekdays([1, 2, 3, 4, 5, 6]);
    setBranchId(branchScope.currentBranchId);
    setNote('');
    setResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ đặt lại khi mở
  }, [open]);

  // Mặc định chọn mẫu ca đầu tiên khi có
  useEffect(() => {
    if (open && templateId === CUSTOM && templates.length && !title) {
      const t = templates[0];
      setTemplateId(t.id);
      setTitle(t.name);
      setStartTime(t.startTime);
      setEndTime(t.endTime);
    }
  }, [open, templates, templateId, title]);

  const pickTemplate = (id: string) => {
    setTemplateId(id);
    const t = templates.find((x) => x.id === id);
    if (t) {
      setTitle(t.name);
      setStartTime(t.startTime);
      setEndTime(t.endTime);
    }
  };

  const slots = useMemo(() => {
    if (!fromDate || !toDate || !startTime || !endTime) return [];
    const out: Array<{ startAt: string; endAt: string }> = [];
    let day = atTime(fromDate, '00:00');
    const last = atTime(toDate, '00:00');
    for (let i = 0; day <= last && i < 62; i++, day = addDays(day, 1)) {
      if (!weekdays.includes(day.getDay())) continue;
      const date = toDateInput(day);
      const start = atTime(date, startTime);
      let end = atTime(date, endTime);
      if (end <= start) end = addDays(end, 1); // ca qua đêm
      out.push({ startAt: start.toISOString(), endAt: end.toISOString() });
    }
    return out;
  }, [fromDate, toDate, startTime, endTime, weekdays]);

  const overnight = startTime && endTime && endTime <= startTime;
  const total = slots.length * staffIds.length;

  const mutation = useMutation({
    mutationFn: () =>
      workShiftApi.bulkCreate({
        staffIds,
        slots,
        title: title.trim() || `Ca ${startTime}–${endTime}`,
        ...(templateId !== CUSTOM ? { templateId } : {}),
        ...(branchScope.enabled ? { branchId } : {}),
        note: note.trim() || undefined,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['work-shifts'] });
      queryClient.invalidateQueries({ queryKey: ['work-shift-summary'] });
      if (res.skipped.length) {
        setResult(res);
        toast.success(res.message);
      } else {
        toast.success(res.message);
        onClose();
      }
    },
    onError: (err) => toast.error('Không phân được ca', errorMessage(err, 'Vui lòng thử lại.')),
  });

  const staff = staffQuery.data ?? [];
  const toggleStaff = (id: string) =>
    setStaffIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <Dialog
      open={open}
      onClose={() => !mutation.isPending && onClose()}
      title="Phân ca làm"
      description="Chọn nhân viên, ca và những ngày làm trong khoảng thời gian."
      className="max-w-2xl"
    >
      {result ? (
        <div className="space-y-4">
          <p className="text-sm text-chalk">{result.message}</p>
          <ul className="max-h-64 space-y-1.5 overflow-y-auto rounded-xl border border-line bg-ink p-3 text-xs">
            {result.skipped.map((s, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="text-chalk">
                  {s.staffName} · {new Date(s.startAt).toLocaleString('vi-VN')}
                </span>
                <span className="shrink-0 text-danger">{s.reason}</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-end">
            <Button onClick={onClose}>Đóng</Button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (total > 0) mutation.mutate();
          }}
        >
          <fieldset>
            <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
              Nhân viên ({staffIds.length} đã chọn)
            </legend>
            {staffQuery.isLoading ? (
              <p className="text-xs text-muted">Đang tải nhân viên…</p>
            ) : staff.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-3 text-xs text-muted">
                Chưa có nhân viên đang hoạt động ở cơ sở này. Tạo tài khoản ở trang Tài khoản nhân
                viên.
              </p>
            ) : (
              <div className="grid max-h-44 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {staff.map((s) => {
                  const checked = staffIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      htmlFor={`shift-staff-${s.id}`}
                      aria-label={s.fullName}
                      className={cn(
                        'flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 transition-colors',
                        checked
                          ? 'border-neon bg-neon/10'
                          : 'border-line bg-ink hover:border-neon/40',
                      )}
                    >
                      <input
                        id={`shift-staff-${s.id}`}
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStaff(s.id)}
                        className="size-4 accent-neon"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-chalk">
                          {s.fullName}
                        </span>
                        <span className="block truncate text-[11px] text-muted">
                          {[s.jobTitle, s.branch?.name ?? 'Quản lý chung']
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              id="shift-template"
              label="Mẫu ca"
              value={templateId}
              onChange={(event) => pickTemplate(event.target.value)}
              options={[
                ...templates.map((t) => ({
                  value: t.id,
                  label: `${t.name} (${t.startTime}–${t.endTime})`,
                })),
                { value: CUSTOM, label: 'Tự nhập giờ' },
              ]}
            />
            <Input
              id="shift-title"
              label="Tên ca"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={`Ca ${startTime}–${endTime}`}
              maxLength={100}
            />
            <Input
              id="shift-start"
              label="Giờ bắt đầu"
              type="time"
              value={startTime}
              onChange={(event) => {
                setStartTime(event.target.value);
                setTemplateId(CUSTOM);
              }}
              required
            />
            <Input
              id="shift-end"
              label="Giờ kết thúc"
              type="time"
              value={endTime}
              onChange={(event) => {
                setEndTime(event.target.value);
                setTemplateId(CUSTOM);
              }}
              required
            />
            <Input
              id="shift-from"
              label="Từ ngày"
              type="date"
              value={fromDate}
              min={toDateInput(new Date())}
              onChange={(event) => setFromDate(event.target.value)}
              required
            />
            <Input
              id="shift-to"
              label="Đến ngày"
              type="date"
              value={toDate}
              min={fromDate}
              onChange={(event) => setToDate(event.target.value)}
              required
            />
          </div>
          {overnight && (
            <p className="flex items-center gap-1.5 text-[11px] text-muted">
              <Info className="size-3.5 text-neon" aria-hidden /> Ca qua đêm: kết thúc lúc {endTime}{' '}
              ngày hôm sau.
            </p>
          )}

          <fieldset>
            <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
              Ngày làm trong tuần
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((d) => {
                const on = weekdays.includes(d.value);
                return (
                  <button
                    key={d.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setWeekdays((prev) =>
                        on ? prev.filter((x) => x !== d.value) : [...prev, d.value],
                      )
                    }
                    className={cn(
                      'h-9 w-11 rounded-xl border text-xs font-bold transition-colors',
                      on ? 'border-neon bg-neon/10 text-neon' : 'border-line bg-ink text-muted',
                    )}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {branchScope.enabled && (
            <div className="space-y-1.5">
              <BranchSelectField
                id="shift-branch"
                label="Cơ sở làm ca"
                emptyLabel="Theo cơ sở của nhân viên"
                value={branchId}
                onChange={setBranchId}
              />
              <p className="text-[11px] text-muted">
                Nhân viên đã gắn cơ sở luôn làm ca tại cơ sở của họ; nhân viên quản lý chung làm ca
                tại cơ sở chọn ở đây.
              </p>
            </div>
          )}

          <Input
            id="shift-note"
            label="Ghi chú"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
            placeholder="Không bắt buộc"
          />

          <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">
              Sẽ tạo <strong className="font-display text-lg text-neon">{total}</strong> ca
              {slots.length > 0 && (
                <span className="text-xs">
                  {' '}
                  ({slots.length} ngày × {staffIds.length} người, {startTime}–{endTime})
                </span>
              )}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                Huỷ
              </Button>
              <Button type="submit" isLoading={mutation.isPending} disabled={total === 0}>
                <CalendarPlus className="size-4" /> Phân ca
              </Button>
            </div>
          </div>
          {slots.length > 0 && (
            <p className="text-[11px] text-muted">
              Ca đầu: {new Date(slots[0].startAt).toLocaleDateString('vi-VN')} lúc{' '}
              {fmtTime(slots[0].startAt)}. Ca trùng giờ hoặc đã qua sẽ tự bỏ qua.
            </p>
          )}
        </form>
      )}
    </Dialog>
  );
}
