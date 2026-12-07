import React, { useLayoutEffect, useReducer, useRef } from 'react';
import { Input, type InputProps } from '@/components/ui/input';
import { cn, formatNumber } from '@/lib/utils';

interface MoneyInputProps extends Omit<
  InputProps,
  'value' | 'onChange' | 'type' | 'min' | 'max' | 'step'
> {
  /** Số tiền thô, VD "5000" (chuỗi rỗng = chưa nhập) */
  value: string | number | null | undefined;
  /** Trả về số tiền thô, không có dấu chấm: "5000" */
  onValueChange: (value: string) => void;
}

/** Ô nhập tiền: gõ 5000 → hiện "5.000" kèm đơn vị VND. Chỉ nhận số nguyên. */
export function MoneyInput({ value, onValueChange, className, ...props }: MoneyInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const digitsAfterCaret = useRef<number | null>(null);
  const [, rerender] = useReducer((n: number) => n + 1, 0);

  const display = value === '' || value == null ? '' : formatNumber(value);

  // Dấu chấm được thêm/bớt khi gõ → giữ con trỏ đúng chỗ theo số chữ số nằm bên phải
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || digitsAfterCaret.current === null) return;
    let position = el.value.length;
    for (let left = digitsAfterCaret.current; position > 0; position--) {
      if (/\d/.test(el.value[position - 1]) && left-- === 0) break;
    }
    digitsAfterCaret.current = null;
    el.setSelectionRange(position, position);
  });

  return (
    <Input
      {...props}
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={display}
      className={cn('pr-14', className)}
      onChange={(e) => {
        const { value: text, selectionStart } = e.target;
        digitsAfterCaret.current = text
          .slice(selectionStart ?? text.length)
          .replace(/\D/g, '').length;
        onValueChange(
          text
            .replace(/\D/g, '')
            .replace(/^0+(?=\d)/, '')
            .slice(0, 12),
        );
        rerender();
      }}
      suffix="VND"
    />
  );
}
