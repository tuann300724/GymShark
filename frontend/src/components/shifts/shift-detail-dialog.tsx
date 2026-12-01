'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Ban, Clock, PencilLine, Trash2, UserCog } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { workShiftApi, type WorkShift } from '@/services/work-shift.service';
import { fmtMinutes, fmtTime, SHIFT_STATUS_META, toDateTimeInput } from './shift-meta';

function errorMessage(err: unknown, fallback: string) {
  const message = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  if (Array.isArray(message)) return message.join(', ');
  return typeof message === 'string' ? message : fallback;
}

type Mode = 'view' | 'edit' | 'adjust';

/** Chi tiết 1 ca — chủ đối tác sửa giờ / huỷ / xoá / chỉnh công */
export function ShiftDetailDialog({
  shift,
  canManage,
  onClose,
}: {
  shift: WorkShift | null;
  canManage: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { confirm } = useConfirm();
  const [mode, setMode] = useState<Mode>('view');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [clockInAt, setClockInAt] = useState('');
  const [clockOutAt, setClockOutAt] = useState('');
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!shift) return;
    setMode('view');
    setStartAt(toDateTimeInput(shift.startAt));
    setEndAt(toDateTimeInput(shift.endAt));
    setClockInAt(toDateTimeInput(shift.clockInAt ?? shift.startAt));
    setClockOutAt(toDateTimeInput(shift.clockOutAt ?? shift.endAt));
    setReason('');
  }, [shift]);

  const done = (message: string) => {
    toast.success(message);
    queryClient.invalidateQueries({ queryKey: ['work-shifts'] });
    queryClient.invalidateQueries({ queryKey: ['work-shift-summary'] });
    onClose();
  };
  const fail = (err: unknown) => toast.error(errorMessage(err, 'Không thực hiện được'));

  const update = useMutation({
    mutationFn: () =>
      workShiftApi.update(shift!.id, {
        startAt: new Date(startAt).toISOString(),
        endAt: new Date(endAt).toISOString(),
      }),
    onSuccess: () => done('Đã cập nhật giờ ca'),
    onError: fail,
  });
  const adjust = useMutation({
    mutationFn: () =>
      workShiftApi.adjust(shift!.id, {
        clockInAt: clockInAt ? new Date(clockInAt).toISOString() : null,
        clockOutAt: clockOutAt ? new Date(clockOutAt).toISOString() : null,
        reason: reason.trim(),
      }),
    onSuccess: () => done('Đã chỉnh công'),
    onError: fail,
  });
  const cancel = useMutation({
    mutationFn: () => workShiftApi.cancel(shift!.id),
    onSuccess: () => done('Đã huỷ ca'),
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () => workShiftApi.remove(shift!.id),
    onSuccess: () => done('Đã xoá ca'),
    onError: fail,
  });

  if (!shift) return null;
  const meta = SHIFT_STATUS_META[shift.displayStatus];
  const scheduled = shift.status === 'SCHEDULED';

  return (
    <Dialog
      open={Boolean(shift)}
      onClose={onClose}
      title={shift.title}
      description={`${shift.staff.fullName}${shift.staff.jobTitle ? ` · ${shift.staff.jobTitle}` : ''}`}
      className="max-w-md"
    >
      <div className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-ink p-3 text-sm">
          <div>
            <dt className="text-[11px] uppercase tracking-wider text-muted">Theo lịch</dt>
            <dd className="font-semibold text-chalk">
              {new Date(shift.startAt).toLocaleDateString('vi-VN')} · {fmtTime(shift.startAt)}–
              {fmtTime(shift.endAt)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wider text-muted">Trạng thái</dt>
            <dd>
              <Badge variant={meta.variant}>{meta.label}</Badge>
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wider text-muted">Vào / ra thực tế</dt>
            <dd className="font-mono text-chalk">
              {shift.clockInAt ? fmtTime(shift.clockInAt) : '--'} /{' '}
              {shift.clockOutAt ? fmtTime(shift.clockOutAt) : '--'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wider text-muted">Cơ sở</dt>
            <dd className="truncate text-chalk">{shift.branch?.name ?? '—'}</dd>
          </div>
          <div className="col-span-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span>
              Giờ làm: {fmtMinutes(shift.workedMinutes)} / {fmtMinutes(shift.plannedMinutes)}
            </span>
            {shift.lateMinutes > 0 && (
              <span className="text-danger">Trễ {shift.lateMinutes} phút</span>
            )}
            {shift.earlyLeaveMinutes > 0 && (
              <span className="text-danger">Về sớm {shift.earlyLeaveMinutes} phút</span>
            )}
          </div>
          {shift.note && (
            <p className="col-span-2 whitespace-pre-line border-t border-line pt-2 text-xs text-muted">
              {shift.note}
            </p>
          )}
        </dl>

        {canManage && mode === 'edit' && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              update.mutate();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                id="shift-edit-start"
                label="Bắt đầu"
                type="datetime-local"
                value={startAt}
                onChange={(e) => setStartAt(e.target.value)}
                required
              />
              <Input
                id="shift-edit-end"
                label="Kết thúc"
                type="datetime-local"
                value={endAt}
                onChange={(e) => setEndAt(e.target.value)}
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setMode('view')}>
                Quay lại
              </Button>
              <Button type="submit" isLoading={update.isPending}>
                Lưu giờ ca
              </Button>
            </div>
          </form>
        )}

        {canManage && mode === 'adjust' && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (reason.trim().length >= 3) adjust.mutate();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                id="shift-adjust-in"
                label="Giờ vào"
                type="datetime-local"
                value={clockInAt}
                onChange={(e) => setClockInAt(e.target.value)}
              />
              <Input
                id="shift-adjust-out"
                label="Giờ ra"
                type="datetime-local"
                value={clockOutAt}
                onChange={(e) => setClockOutAt(e.target.value)}
              />
            </div>
            <Input
              id="shift-adjust-reason"
              label="Lý do chỉnh công"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="VD: Nhân viên quên bấm ra ca"
              maxLength={500}
              required
            />
            <p className="text-[11px] text-muted">
              Lý do được lưu vào ghi chú ca và nhật ký hệ thống.
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setMode('view')}>
                Quay lại
              </Button>
              <Button
                type="submit"
                isLoading={adjust.isPending}
                disabled={reason.trim().length < 3}
              >
                Lưu chỉnh công
              </Button>
            </div>
          </form>
        )}

        {canManage && mode === 'view' && shift.status !== 'CANCELLED' && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            {scheduled && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    if (
                      await confirm({
                        title: 'Xoá ca này?',
                        description: 'Ca sẽ bị xoá hẳn.',
                        type: 'danger',
                      })
                    )
                      remove.mutate();
                  }}
                >
                  <Trash2 className="size-4" /> Xoá
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    if (
                      await confirm({
                        title: 'Huỷ ca này?',
                        description:
                          'Nhân viên nhận thông báo ca bị huỷ. Ca vẫn lưu trong lịch sử.',
                        type: 'danger',
                      })
                    )
                      cancel.mutate();
                  }}
                >
                  <Ban className="size-4" /> Huỷ ca
                </Button>
                <Button size="sm" variant="outline" onClick={() => setMode('edit')}>
                  <PencilLine className="size-4" /> Sửa giờ
                </Button>
              </>
            )}
            <Button size="sm" onClick={() => setMode('adjust')}>
              <UserCog className="size-4" /> Chỉnh công
            </Button>
          </div>
        )}
        {!canManage && (
          <p className="flex items-center gap-1.5 text-[11px] text-muted">
            <Clock className="size-3.5 text-neon" aria-hidden /> Cần chỉnh giờ? Liên hệ chủ phòng
            gym.
          </p>
        )}
      </div>
    </Dialog>
  );
}
