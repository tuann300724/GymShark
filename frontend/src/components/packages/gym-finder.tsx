'use client';

import React, { useMemo, useState } from 'react';
import { Building2, ExternalLink, MapPin, Navigation, Phone, Search, X } from 'lucide-react';
import type { GymTier, PublicPartnerBranch } from '@/services/types';
import { GYM_TIERS, gymTierLabel } from '@/lib/package-options';
import { EmptyState } from '@/components/ui/empty-state';
import { cn } from '@/lib/utils';

const normalize = (value: string) =>
  value.toLocaleLowerCase('vi').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

/** "…, Thành phố Biên Hòa, Tỉnh Đồng Nai" → "Biên Hòa, Đồng Nai" (2 cấp hành chính cuối) */
function shortArea(address?: string | null) {
  const parts = (address ?? '')
    .split(',')
    .map((s) => s.trim().replace(/^(thành phố|tp\.?|tỉnh|quận|thị xã)\s+/i, ''))
    .filter((s) => s && !/^\d+$/.test(s) && !/^việt nam$/i.test(s));
  return parts.slice(-2).join(', ');
}

type TierFilter = 'ALL' | GymTier;

/**
 * Khu "Tìm phòng gym" trang Gói tập: danh sách + tìm kiếm + lọc hạng bên trái,
 * bản đồ lớn bên phải (Google Maps nhúng, ưu tiên toạ độ đối tác đã ghim).
 */
export function GymFinder({ branches }: { branches: PublicPartnerBranch[] }) {
  const [search, setSearch] = useState('');
  const [tier, setTier] = useState<TierFilter>('ALL');
  const [focusedId, setFocusedId] = useState('');

  const tierCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    branches.forEach((b) => {
      const key = b.partner.gymTier ?? 'NONE';
      counts[key] = (counts[key] ?? 0) + 1;
    });
    return counts;
  }, [branches]);

  const matching = branches.filter((b) => {
    if (tier !== 'ALL' && b.partner.gymTier !== tier) return false;
    const q = normalize(search.trim());
    if (!q) return true;
    return normalize(`${b.name} ${b.partner.businessName} ${b.address || ''}`).includes(q);
  });
  const selected = matching.find((b) => b.id === focusedId) || matching[0];

  const mapQuery = selected
    ? selected.latitude != null && selected.longitude != null
      ? `${selected.latitude},${selected.longitude}`
      : `${selected.address || selected.name}, ${selected.partner.businessName}, Việt Nam`
    : '';
  const embedUrl = mapQuery
    ? `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&z=16&output=embed`
    : '';
  const openUrl = mapQuery
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`
    : '';
  const directionsUrl = mapQuery
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapQuery)}`
    : '';

  const tierChips: { value: TierFilter; label: string; count: number }[] = [
    { value: 'ALL', label: 'Tất cả', count: branches.length },
    ...GYM_TIERS.map((t) => ({
      value: t.value,
      label: t.shortLabel,
      count: tierCounts[t.value] ?? 0,
    })),
  ];

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="grid lg:h-[620px] lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        {/* ---------- Danh sách ---------- */}
        <div className="order-2 flex min-h-0 flex-col border-line lg:order-1 lg:border-r">
          <div className="space-y-3 border-b border-line p-4">
            <label className="relative block">
              <Search className="pointer-events-none absolute inset-y-0 left-3.5 my-auto size-4 text-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tên phòng gym, quận, thành phố..."
                aria-label="Tìm phòng gym theo tên hoặc địa chỉ"
                className="h-11 w-full rounded-xl border border-line bg-ink pl-10 pr-9 text-sm text-chalk placeholder:text-muted focus:border-neon/70 focus:outline-none focus:ring-2 focus:ring-neon/40 [&::-webkit-search-cancel-button]:hidden"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Xoá từ khoá"
                  className="absolute inset-y-0 right-2 my-auto flex size-7 items-center justify-center rounded-full text-muted hover:bg-line/50 hover:text-chalk"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </label>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo hạng phòng">
              {tierChips.map((chip) => (
                <button
                  key={chip.value}
                  type="button"
                  aria-pressed={tier === chip.value}
                  onClick={() => setTier(chip.value)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                    tier === chip.value
                      ? 'border-neon bg-neon text-ink'
                      : 'border-line text-muted hover:border-neon/50 hover:text-chalk',
                  )}
                >
                  {chip.label}
                  <span
                    className={cn(
                      'rounded-full px-1.5 text-[10px]',
                      tier === chip.value ? 'bg-ink/15' : 'bg-line/60',
                    )}
                  >
                    {chip.count}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted" aria-live="polite">
              Tìm thấy <b className="text-chalk">{matching.length}</b> / {branches.length} cơ sở
            </p>
          </div>

          {matching.length ? (
            <ul className="max-h-[420px] min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5 lg:max-h-none">
              {matching.map((b) => {
                const active = selected?.id === b.id;
                return (
                  <li key={b.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFocusedId(b.id)}
                      className={cn(
                        'group flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors',
                        active
                          ? 'border-neon/60 bg-neon/10'
                          : 'border-transparent hover:border-line hover:bg-ink/60',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border',
                          active
                            ? 'border-neon/50 bg-neon/15 text-neon'
                            : 'border-line bg-ink text-muted group-hover:text-chalk',
                        )}
                      >
                        <Building2 className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-chalk">
                            {b.name}
                          </span>
                          {b.partner.gymTier && (
                            <span className="shrink-0 rounded-full border border-neon/30 bg-neon/10 px-1.5 py-px text-[10px] font-semibold text-neon">
                              {gymTierLabel(b.partner.gymTier)}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] uppercase tracking-wider text-muted">
                          {b.partner.businessName}
                        </span>
                        {b.address && (
                          <span className="mt-1 flex items-center gap-1 text-xs text-muted">
                            <MapPin className="size-3 shrink-0" />
                            <span className="truncate">{shortArea(b.address)}</span>
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex-1 p-4">
              <EmptyState
                icon={MapPin}
                title="Không tìm thấy phòng gym phù hợp"
                description="Thử tên phòng gym, khu vực khác hoặc chọn “Tất cả” hạng."
                className="border-0 bg-transparent"
              />
            </div>
          )}
        </div>

        {/* ---------- Bản đồ ---------- */}
        <div className="relative order-1 bg-ink sm:h-[460px] lg:order-2 lg:h-full">
          {selected ? (
            <>
              <iframe
                key={selected.id}
                title={`Bản đồ vị trí ${selected.name}`}
                src={embedUrl}
                className="block h-[340px] w-full border-0 sm:absolute sm:inset-0 sm:h-full"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
              {/* Thẻ thông tin cơ sở: dưới bản đồ trên điện thoại, nổi trên bản đồ từ sm */}
              <div className="border-b border-line bg-surface p-4 sm:absolute sm:left-4 sm:top-4 sm:max-w-md sm:rounded-xl sm:border sm:bg-surface/95 sm:shadow-2xl sm:backdrop-blur-md">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-neon">
                      {selected.partner.businessName}
                      {selected.partner.gymTier
                        ? ` · Hạng ${gymTierLabel(selected.partner.gymTier)}`
                        : ''}
                    </p>
                    <p className="mt-1 font-display text-lg font-bold uppercase leading-tight text-chalk">
                      {selected.name}
                    </p>
                  </div>
                </div>
                {selected.address && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-muted">
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-neon" />
                    {selected.address}
                  </p>
                )}
                {selected.phone && (
                  <a
                    href={`tel:${selected.phone}`}
                    className="mt-1.5 flex items-center gap-1.5 text-xs text-muted hover:text-chalk"
                  >
                    <Phone className="size-3.5 shrink-0 text-neon" />
                    {selected.phone}
                  </a>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <a
                    href={directionsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neon px-3.5 text-xs font-bold text-ink transition-colors hover:bg-neon-hover"
                  >
                    <Navigation className="size-3.5" /> Chỉ đường
                  </a>
                  <a
                    href={openUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3.5 text-xs font-semibold text-chalk transition-colors hover:border-neon/50"
                  >
                    Mở Google Maps <ExternalLink className="size-3.5" />
                  </a>
                </div>
              </div>
            </>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted">
              Chọn một cơ sở để xem bản đồ
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
