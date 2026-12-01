'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { Info, Mail } from 'lucide-react';
import apiClient from '@/lib/axios';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { useToast } from '@/components/ui/toast';
import { BranchSelectField, usePartnerBranchScope } from '@/components/partner/branch-scope';
import { cn } from '@/lib/utils';

/** Nhân viên đang sửa (bỏ trống = tạo mới) */
export interface StaffAccountEditing {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  jobTitle?: string | null;
  branchId?: string | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  editing?: StaffAccountEditing | null;
}

const JOB_TITLE_SUGGESTIONS = ['Lễ tân', 'Quản lý cơ sở', 'Thu ngân', 'Bảo vệ', 'Vệ sinh'];
const EMPTY_FORM = { fullName: '', email: '', phone: '', jobTitle: '', password: '' };
const PHONE_PATTERN = /^(0|\+84)\d{9,10}$/;

function getErrorMessage(error: unknown) {
  if (error instanceof AxiosError) {
    const message = (error.response?.data as { message?: unknown } | undefined)?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) {
      return message.filter((item) => typeof item === 'string').join(', ');
    }
  }
  return error instanceof Error ? error.message : 'Vui lòng thử lại.';
}

/** Tạo hoặc sửa tài khoản nhân viên đối tác */
export function CreateStaffAccountDialog({ open, onClose, editing }: Props) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const isEdit = Boolean(editing);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Cơ sở làm việc: tạo mới mặc định cơ sở đang chọn ở header; rỗng = quản lý chung
  const branchScope = usePartnerBranchScope();
  const [branchId, setBranchId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(
      editing
        ? {
            fullName: editing.fullName,
            email: editing.email,
            phone: editing.phone ?? '',
            jobTitle: editing.jobTitle ?? '',
            password: '',
          }
        : EMPTY_FORM,
    );
    setBranchId(editing ? (editing.branchId ?? null) : branchScope.currentBranchId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ đặt lại khi mở form
  }, [open, editing]);

  const mutation = useMutation({
    mutationFn: async () => {
      const common = {
        fullName: form.fullName.trim(),
        jobTitle: form.jobTitle.trim() || (isEdit ? null : undefined),
        ...(branchScope.enabled ? { branchId: branchId ?? (isEdit ? null : undefined) } : {}),
      };
      if (editing) {
        const res = await apiClient.patch(`/users/staff/${editing.id}`, {
          ...common,
          phone: form.phone.trim() || null,
        });
        return res.data;
      }
      const res = await apiClient.post('/users/staff', {
        email: form.email.trim(),
        password: form.password,
        // Cơ sở chọn trong form (mặc định cơ sở đang chọn ở góc trên); bỏ trống = quản lý chung
        ...(branchScope.enabled && branchId ? { branchId } : {}),
      });
      return res.data;
    },
    onSuccess: (res) => {
      toast.success(isEdit ? 'Đã cập nhật nhân viên' : 'Đã tạo tài khoản nhân viên', res.message);
      queryClient.invalidateQueries({ queryKey: ['staff-accounts'] });
      queryClient.invalidateQueries({ queryKey: ['partner-my-branches'] });
      queryClient.invalidateQueries({ queryKey: ['shift-staff-options'] });
      onClose();
    },
    onError: (error) =>
      toast.error(isEdit ? 'Cập nhật thất bại' : 'Tạo tài khoản thất bại', getErrorMessage(error)),
  });

  const validate = () => {
    const next: Record<string, string> = {};
    if (!isEdit) {
      if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'Email không hợp lệ';
      if (form.password.length < 6) next.password = 'Mật khẩu tối thiểu 6 ký tự';
      setErrors(next);
      return Object.keys(next).length === 0;
    }
    if (!form.fullName.trim()) next.fullName = 'Vui lòng nhập họ và tên';
    const phone = form.phone.replace(/\s/g, '');
    if (phone && !PHONE_PATTERN.test(phone))
      next.phone = 'Số điện thoại không hợp lệ (VD: 0901234567)';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (validate()) mutation.mutate();
  };

  const branchName = branchId ? branchScope.branchName(branchId) : null;

  return (
    <Dialog
      open={open}
      onClose={() => !mutation.isPending && onClose()}
      title={isEdit ? 'Sửa thông tin nhân viên' : 'Tạo tài khoản nhân viên'}
      description={
        isEdit
          ? 'Email đăng nhập giữ nguyên. Đổi cơ sở có hiệu lực ngay ở lần thao tác tiếp theo.'
          : 'Nhân viên đăng nhập bằng email và mật khẩu này. Họ tên, chức vụ bổ sung sau bằng nút Sửa.'
      }
      className="max-w-lg"
    >
      {!isEdit ? (
        <form className="space-y-4" onSubmit={submit} noValidate>
          <Input
            id="staff-email"
            label="Tài khoản (email đăng nhập)"
            type="email"
            autoComplete="off"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
            maxLength={400}
            placeholder="nhanvien@email.com"
            error={errors.email}
            required
          />
          <PasswordInput
            id="staff-password"
            label="Mật khẩu"
            autoComplete="new-password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            maxLength={100}
            placeholder="Tối thiểu 6 ký tự"
            error={errors.password}
            required
          />
          {branchScope.enabled && (
            <div className="space-y-2">
              <BranchSelectField
                id="staff-create-branch"
                label="Cơ sở làm việc"
                emptyLabel="Quản lý chung (mọi cơ sở)"
                value={branchId}
                onChange={setBranchId}
              />
              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                <Info className="mt-0.5 size-3.5 shrink-0 text-neon" aria-hidden />
                {branchName
                  ? `Nhân viên chỉ làm việc trong cơ sở ${branchName}.`
                  : 'Quản lý chung: nhân viên làm việc được ở mọi cơ sở.'}
              </p>
            </div>
          )}
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={onClose} disabled={mutation.isPending}>
              Đóng
            </Button>
            <Button type="submit" isLoading={mutation.isPending}>
              Tạo tài khoản
            </Button>
          </div>
        </form>
      ) : (
        <form className="space-y-4" onSubmit={submit} noValidate>
          <Input
            id="staff-fullname"
            label="Họ và tên"
            value={form.fullName}
            onChange={(event) => setForm({ ...form, fullName: event.target.value })}
            maxLength={400}
            placeholder="Nguyễn Văn A"
            error={errors.fullName}
            required
          />
          <p className="flex items-center gap-2 rounded-sm border border-line bg-ink px-3.5 py-2.5 text-sm text-muted">
            <Mail className="size-4 shrink-0 text-neon" aria-hidden />
            <span className="truncate">{form.email}</span>
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="staff-phone"
              label="Số điện thoại"
              type="tel"
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
              maxLength={30}
              placeholder="Không bắt buộc"
              error={errors.phone}
            />
            <Input
              id="staff-jobtitle"
              label="Chức vụ"
              value={form.jobTitle}
              onChange={(event) => setForm({ ...form, jobTitle: event.target.value })}
              maxLength={100}
              placeholder="VD: Lễ tân"
            />
          </div>
          <div className="-mt-2 flex flex-wrap gap-1.5" aria-label="Gợi ý chức vụ">
            {JOB_TITLE_SUGGESTIONS.map((title) => (
              <button
                key={title}
                type="button"
                onClick={() => setForm({ ...form, jobTitle: title })}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors',
                  form.jobTitle === title
                    ? 'border-neon bg-neon/10 text-neon'
                    : 'border-line text-muted hover:border-neon/40 hover:text-chalk',
                )}
              >
                {title}
              </button>
            ))}
          </div>

          {branchScope.enabled && (
            <div className="space-y-2">
              <BranchSelectField
                id="staff-branch"
                label="Cơ sở làm việc"
                emptyLabel="Quản lý chung (mọi cơ sở)"
                value={branchId}
                onChange={setBranchId}
              />
              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                <Info className="mt-0.5 size-3.5 shrink-0 text-neon" aria-hidden />
                {branchName
                  ? `Nhân viên chỉ thao tác trong cơ sở ${branchName}: check-in, phòng tập, PT và ca làm đều khoá theo cơ sở này.`
                  : 'Quản lý chung: nhân viên chọn cơ sở ở góc trên và làm việc được ở mọi cơ sở.'}
              </p>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={onClose} disabled={mutation.isPending}>
              Đóng
            </Button>
            <Button type="submit" isLoading={mutation.isPending}>
              Lưu thay đổi
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
