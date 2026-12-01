import React from 'react';
import { cn } from '@/lib/utils';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: { value: string; label: string }[];
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, label, error, id, options, ...props }, ref) => {
    const inputId = id || props.name;
    return (
      // Cùng bố cục với Input (nhãn chữ in hoa nhỏ, ô cao 44px) để form đồng nhất
      <div className="w-full min-w-0 space-y-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="text-xs font-semibold uppercase tracking-wider text-muted"
          >
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={inputId}
          className={cn(
            'h-11 w-full rounded-[10px] border bg-ink px-3.5 text-sm text-chalk [&>option]:bg-surface [&>option]:text-chalk',
            'focus:outline-none focus:ring-2 focus:ring-neon/70 focus:border-neon/70 transition-shadow',
            error ? 'border-danger' : 'border-line',
            className,
          )}
          {...props}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      </div>
    );
  },
);

Select.displayName = 'Select';
