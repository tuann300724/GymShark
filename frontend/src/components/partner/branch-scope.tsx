'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Lock } from 'lucide-react';
import { Select } from '@/components/ui/select';
import {
  getSelectedBranchId,
  PARTNER_BRANCH_EVENT,
  setSelectedBranchId,
} from '@/lib/partner-branch';
import { cn } from '@/lib/utils';
import { partnerApi, type BranchBrief } from '@/services/partner.service';

/** Đang ở khu đối tác (/partner/...) — trang admin dùng chung chỉ hiện phần cơ sở ở khu này */
export function useIsPartnerArea() {
  return usePathname()?.startsWith('/partner') ?? false;
}

/**
 * Phạm vi cơ sở của tài khoản đối tác: danh sách cơ sở, cơ sở bị khoá (nhân viên),
 * cơ sở đang chọn ở header. `currentBranchId` = cơ sở đang làm việc (khoá ?? đang chọn).
 */
export function usePartnerBranchScope() {
  const isPartnerArea = useIsPartnerArea();
  const query = useQuery({
    queryKey: ['partner-branch-scope'],
    queryFn: partnerApi.getMyBranchScope,
    enabled: isPartnerArea,
    staleTime: 5 * 60_000,
  });
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    setSelected(getSelectedBranchId());
    const onChange = (event: Event) => setSelected((event as CustomEvent<string | null>).detail);
    window.addEventListener(PARTNER_BRANCH_EVENT, onChange);
    return () => window.removeEventListener(PARTNER_BRANCH_EVENT, onChange);
  }, []);

  const branches = useMemo(() => query.data?.branches ?? [], [query.data]);
  const locked = query.data?.lockedBranchId ?? null;

  // Cơ sở đã lưu không còn thuộc doanh nghiệp (bị xoá) → về "Tất cả cơ sở"
  useEffect(() => {
    if (query.data && selected && !branches.some((b) => b.id === selected)) {
      setSelectedBranchId(null);
    }
  }, [query.data, selected, branches]);

  const branchName = useCallback(
    (id?: string | null) => branches.find((b) => b.id.toLowerCase() === id?.toLowerCase())?.name,
    [branches],
  );

  return {
    enabled: isPartnerArea && branches.length > 0,
    isOwner: query.data?.isOwner ?? false,
    branches,
    lockedBranchId: locked,
    selectedBranchId: locked ? null : selected,
    currentBranchId: locked ?? selected,
    branchName,
  };
}

/** Ô chọn cơ sở trên header khu đối tác */
export function BranchSwitcher() {
  const queryClient = useQueryClient();
  const scope = usePartnerBranchScope();
  if (!scope.enabled) return null;

  if (scope.lockedBranchId) {
    return (
      <span
        className="hidden items-center gap-1.5 rounded-full border border-line bg-ink px-3 py-1.5 text-[11px] font-semibold text-chalk md:inline-flex"
        title="Tài khoản của bạn được gắn với cơ sở này"
      >
        <Lock className="size-3 text-neon" />
        {scope.branchName(scope.lockedBranchId) ?? 'Cơ sở của bạn'}
      </span>
    );
  }

  return (
    <label className="hidden items-center gap-1.5 md:flex">
      <Building2 className="size-4 shrink-0 text-neon" aria-hidden />
      <span className="sr-only">Cơ sở đang làm việc</span>
      <select
        value={scope.selectedBranchId ?? ''}
        onChange={(event) => {
          setSelectedBranchId(event.target.value || null);
          // Mọi danh sách tải lại theo cơ sở mới
          queryClient.invalidateQueries();
        }}
        className="max-w-[200px] truncate rounded-full border border-line bg-ink px-3 py-1.5 text-[11px] font-semibold text-chalk focus:border-neon/70 focus:outline-none [&>option]:bg-surface"
      >
        <option value="">Tất cả cơ sở</option>
        {scope.branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
            {b.status !== 'ACTIVE' ? ' (tạm ngưng)' : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Ô chọn cơ sở trong form (nhân viên, PT, hội viên, phòng tập). Chỉ hiện ở khu đối tác.
 * Nhân viên bị khoá cơ sở → hiển thị cố định cơ sở của họ.
 */
export function BranchSelectField({
  value,
  onChange,
  label = 'Cơ sở',
  emptyLabel = 'Chưa gán cơ sở',
  id = 'branchId',
}: {
  value: string | null | undefined;
  onChange: (branchId: string | null) => void;
  label?: string;
  emptyLabel?: string;
  id?: string;
}) {
  const scope = usePartnerBranchScope();
  if (!scope.enabled) return null;
  const locked = scope.lockedBranchId;
  return (
    <Select
      id={id}
      label={label}
      value={locked ?? value ?? ''}
      disabled={Boolean(locked)}
      onChange={(event) => onChange(event.target.value || null)}
      options={[
        ...(locked ? [] : [{ value: '', label: emptyLabel }]),
        ...scope.branches.map((b) => ({
          value: b.id,
          label: b.status === 'ACTIVE' ? b.name : `${b.name} (tạm ngưng)`,
        })),
      ]}
    />
  );
}

/** Nhãn cơ sở trong danh sách */
export function BranchLabel({
  branch,
  emptyLabel = 'Chưa gán',
  className,
}: {
  branch?: BranchBrief | null;
  emptyLabel?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex max-w-[160px] items-center gap-1 truncate text-xs',
        branch ? 'text-chalk' : 'text-muted',
        className,
      )}
      title={branch?.name ?? emptyLabel}
    >
      <Building2 className="size-3 shrink-0 text-neon" aria-hidden />
      <span className="truncate">{branch?.name ?? emptyLabel}</span>
    </span>
  );
}
