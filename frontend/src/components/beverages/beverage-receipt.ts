/**
 * Phiếu thanh toán bán nước tại quầy — HTML độc lập (không phụ thuộc theme trang)
 * dùng chung cho xem trước (iframe srcDoc) và in (iframe ẩn → print), khổ giấy A5 dọc.
 */
import type { BeverageSale } from '@/services/beverage.service';

export interface ReceiptSale extends BeverageSale {
  branchName?: string | null;
  branchAddress?: string | null;
  branchPhone?: string | null;
  sellerName?: string | null;
}

const esc = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const money = (value: number) =>
  `${Math.round(Number(value) || 0).toLocaleString('vi-VN')}\u00a0VND`;

/**
 * Giờ bán do SQL Server ghi bằng SYSDATETIME() (đã là giờ Việt Nam, không kèm múi giờ)
 * nên đọc nguyên giá trị (timeZone UTC) để không bị cộng thêm 7 tiếng.
 */
const dateTime = (value: string, wallClock = false) =>
  new Date(value).toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(wallClock ? { timeZone: 'UTC' } : {}),
  });

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

/** Đọc một nhóm 3 chữ số (đầy đủ = có nhóm đứng trước → đọc cả "không trăm", "lẻ") */
function readTriple(n: number, full: boolean): string {
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const u = n % 10;
  const parts: string[] = [];
  if (h > 0 || full) parts.push(`${DIGITS[h]} trăm`);
  if (t > 1) parts.push(`${DIGITS[t]} mươi`);
  else if (t === 1) parts.push('mười');
  else if (u > 0 && (h > 0 || full)) parts.push('lẻ');
  if (u > 0) {
    if (u === 1 && t > 1) parts.push('mốt');
    else if (u === 5 && t > 0) parts.push('lăm');
    else if (u === 4 && t > 1) parts.push('tư');
    else parts.push(DIGITS[u]);
  }
  return parts.join(' ');
}

/** Số tiền bằng chữ tiếng Việt, ví dụ 15000 → "Mười lăm nghìn đồng" */
function moneyInWords(amount: number): string {
  let n = Math.round(Math.abs(Number(amount) || 0));
  if (n === 0) return 'Không đồng';
  const units = ['', ' nghìn', ' triệu', ' tỷ'];
  const groups: number[] = [];
  while (n > 0) {
    groups.push(n % 1000);
    n = Math.floor(n / 1000);
  }
  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) continue;
    words.push(`${readTriple(g, i < groups.length - 1)}${units[i] ?? ''}`);
  }
  const text = words.join(' ').replace(/\s+/g, ' ').trim();
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} đồng`;
}

/** Ẩn bớt số điện thoại khách: 0912345678 → 0912***678 */
const maskPhone = (phone?: string | null) =>
  phone && phone.length >= 7 ? `${phone.slice(0, 4)}***${phone.slice(-3)}` : (phone ?? '');

export function buildBeverageReceiptHtml(sale: ReceiptSale, origin: string): string {
  const seller = sale.sellerName || 'GYM MASTER';
  const branch = sale.branchName && sale.branchName !== seller ? sale.branchName : '';
  const code = sale.code || sale.saleCode || '';
  const totalQty = sale.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const method = sale.paymentMethod === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản';
  const rows = sale.items
    .map(
      (item, index) => `
        <tr>
          <td class="c">${index + 1}</td>
          <td>
            <div class="name">${esc(item.productName)}</div>
            <div class="sub">${esc(item.productCode)}${item.unit ? ` · ${esc(item.unit)}` : ''}</div>
          </td>
          <td class="c">${esc(item.quantity)}</td>
          <td class="r">${money(item.unitPrice)}</td>
          <td class="r b">${money(item.lineTotal)}</td>
        </tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Hoá đơn ${esc(code)}</title>
<style>
  @page { size: A5 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #f3f4f1; }
  body { font-family: "Be Vietnam Pro", "Segoe UI", Arial, sans-serif; color: #15191d; font-size: 12px; line-height: 1.45; }
  .paper { max-width: 520px; margin: 16px auto; background: #fff; border: 1px solid #e3e6e2; border-radius: 10px; padding: 22px 24px; position: relative; overflow: hidden; }
  .head { display: flex; gap: 14px; align-items: center; }
  .logo { width: 52px; height: 52px; border-radius: 12px; flex: none; }
  .seller { font-size: 18px; font-weight: 800; letter-spacing: .5px; text-transform: uppercase; }
  .muted { color: #5c646b; }
  .small { font-size: 11px; }
  .title { margin: 18px 0 2px; text-align: center; font-size: 17px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase; }
  .code { text-align: center; font-family: "Consolas", monospace; font-size: 12px; color: #5c646b; }
  .meta { margin-top: 14px; display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; padding: 10px 12px; background: #f6f7f4; border-radius: 8px; }
  .meta b { color: #15191d; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; }
  th { font-size: 10px; text-transform: uppercase; letter-spacing: .6px; color: #5c646b; font-weight: 700; text-align: left; padding: 7px 4px; border-bottom: 1.5px solid #15191d; }
  td { padding: 8px 4px; border-bottom: 1px dashed #d5d9d4; vertical-align: top; }
  .c { text-align: center; } .r { text-align: right; white-space: nowrap; } .b { font-weight: 700; }
  .name { font-weight: 600; } .sub { font-size: 10.5px; color: #7a828a; }
  .totals { margin-top: 10px; margin-left: auto; width: 62%; }
  .row { display: flex; justify-content: space-between; padding: 3px 0; }
  .grand { margin-top: 6px; padding: 9px 12px; border-radius: 8px; background: #15191d; color: #fff; font-size: 15px; font-weight: 800; }
  .grand span:last-child { color: #b7ff00; }
  .words { margin-top: 10px; font-style: italic; }
  .stamp { position: absolute; top: 128px; right: 22px; transform: rotate(-12deg); border: 2px solid #4d7c0f; color: #4d7c0f; border-radius: 6px; padding: 3px 10px; font-weight: 800; font-size: 12px; letter-spacing: 1.5px; text-transform: uppercase; opacity: .85; }
  .sign { display: grid; grid-template-columns: 1fr 1fr; text-align: center; margin-top: 22px; }
  .sign .line { height: 38px; }
  .foot { margin-top: 18px; padding-top: 12px; border-top: 1px dashed #c9cec8; text-align: center; }
  .thanks { font-weight: 700; font-size: 13px; }
  @media print {
    html, body { background: #fff; }
    .paper { margin: 0; border: 0; border-radius: 0; padding: 0; max-width: none; }
    .meta, .grand { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
  <div class="paper">
    <div class="stamp">Đã thanh toán</div>
    <div class="head">
      <img class="logo" src="${esc(origin)}/images/gymmaster-logo.png" alt="Logo" />
      <div>
        <div class="seller">${esc(seller)}</div>
        ${branch ? `<div class="b">${esc(branch)}</div>` : ''}
        ${sale.branchAddress ? `<div class="muted small">${esc(sale.branchAddress)}</div>` : ''}
        ${sale.branchPhone ? `<div class="muted small">Hotline: ${esc(sale.branchPhone)}</div>` : ''}
      </div>
    </div>

    <div class="title">Hoá đơn bán lẻ</div>
    <div class="code">Số: ${esc(code)}</div>

    <div class="meta">
      <div><span class="muted">Ngày bán:</span> <b>${esc(dateTime(sale.saleDate, true))}</b></div>
      <div><span class="muted">Thu ngân:</span> <b>${esc(sale.staffName)}</b></div>
      <div><span class="muted">Khách hàng:</span> <b>${esc(sale.memberName)}</b></div>
      <div><span class="muted">Mã HV:</span> <b>${esc(sale.memberCode)}</b>${
        sale.memberPhone ? ` <span class="muted">· ${esc(maskPhone(sale.memberPhone))}</span>` : ''
      }</div>
      <div><span class="muted">Thanh toán:</span> <b>${method}</b></div>
      <div><span class="muted">Số mặt hàng:</span> <b>${sale.items.length}</b></div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="c" style="width:28px">#</th>
          <th>Tên hàng</th>
          <th class="c" style="width:36px">SL</th>
          <th class="r">Đơn giá</th>
          <th class="r">Thành tiền</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="totals">
      <div class="row"><span class="muted">Tổng số lượng</span><span>${totalQty}</span></div>
      <div class="row"><span class="muted">Tạm tính</span><span>${money(sale.subtotal)}</span></div>
      <div class="row"><span class="muted">Giảm giá</span><span>${
        Number(sale.discountAmount) > 0 ? `−${money(sale.discountAmount)}` : money(0)
      }</span></div>
      <div class="row grand"><span>TỔNG THANH TOÁN</span><span>${money(sale.totalAmount)}</span></div>
    </div>
    <div class="words"><span class="muted">Bằng chữ:</span> ${esc(moneyInWords(sale.totalAmount))}.</div>

    <div class="sign small">
      <div><b>Khách hàng</b><div class="muted">(Ký, ghi rõ họ tên)</div><div class="line"></div></div>
      <div><b>Thu ngân</b><div class="muted">(Ký, ghi rõ họ tên)</div><div class="line"></div><b>${esc(sale.staffName)}</b></div>
    </div>

    <div class="foot">
      <div class="thanks">Cảm ơn quý khách — hẹn gặp lại!</div>
      <div class="muted small">Hệ thống GymMaster Pro · Phiếu thanh toán nội bộ, không thay thế hoá đơn GTGT.</div>
      <div class="muted small">In lúc ${esc(dateTime(new Date().toISOString()))}</div>
    </div>
  </div>
</body>
</html>`;
}

/** In phiếu qua iframe ẩn (không mở cửa sổ mới, không bị chặn pop-up) */
export function printBeverageReceipt(sale: ReceiptSale) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, {
    position: 'fixed',
    right: '0',
    bottom: '0',
    width: '0',
    height: '0',
    border: '0',
  });
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) return;
  doc.open();
  doc.write(buildBeverageReceiptHtml(sale, window.location.origin));
  doc.close();
  const run = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1000);
  };
  // chờ logo tải xong để bản in có ảnh
  const img = doc.querySelector('img');
  if (img && !img.complete) {
    img.addEventListener('load', run, { once: true });
    img.addEventListener('error', run, { once: true });
  } else setTimeout(run, 50);
}
