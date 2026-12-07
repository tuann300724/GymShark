'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  beverageApi,
  type BeverageProduct,
  type BeverageSale,
  type BeverageSalePayload,
} from '@/services/beverage.service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { Dialog } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { EmptyState } from '@/components/ui/empty-state';
import { useToast } from '@/components/ui/toast';
import { cn, formatCurrency, formatDateTime } from '@/lib/utils';
import { paymentApi } from '@/services/payment.service';
import { PRODUCT_GROUPS, type ProductGroup } from '@/lib/product-groups';
import { ShiftRequiredNotice, useShiftGate } from '@/components/shifts/shift-clock';
import { payosBank, payosQrUrl, type PayosLink } from '@/services/payos.service';
import {
  CounterBankPanel,
  CounterTransferNotice,
  useCounterPayos,
} from '@/components/payos/counter-transfer';
import type { BankInfo } from '@/services/types';
import {
  CheckCircle2,
  Minus,
  Plus,
  Printer,
  Copy,
  Search,
  ShoppingCart,
  UserRound,
  X,
} from 'lucide-react';
import {
  buildBeverageReceiptHtml,
  printBeverageReceipt,
} from '@/components/beverages/beverage-receipt';

interface Member {
  id: string;
  code: string;
  fullName: string;
  phone: string;
  email: string | null;
}

interface CartLine {
  product: BeverageProduct;
  quantity: number;
}

function message(error: unknown) {
  const data = (error as { response?: { data?: { message?: string | string[] } } })?.response?.data;
  return Array.isArray(data?.message)
    ? data.message.join(', ')
    : data?.message || 'Không thể hoàn tất yêu cầu.';
}

export default function BeveragePosPage() {
  const queryClient = useQueryClient();
  // Nhân viên phòng gym đối tác phải vào ca mới bán được
  const shiftGate = useShiftGate();
  const toast = useToast();
  const [memberSearch, setMemberSearch] = useState('');
  const [member, setMember] = useState<Member | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [productGroup, setProductGroup] = useState<ProductGroup | ''>('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK_TRANSFER'>('CASH');
  const [receipt, setReceipt] = useState<BeverageSale | null>(null);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [paymentIntent, setPaymentIntent] = useState<{
    fingerprint: string;
    requestId: string;
    cassoReference: string;
  } | null>(null);
  const handledCassoRequestRef = useRef<string | null>(null);

  const counterPayos = useCounterPayos(paymentMethod === 'BANK_TRANSFER');
  // Tài khoản Gym Master: chỉ dùng cho quầy Gym Master, không dùng cho phòng gym đối tác
  const bankInfoQuery = useQuery<BankInfo>({
    queryKey: ['payment-bank-info'],
    queryFn: paymentApi.getBankInfo,
    enabled: paymentMethod === 'BANK_TRANSFER' && !counterPayos.isPartner,
    retry: 0,
  });
  const { data: members, isFetching: membersLoading } = useQuery({
    queryKey: ['beverage-member-search', memberSearch],
    queryFn: () => beverageApi.searchMembers(memberSearch),
    enabled: memberSearch.trim().length >= 2,
    retry: 0,
  });
  const {
    data: products,
    isLoading: productsLoading,
    isError: productsError,
    refetch,
  } = useQuery({
    queryKey: ['beverage-pos-products', productSearch, productGroup],
    queryFn: () =>
      beverageApi.products({
        search: productSearch || undefined,
        productGroup: productGroup || undefined,
        limit: 100,
      }),
    retry: 0,
  });
  const { data: sales } = useQuery({
    queryKey: ['beverage-sales'],
    queryFn: () => beverageApi.sales({ limit: 20 }),
    retry: 0,
  });
  const saleMutation = useMutation({
    mutationFn: beverageApi.createSale,
    onSuccess: (sale) => {
      toast.success('Thanh toán thành công', `${sale.code} · ${formatCurrency(sale.totalAmount)}`);
      setReceipt(sale);
      setCart([]);
      setMember(null);
      setMemberSearch('');
      setDiscount('0');
      setPaymentIntent(null);
      queryClient.invalidateQueries({ queryKey: ['beverage-sales'] });
      queryClient.invalidateQueries({ queryKey: ['beverage-pos-products'] });
      queryClient.invalidateQueries({ queryKey: ['beverage-stock'] });
      queryClient.invalidateQueries({ queryKey: ['beverage-dashboard'] });
    },
    onError: (error) => toast.error('Thanh toán thất bại', message(error)),
  });

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.quantity * line.product.sellingPrice, 0),
    [cart],
  );
  const discountAmount = Number(discount || 0);
  const total = Math.max(0, subtotal - discountAmount);
  const orderFingerprint = useMemo(
    () =>
      JSON.stringify({
        memberId: member?.id,
        paymentMethod,
        discountAmount,
        items: cart.map((line) => [line.product.id, line.quantity]),
      }),
    [cart, discountAmount, member?.id, paymentMethod],
  );
  useEffect(() => {
    if (!member || !cart.length) {
      setPaymentIntent(null);
      return;
    }
    if (paymentIntent?.fingerprint === orderFingerprint) return;
    setPaymentIntent({
      fingerprint: orderFingerprint,
      requestId: crypto.randomUUID(),
      cassoReference: `NUOC${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
    });
  }, [cart.length, member, orderFingerprint, paymentIntent?.fingerprint]);
  const activePaymentIntent =
    paymentIntent?.fingerprint === orderFingerprint ? paymentIntent : null;
  const salePayload = useMemo<BeverageSalePayload | null>(
    () =>
      member && activePaymentIntent && cart.length
        ? {
            requestId: activePaymentIntent.requestId,
            ...(paymentMethod === 'BANK_TRANSFER'
              ? { cassoReference: activePaymentIntent.cassoReference }
              : {}),
            memberId: member.id,
            paymentMethod,
            discountAmount,
            items: cart.map((line) => ({
              productId: line.product.id,
              quantity: line.quantity,
            })),
          }
        : null,
    [activePaymentIntent, cart, discountAmount, member, paymentMethod],
  );
  // payOS: đơn vị bán đã kết nối → QR payOS động (tiền vào tài khoản payOS của đơn vị bán)
  const payosSaleQuery = useQuery({
    queryKey: [
      'beverage-payos-link',
      activePaymentIntent?.requestId,
      total,
      counterPayos.connected,
    ],
    queryFn: () => beverageApi.payosLink(salePayload!),
    enabled: paymentMethod === 'BANK_TRANSFER' && !!salePayload && total > 0 && !shiftGate.blocked,
    retry: 0,
    staleTime: Infinity,
  });
  const payosLink = payosSaleQuery.data?.enabled ? (payosSaleQuery.data as PayosLink) : null;
  // Phòng gym đối tác chưa có payOS → nhận chuyển khoản tại quầy, nhân viên tự xác nhận
  const counterSale =
    counterPayos.isPartner && payosSaleQuery.data?.enabled === false ? payosSaleQuery.data : null;
  const bankInfo = payosLink
    ? payosBank(payosLink)
    : counterPayos.isPartner
      ? undefined
      : bankInfoQuery.data;
  const transferContent = payosLink
    ? payosLink.description
    : member && activePaymentIntent
      ? `GYM ${member.code} ${activePaymentIntent.cassoReference}`
      : '';
  const qrUrl = payosLink
    ? payosQrUrl(payosLink)
    : bankInfo && transferContent && cart.length > 0 && total > 0
      ? `https://img.vietqr.io/image/${encodeURIComponent(bankInfo.shortName)}-${encodeURIComponent(bankInfo.accountNumber)}-qr_only.svg?amount=${Math.round(total)}&addInfo=${encodeURIComponent(transferContent)}&accountName=${encodeURIComponent(bankInfo.accountName)}`
      : null;
  const transferCheckQuery = useQuery({
    queryKey: ['beverage-casso-check', activePaymentIntent?.requestId],
    queryFn: () => beverageApi.verifySaleTransfer(salePayload!),
    enabled:
      paymentMethod === 'BANK_TRANSFER' &&
      !!salePayload &&
      !!bankInfo &&
      !payosSaleQuery.isLoading &&
      !shiftGate.blocked,
    retry: 0,
    refetchInterval: (query) => (query.state.data?.matched ? false : 5000),
    refetchIntervalInBackground: true,
  });
  const addProduct = (product: BeverageProduct) => {
    const stock = product.stockQuantity ?? 0;
    if (stock <= 0) {
      toast.error('Sản phẩm hết hàng', 'Không thể thêm sản phẩm đã hết tồn kho.');
      return;
    }
    setCart((current) => {
      const line = current.find((item) => item.product.id === product.id);
      if (line && line.quantity >= stock) {
        toast.error('Không đủ tồn kho', `Chỉ còn ${stock} ${product.unit}.`);
        return current;
      }
      return line
        ? current.map((item) =>
            item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item,
          )
        : [...current, { product, quantity: 1 }];
    });
  };
  const changeQuantity = (productId: string, delta: number) => {
    setCart((current) =>
      current.flatMap((line) => {
        if (line.product.id !== productId) return [line];
        const quantity = line.quantity + delta;
        if (quantity <= 0) return [];
        if (quantity > (line.product.stockQuantity ?? 0)) {
          toast.error(
            'Không đủ tồn kho',
            `Chỉ còn ${line.product.stockQuantity ?? 0} ${line.product.unit}.`,
          );
          return [line];
        }
        return [{ ...line, quantity }];
      }),
    );
  };
  const checkout = (counterConfirmed = false) => {
    if (!member)
      return toast.error('Chưa chọn hội viên', 'Tìm và chọn hội viên trước khi thanh toán.');
    if (!cart.length) return toast.error('Hóa đơn chưa đủ thông tin', 'Chọn ít nhất một sản phẩm.');
    if (discountAmount < 0 || discountAmount > subtotal)
      return toast.error('Giảm giá không hợp lệ', 'Giảm giá không được lớn hơn tổng tiền hàng.');
    if (!salePayload) {
      return toast.error('Đang chuẩn bị hóa đơn', 'Vui lòng thử lại sau giây lát.');
    }
    saleMutation.mutate(counterConfirmed ? { ...salePayload, counterConfirmed } : salePayload);
  };
  useEffect(() => {
    if (
      paymentMethod !== 'BANK_TRANSFER' ||
      !transferCheckQuery.data?.matched ||
      !salePayload ||
      saleMutation.isPending ||
      handledCassoRequestRef.current === salePayload.requestId
    ) {
      return;
    }
    handledCassoRequestRef.current = salePayload.requestId;
    saleMutation.mutate(salePayload);
  }, [paymentMethod, saleMutation, salePayload, transferCheckQuery.data?.matched]);

  return (
    <div className="space-y-5">
      <ShiftRequiredNotice gate={shiftGate} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="meta-label">Quầy lễ tân</p>
          <h1 className="mt-1 font-display text-3xl font-bold uppercase text-chalk">
            Bán hàng tại quầy
          </h1>
        </div>
        <Button variant="outline" onClick={() => setHistoryOpen((open) => !open)}>
          <ShoppingCart className="size-4" />
          {historyOpen ? 'Ẩn lịch sử' : 'Lịch sử bán'}
        </Button>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Hội viên</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="relative">
                <Input
                  label="Tìm hội viên"
                  placeholder="Tên, mã hội viên hoặc điện thoại"
                  value={member ? `${member.fullName} · ${member.code}` : memberSearch}
                  onChange={(e) => {
                    setMember(null);
                    setMemberSearch(e.target.value);
                  }}
                />
                {memberSearch.trim().length >= 2 && !member && (
                  <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-xl border border-line bg-surface shadow-xl">
                    {membersLoading ? (
                      <p className="p-3 text-xs text-muted">Đang tìm hội viên...</p>
                    ) : members?.length ? (
                      members.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="block w-full border-b border-line px-3 py-2 text-left hover:bg-ink"
                          onClick={() => {
                            setMember(item);
                            setMemberSearch('');
                          }}
                        >
                          <span className="block text-sm font-semibold text-chalk">
                            {item.fullName}
                          </span>
                          <span className="text-xs text-muted">
                            {item.code} · {item.phone}
                          </span>
                        </button>
                      ))
                    ) : (
                      <p className="p-3 text-xs text-muted">
                        Không tìm thấy hội viên đang hoạt động.
                      </p>
                    )}
                  </div>
                )}
              </div>
              {member && (
                <div className="flex items-center justify-between rounded-xl border border-neon/25 bg-neon/5 p-3 sm:col-span-2">
                  <div className="flex items-center gap-3">
                    <UserRound className="size-5 text-neon" />
                    <div>
                      <p className="font-semibold text-chalk">{member.fullName}</p>
                      <p className="text-xs text-muted">
                        {member.code} · {member.phone}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Bỏ chọn hội viên"
                    onClick={() => setMember(null)}
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Chọn sản phẩm</CardTitle>
              <div className="w-full max-w-xs">
                <Input
                  aria-label="Tìm sản phẩm"
                  placeholder="Tên hoặc mã sản phẩm..."
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo nhóm hàng">
                {[{ value: '' as const, short: 'Tất cả' }, ...PRODUCT_GROUPS].map((g) => (
                  <button
                    key={g.value || 'all'}
                    type="button"
                    aria-pressed={productGroup === g.value}
                    onClick={() => setProductGroup(g.value)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                      productGroup === g.value
                        ? 'border-neon bg-neon text-ink'
                        : 'border-line text-muted hover:border-neon/50 hover:text-chalk',
                    )}
                  >
                    {g.short}
                  </button>
                ))}
              </div>
              {productsLoading ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Skeleton className="h-24" />
                  <Skeleton className="h-24" />
                </div>
              ) : productsError ? (
                <ErrorState title="Không tải được sản phẩm" onRetry={refetch} />
              ) : !products?.data.length ? (
                <EmptyState
                  icon={Search}
                  title="Không có sản phẩm phù hợp"
                  description="Thử từ khóa khác."
                />
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {products.data
                    .filter((product) => product.status === 'ACTIVE')
                    .map((product) => {
                      const stock = product.stockQuantity ?? 0;
                      return (
                        <button
                          key={product.id}
                          type="button"
                          disabled={stock <= 0}
                          onClick={() => addProduct(product)}
                          className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-line p-3 text-left transition-colors hover:border-neon/40 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-chalk">
                              {product.name}
                            </span>
                            <span className="block text-xs text-muted">
                              {product.code} · Còn {stock} {product.unit}
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block font-bold text-neon">
                              {formatCurrency(product.sellingPrice)}
                            </span>
                            <Plus className="ml-auto mt-1 size-4 text-muted" />
                          </span>
                        </button>
                      );
                    })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Hóa đơn tạm tính ({cart.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!cart.length ? (
              <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
                Chọn sản phẩm để tạo hóa đơn.
              </p>
            ) : (
              <div className="max-h-[360px] space-y-3 overflow-y-auto">
                {cart.map((line) => (
                  <div
                    key={line.product.id}
                    className="flex items-center justify-between gap-2 border-b border-line pb-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-chalk">
                        {line.product.name}
                      </p>
                      <p className="text-xs text-muted">
                        {formatCurrency(line.product.sellingPrice)} / {line.product.unit}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Giảm số lượng"
                        onClick={() => changeQuantity(line.product.id, -1)}
                      >
                        <Minus className="size-3" />
                      </Button>
                      <span className="w-6 text-center text-sm text-chalk">{line.quantity}</span>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Tăng số lượng"
                        onClick={() => changeQuantity(line.product.id, 1)}
                      >
                        <Plus className="size-3" />
                      </Button>
                    </div>
                    <span className="min-w-24 shrink-0 text-right text-sm font-semibold text-chalk">
                      {formatCurrency(line.quantity * line.product.sellingPrice)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-3 border-t border-line pt-4">
              <div className="flex justify-between text-sm text-muted">
                <span>Tạm tính</span>
                <span className="text-chalk">{formatCurrency(subtotal)}</span>
              </div>
              <MoneyInput
                label="Giảm giá"
                value={discount}
                onValueChange={(value) => setDiscount(value)}
              />
              <Select
                label="Phương thức thanh toán"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                options={[
                  { value: 'CASH', label: 'Tiền mặt' },
                  { value: 'BANK_TRANSFER', label: 'Chuyển khoản' },
                ]}
              />
              {paymentMethod === 'BANK_TRANSFER' && counterPayos.isPartner && (
                <CounterTransferNotice payos={counterPayos} result="hoàn tất hóa đơn" />
              )}
              {paymentMethod === 'BANK_TRANSFER' && counterSale && total > 0 && (
                <>
                  <CounterBankPanel
                    bank={counterSale.counterBank ?? null}
                    amount={total}
                    content={transferContent}
                  />
                  <p className="text-center text-[11px] text-muted">
                    Chỉ bấm khi đã thấy tiền vào tài khoản. Hóa đơn được tạo và trừ kho ngay.
                  </p>
                  <Button
                    className="w-full"
                    isLoading={saleMutation.isPending}
                    disabled={!salePayload || shiftGate.blocked}
                    onClick={() => checkout(true)}
                  >
                    <CheckCircle2 className="size-4" /> Đã nhận tiền chuyển khoản
                  </Button>
                </>
              )}
              {paymentMethod === 'BANK_TRANSFER' && !counterSale && (
                <div className="space-y-3 rounded-xl border border-line bg-ink p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-chalk">
                      {counterPayos.connected === false && counterPayos.isPartner
                        ? 'Thông tin chuyển khoản'
                        : 'Quét QR chuyển khoản'}
                    </p>
                    <span className="text-xs text-muted">
                      {bankInfo?.bankName || 'Chuyển khoản'}
                    </span>
                  </div>
                  {payosSaleQuery.isLoading || (!payosLink && bankInfoQuery.isLoading) ? (
                    <p className="text-xs text-muted">Đang tải thông tin ngân hàng...</p>
                  ) : counterPayos.isPartner && payosSaleQuery.isError ? (
                    <div className="space-y-2 text-xs text-danger">
                      <p>{message(payosSaleQuery.error)}</p>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void payosSaleQuery.refetch()}
                      >
                        Tải lại
                      </Button>
                    </div>
                  ) : !payosLink &&
                    !counterPayos.isPartner &&
                    (bankInfoQuery.isError || !bankInfo) ? (
                    <div className="space-y-2 text-xs text-danger">
                      <p>Không tải được thông tin nhận tiền.</p>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void bankInfoQuery.refetch()}
                      >
                        Tải lại
                      </Button>
                    </div>
                  ) : (
                    <>
                      {qrUrl && bankInfo ? (
                        <div className="flex flex-col gap-3 sm:flex-row">
                          <a
                            href={qrUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mx-auto shrink-0 sm:mx-0"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={qrUrl}
                              alt="Mã QR chuyển khoản bán hàng"
                              className="size-36 rounded-lg border border-line bg-chalk object-contain"
                            />
                          </a>
                          <div className="min-w-0 space-y-1 text-xs text-muted">
                            <p>
                              <span className="text-chalk">Ngân hàng:</span> {bankInfo.bankName}
                            </p>
                            <p>
                              <span className="text-chalk">Số tài khoản:</span>{' '}
                              <span className="font-mono text-neon">{bankInfo.accountNumber}</span>
                            </p>
                            <p>
                              <span className="text-chalk">Chủ tài khoản:</span>{' '}
                              {bankInfo.accountName}
                            </p>
                            <p>
                              <span className="text-chalk">Số tiền:</span> {formatCurrency(total)}
                            </p>
                            <p className="break-all">
                              <span className="text-chalk">Nội dung:</span>{' '}
                              <span className="font-mono text-chalk">{transferContent}</span>
                            </p>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                void navigator.clipboard?.writeText(transferContent);
                                toast.success('Đã sao chép nội dung chuyển khoản');
                              }}
                            >
                              <Copy className="size-3" />
                              Sao chép nội dung
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <p className="rounded-lg border border-dashed border-line p-4 text-center text-xs text-muted">
                          Chọn hội viên và sản phẩm để hiện thông tin chuyển khoản.
                        </p>
                      )}
                      {qrUrl && (
                        <p className="text-xs text-muted" aria-live="polite">
                          {saleMutation.isPending
                            ? 'Đã nhận tiền, đang hoàn tất hóa đơn...'
                            : saleMutation.isError && transferCheckQuery.data?.matched
                              ? 'Đã xác nhận tiền nhưng hóa đơn chưa hoàn tất. Hãy thử lại thao tác tạo hóa đơn; không yêu cầu hội viên chuyển khoản lần nữa.'
                              : transferCheckQuery.isError
                                ? 'Chưa kiểm tra được giao dịch; hệ thống sẽ thử lại sau 5 giây.'
                                : transferCheckQuery.data?.matched
                                  ? 'Đã nhận giao dịch, đang tạo hóa đơn...'
                                  : transferCheckQuery.isFetching
                                    ? payosLink
                                      ? 'payOS đang chờ tiền vào — tự xác nhận ngay khi khách chuyển khoản...'
                                      : 'Đang tự động kiểm tra giao dịch mỗi 5 giây...'
                                    : transferCheckQuery.data?.message ||
                                      'Đang chờ giao dịch chuyển khoản; hệ thống tự kiểm tra mỗi 5 giây.'}
                        </p>
                      )}
                      {qrUrl && saleMutation.isError && transferCheckQuery.data?.matched && (
                        <Button
                          className="w-full"
                          disabled={saleMutation.isPending || !salePayload}
                          onClick={() => checkout()}
                        >
                          Thử hoàn tất hóa đơn
                        </Button>
                      )}
                    </>
                  )}
                </div>
              )}
              <div className="flex justify-between border-t border-line pt-3 font-display text-xl font-bold text-chalk">
                <span>Thành tiền</span>
                <span className="text-neon">{formatCurrency(total)}</span>
              </div>
              {paymentMethod === 'CASH' && (
                <Button
                  className="w-full"
                  disabled={saleMutation.isPending || !cart.length || !member || shiftGate.blocked}
                  onClick={() => checkout()}
                >
                  {saleMutation.isPending ? 'Đang xác nhận...' : 'Xác nhận thanh toán'}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {historyOpen && (
        <Card>
          <CardHeader>
            <CardTitle>Lịch sử bán hàng gần đây</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {!sales?.length ? (
              <EmptyState
                icon={ShoppingCart}
                title="Chưa có giao dịch"
                description="Hóa đơn bán hàng sẽ xuất hiện tại đây."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="border-y border-line text-xs uppercase text-muted">
                    <tr>
                      {['Mã hóa đơn', 'Hội viên', 'Nhân viên', 'Thời gian', 'Tổng tiền', ''].map(
                        (h) => (
                          <th key={h} className="px-4 py-3">
                            {h}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {sales.map((sale) => (
                      <tr key={sale.saleId}>
                        <td className="px-4 py-3 font-semibold text-chalk">{sale.saleCode}</td>
                        <td className="px-4 py-3 text-chalk">
                          {sale.memberName}
                          <p className="text-xs text-muted">{sale.memberCode}</p>
                        </td>
                        <td className="px-4 py-3 text-muted">{sale.staffName}</td>
                        <td className="px-4 py-3 text-muted">{formatDateTime(sale.saleDate)}</td>
                        <td className="px-4 py-3 font-semibold text-chalk">
                          {formatCurrency(sale.totalAmount)}
                        </td>
                        <td className="px-4 py-3">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              try {
                                const detail = await beverageApi.saleDetail(sale.saleId!);
                                setReceipt(detail);
                              } catch (error) {
                                toast.error('Không tải được hóa đơn', message(error));
                              }
                            }}
                          >
                            Hóa đơn
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog
        open={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        title="Hóa đơn bán hàng"
        className="max-w-2xl"
      >
        {receipt && (
          <div className="space-y-4">
            {/* Xem trước đúng bản sẽ in (cùng một mẫu HTML) */}
            <iframe
              title={`Hoá đơn ${receipt.code || receipt.saleCode}`}
              srcDoc={buildBeverageReceiptHtml(
                receipt,
                typeof window === 'undefined' ? '' : window.location.origin,
              )}
              className="h-[min(70vh,720px)] w-full rounded-xl border border-line bg-white"
            />
            <div className="flex justify-end">
              <Button onClick={() => printBeverageReceipt(receipt)}>
                <Printer className="size-4" />
                In hóa đơn
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
