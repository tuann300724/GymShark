/**
 * Template email gửi ra ngoài hệ thống.
 *
 * Email HTML dựng tay (không dùng package template) để giữ đúng bộ nhận diện
 * của sản phẩm: nền tối #0B0D0F, surface #15191D, viền #272C31, chữ #F5F5F5,
 * phụ #9AA0A6, accent neon #B7FF00 (chỉ dùng làm điểm nhấn — nút, số liệu).
 *
 * LƯU Ý bảo mật: nội dung email là dữ liệu người dùng nhập ở form đăng ký
 * (họ tên). Luôn escape HTML trước khi chèn vào template để chống HTML injection.
 */

/** Content-ID của logo gắn inline (mail.service tự đính kèm khi HTML có tham chiếu này) */
export const MAIL_LOGO_CID = "gymmaster-logo";

const BRAND = {
  ink: "#0B0D0F",
  surface: "#15191D",
  line: "#272C31",
  chalk: "#F5F5F5",
  muted: "#9AA0A6",
  neon: "#B7FF00",
} as const;

/** Escape 5 ký tự HTML nguy hiểm trong chuỗi do người dùng nhập. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Khung email dùng chung: nền tối, container 560px, footer nhãn hệ thống. */
function layout(
  content: string,
  footerText = "Nếu bạn không yêu cầu đăng ký tài khoản này, hãy bỏ qua email và không cần làm gì.",
): string {
  return `<!DOCTYPE html>
<html lang="vi">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>GymMaster Pro</title>
  </head>
  <body style="margin:0;padding:0;background:${BRAND.ink};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.ink};padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${BRAND.surface};border:1px solid ${BRAND.line};border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:24px 32px;border-bottom:1px solid ${BRAND.line};">
                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="padding-right:14px;vertical-align:middle;">
                      <img src="cid:${MAIL_LOGO_CID}" width="48" height="48" alt="GymMaster Pro" style="display:block;width:48px;height:48px;" />
                    </td>
                    <td style="vertical-align:middle;">
                      <div style="font-family:Impact,'Arial Narrow',Arial,sans-serif;font-size:22px;font-weight:700;letter-spacing:1px;color:${BRAND.chalk};text-transform:uppercase;">
                        Gym<span style="color:${BRAND.neon};">Master</span> Pro
                      </div>
                      <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:700;letter-spacing:2.2px;text-transform:uppercase;color:${BRAND.muted};margin-top:4px;">
                        Hệ thống Quản lý Vận hành Phòng Gym
                      </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;font-family:Arial,Helvetica,sans-serif;">
                ${content}
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px;border-top:1px solid ${BRAND.line};font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.7;color:${BRAND.muted};">
                Email tự động từ hệ thống GymMaster Pro — vui lòng không trả lời email này.<br />
                ${escapeHtml(footerText)}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export interface VerificationCodeEmail {
  subject: string;
  html: string;
  text: string;
}

export interface InvoiceEmailParams {
  memberName: string;
  invoiceNumber: string;
  packageName: string;
  amount: number;
  creditAmount: number;
  paymentMethod: string;
  paidAt: Date;
  transactionRef?: string | null;
  upgradeDescription: string;
}

export function packageChangeInvoiceEmail(
  params: InvoiceEmailParams,
): VerificationCodeEmail {
  const memberName = escapeHtml(params.memberName);
  const invoiceNumber = escapeHtml(params.invoiceNumber);
  const packageName = escapeHtml(params.packageName);
  const paymentMethod = escapeHtml(params.paymentMethod);
  const transactionRef = params.transactionRef
    ? escapeHtml(params.transactionRef)
    : "";
  const upgradeDescription = escapeHtml(params.upgradeDescription);
  const formatMoney = (value: number) =>
    `${new Intl.NumberFormat("vi-VN").format(value)} VND`;
  const total = formatMoney(params.amount);
  const credit = formatMoney(params.creditAmount);
  const paidAt = params.paidAt.toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
  });

  return {
    subject: `Hóa đơn thanh toán ${invoiceNumber} — GymMaster Pro`,
    html: layout(
      `
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">
        Xin chào ${memberName},
      </h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:${BRAND.muted};">
        GymMaster Pro xác nhận đã nhận thanh toán nâng cấp gói tập của bạn. Hóa đơn được gửi để bạn lưu lại.
      </p>
      <div style="margin:20px 0;padding:18px;background:${BRAND.ink};border:1px solid ${BRAND.line};border-radius:12px;">
        <p style="margin:0 0 8px;font-size:12px;color:${BRAND.muted};">Mã hóa đơn</p>
        <p style="margin:0;font-family:'Courier New',monospace;font-size:16px;font-weight:700;color:${BRAND.neon};">${invoiceNumber}</p>
      </div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.7;color:${BRAND.chalk};">
        <tr><td style="padding:8px 0;color:${BRAND.muted};">Nội dung</td><td align="right" style="padding:8px 0;">${upgradeDescription}</td></tr>
        <tr><td style="padding:8px 0;color:${BRAND.muted};">Gói mới</td><td align="right" style="padding:8px 0;">${packageName}</td></tr>
        <tr><td style="padding:8px 0;color:${BRAND.muted};">Giá trị gói mới</td><td align="right" style="padding:8px 0;">${formatMoney(params.amount + params.creditAmount)}</td></tr>
        <tr><td style="padding:8px 0;color:${BRAND.muted};">Khấu trừ giá trị còn lại</td><td align="right" style="padding:8px 0;">− ${credit}</td></tr>
        <tr><td style="padding:12px 0;border-top:1px solid ${BRAND.line};font-weight:700;">Đã thanh toán</td><td align="right" style="padding:12px 0;border-top:1px solid ${BRAND.line};font-weight:700;color:${BRAND.neon};">${total}</td></tr>
        <tr><td style="padding:8px 0;color:${BRAND.muted};">Phương thức</td><td align="right" style="padding:8px 0;">${paymentMethod}</td></tr>
        ${transactionRef ? `<tr><td style="padding:8px 0;color:${BRAND.muted};">Mã giao dịch</td><td align="right" style="padding:8px 0;">${transactionRef}</td></tr>` : ""}
        <tr><td style="padding:8px 0;color:${BRAND.muted};">Thời gian thanh toán</td><td align="right" style="padding:8px 0;">${escapeHtml(paidAt)}</td></tr>
      </table>
      <p style="margin:20px 0 0;font-size:12px;line-height:1.7;color:${BRAND.muted};">
        Nếu có thắc mắc về hóa đơn, vui lòng liên hệ lễ tân phòng tập.
      </p>
    `,
      "Nếu cần hỗ trợ về hóa đơn này, vui lòng liên hệ lễ tân phòng tập.",
    ),
    text: [
      `Xin chào ${params.memberName},`,
      "",
      "GymMaster Pro xác nhận đã nhận thanh toán nâng cấp gói tập.",
      `Mã hóa đơn: ${params.invoiceNumber}`,
      `Nội dung: ${params.upgradeDescription}`,
      `Gói mới: ${params.packageName}`,
      `Giá trị gói mới: ${formatMoney(params.amount + params.creditAmount)}`,
      `Khấu trừ giá trị còn lại: ${formatMoney(params.creditAmount)}`,
      `Đã thanh toán: ${total}`,
      `Phương thức: ${params.paymentMethod}`,
      ...(params.transactionRef
        ? [`Mã giao dịch: ${params.transactionRef}`]
        : []),
      `Thời gian: ${paidAt}`,
      "",
      "Vui lòng lưu email này để đối chiếu khi cần.",
    ].join("\n"),
  };
}

/**
 * Email gửi mã đặt lại mật khẩu 6 số (luồng quên mật khẩu).
 * Không chứa link — người dùng nhập mã + mật khẩu mới ngay trên trang /forgot-password.
 */
export function passwordResetCodeEmail(params: {
  fullName: string;
  code: string;
  expiresInMinutes: number;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const code = escapeHtml(params.code);

  return {
    // Subject KHÔNG được chứa mã: MailService ghi subject ra log backend —
    // nếu để mã trong subject thì bất kỳ ai đọc được log cũng lấy được OTP.
    subject: "Mã đặt lại mật khẩu GymMaster Pro",
    html: layout(`
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">
        Xin chào ${fullName},
      </h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:${BRAND.muted};">
        Bạn vừa yêu cầu đặt lại mật khẩu tài khoản <strong style="color:${BRAND.chalk};">GymMaster Pro</strong>.
        Nhập mã dưới đây vào trang quên mật khẩu để tạo mật khẩu mới.
      </p>
      <div style="margin:24px 0;padding:22px 20px;background:${BRAND.ink};border:1px solid ${BRAND.neon};border-radius:14px;text-align:center;">
        <div style="font-family:'Courier New',Courier,monospace;font-size:38px;font-weight:700;letter-spacing:14px;color:${BRAND.neon};text-indent:14px;">
          ${code}
        </div>
      </div>
      <p style="margin:0 0 8px;font-size:13px;line-height:1.7;color:${BRAND.chalk};">
        ⏱ Mã có hiệu lực trong <strong style="color:${BRAND.neon};">${params.expiresInMinutes} phút</strong>.
      </p>
      <p style="margin:0;font-size:13px;line-height:1.7;color:${BRAND.muted};">
        Nếu bạn không yêu cầu, hãy bỏ qua email này — mật khẩu của bạn không thay đổi.
      </p>
    `),
    text: [
      `Xin chào ${params.fullName.trim()},`,
      "",
      "Mã đặt lại mật khẩu GymMaster Pro của bạn là:",
      "",
      `    ${params.code}`,
      "",
      `Mã có hiệu lực trong ${params.expiresInMinutes} phút.`,
      "",
      "Nếu bạn không yêu cầu, hãy bỏ qua email này.",
    ].join("\n"),
  };
}

export function staffAccountInviteEmail(params: {
  email: string;
  fullName: string;
  temporaryPassword: string;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const email = escapeHtml(params.email);
  const temporaryPassword = escapeHtml(params.temporaryPassword);

  return {
    subject: "Lời mời tài khoản nhân viên GymMaster Pro",
    html: layout(`
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">
        Xin chào ${fullName},
      </h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:${BRAND.muted};">
        Quản trị viên đã tạo tài khoản nhân viên GymMaster Pro cho bạn. Dùng thông tin dưới đây để đăng nhập lần đầu.
      </p>
      <div style="margin:24px 0;padding:18px 20px;background:${BRAND.ink};border:1px solid ${BRAND.line};border-radius:14px;">
        <p style="margin:0 0 12px;font-size:13px;color:${BRAND.muted};">
          Email đăng nhập
        </p>
        <p style="margin:0 0 20px;font-size:16px;font-weight:700;color:${BRAND.chalk};">
          ${email}
        </p>
        <p style="margin:0 0 12px;font-size:13px;color:${BRAND.muted};">
          Mật khẩu tạm thời
        </p>
        <div style="font-family:'Courier New',Courier,monospace;font-size:20px;font-weight:700;line-height:1.5;overflow-wrap:anywhere;color:${BRAND.neon};">
          ${temporaryPassword}
        </div>
      </div>
      <p style="margin:0 0 8px;font-size:13px;line-height:1.7;color:${BRAND.chalk};">
        Hãy đăng nhập và đổi mật khẩu ngay sau lần đăng nhập đầu tiên.
      </p>
      <p style="margin:0;font-size:13px;line-height:1.7;color:${BRAND.muted};">
        Nếu bạn không mong đợi lời mời này, hãy liên hệ quản trị viên.
      </p>
    `),
    text: [
      `Xin chào ${params.fullName.trim()},`,
      "",
      "Quản trị viên đã tạo tài khoản nhân viên GymMaster Pro cho bạn.",
      "Thông tin đăng nhập lần đầu:",
      "",
      `Email: ${params.email}`,
      `Mật khẩu tạm thời: ${params.temporaryPassword}`,
      "",
      "Hãy đổi mật khẩu ngay sau lần đăng nhập đầu tiên.",
      "Nếu bạn không mong đợi lời mời này, hãy liên hệ quản trị viên.",
    ].join("\n"),
  };
}

/** Chủ phòng gym đối tác cấp lại mật khẩu cho nhân viên — gửi mật khẩu tạm mới */
export function staffPasswordResetEmail(params: {
  email: string;
  fullName: string;
  temporaryPassword: string;
  businessName: string;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const email = escapeHtml(params.email);
  const temporaryPassword = escapeHtml(params.temporaryPassword);
  const businessName = escapeHtml(params.businessName);

  return {
    subject: "Mật khẩu tài khoản nhân viên đã được cấp lại — GymMaster Pro",
    html: layout(
      `
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">
        Xin chào ${fullName},
      </h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:${BRAND.muted};">
        Chủ phòng gym <strong style="color:${BRAND.chalk};">${businessName}</strong> vừa cấp lại mật khẩu cho tài khoản nhân viên của bạn. Mật khẩu cũ không còn dùng được.
      </p>
      <div style="margin:24px 0;padding:18px 20px;background:${BRAND.ink};border:1px solid ${BRAND.line};border-radius:14px;">
        <p style="margin:0 0 12px;font-size:13px;color:${BRAND.muted};">Email đăng nhập</p>
        <p style="margin:0 0 20px;font-size:16px;font-weight:700;color:${BRAND.chalk};">${email}</p>
        <p style="margin:0 0 12px;font-size:13px;color:${BRAND.muted};">Mật khẩu tạm thời mới</p>
        <div style="font-family:'Courier New',Courier,monospace;font-size:20px;font-weight:700;line-height:1.5;overflow-wrap:anywhere;color:${BRAND.neon};">
          ${temporaryPassword}
        </div>
      </div>
      <p style="margin:0;font-size:13px;line-height:1.7;color:${BRAND.chalk};">
        Hãy đăng nhập và đổi sang mật khẩu của riêng bạn ngay (menu tài khoản → Đổi mật khẩu).
      </p>
    `,
      "Nếu bạn không yêu cầu cấp lại mật khẩu, hãy liên hệ ngay chủ phòng gym.",
    ),
    text: [
      `Xin chào ${params.fullName.trim()},`,
      "",
      `Chủ phòng gym ${params.businessName} vừa cấp lại mật khẩu cho tài khoản nhân viên của bạn.`,
      "",
      `Email: ${params.email}`,
      `Mật khẩu tạm thời mới: ${params.temporaryPassword}`,
      "",
      "Hãy đăng nhập và đổi sang mật khẩu của riêng bạn ngay.",
    ].join("\n"),
  };
}

/**
 * Email gửi mã xác minh 6 số cho bước đăng ký hội viên.
 * Mã hiển thị dạng khối lớn để đọc không bị nhầm số 0 / O, 1 / l.
 */
export function memberVerificationCodeEmail(params: {
  fullName: string;
  code: string;
  expiresInMinutes: number;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const code = escapeHtml(params.code);

  return {
    // Subject KHÔNG được chứa mã: MailService ghi subject ra log backend —
    // nếu để mã trong subject thì bất kỳ ai đọc được log cũng lấy được OTP.
    subject: "Mã xác minh tài khoản GymMaster Pro",
    html: layout(`
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">
        Xin chào ${fullName},
      </h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:${BRAND.muted};">
        Cảm ơn bạn đã đăng ký tài khoản hội viên tại <strong style="color:${BRAND.chalk};">GymMaster Pro</strong>.
        Nhập mã xác minh dưới đây vào trang đăng ký để hoàn tất tạo tài khoản.
      </p>
      <div style="margin:24px 0;padding:22px 20px;background:${BRAND.ink};border:1px solid ${BRAND.neon};border-radius:14px;text-align:center;">
        <div style="font-family:'Courier New',Courier,monospace;font-size:38px;font-weight:700;letter-spacing:14px;color:${BRAND.neon};text-indent:14px;">
          ${code}
        </div>
      </div>
      <p style="margin:0 0 8px;font-size:13px;line-height:1.7;color:${BRAND.chalk};">
        ⏱ Mã có hiệu lực trong <strong style="color:${BRAND.neon};">${params.expiresInMinutes} phút</strong>.
      </p>
      <p style="margin:0;font-size:13px;line-height:1.7;color:${BRAND.muted};">
        Nếu bạn không yêu cầu đăng ký, hãy bỏ qua email này — tài khoản sẽ không được tạo.
      </p>
    `),
    text: [
      `Xin chào ${params.fullName.trim()},`,
      "",
      "Mã xác minh đăng ký tài khoản GymMaster Pro của bạn là:",
      "",
      `    ${params.code}`,
      "",
      `Mã có hiệu lực trong ${params.expiresInMinutes} phút. Nhập mã này vào trang đăng ký để hoàn tất tạo tài khoản.`,
      "",
      "Nếu bạn không yêu cầu đăng ký, hãy bỏ qua email này.",
    ].join("\n"),
  };
}

// ===========================================================================
// NHÓM B — template cho email chạy nền (hóa đơn, thông báo, chào mừng...)
// ===========================================================================

/** Định dạng tiền VND: 1500000 → "1.500.000 VND". */
function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString("vi-VN")} VND`;
}

/** Định dạng ngày giờ Việt Nam: "15:30 02/11/2026". */
function formatDateTimeVi(date: Date): string {
  const d = new Date(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Định dạng ngày (không giờ): "02/11/2026". */
function formatDateVi(date: Date): string {
  const d = new Date(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Một dòng bảng thông tin (label trái, value phải) — dùng cho hóa đơn/thông báo. */
function kvRow(label: string, value: string, highlight = false): string {
  return `
    <tr>
      <td style="padding:10px 0;font-size:13px;line-height:1.6;color:${BRAND.muted};border-bottom:1px solid ${BRAND.line};">${label}</td>
      <td align="right" style="padding:10px 0;font-size:13px;line-height:1.6;border-bottom:1px solid ${BRAND.line};color:${highlight ? BRAND.neon : BRAND.chalk};font-weight:${highlight ? 700 : 400};">${value}</td>
    </tr>`;
}

/**
 * Email hóa đơn — gửi kèm file PDF đính kèm (do InvoicePdfService sinh ra).
 * Gửi sau khi thanh toán được xác nhận (chạy nền, best-effort).
 */
export function invoiceEmail(params: {
  fullName: string;
  invoiceNumber: string;
  packageName: string;
  amount: number;
  issuedAt: Date;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const invoiceNumber = escapeHtml(params.invoiceNumber);
  const packageName = escapeHtml(params.packageName);

  return {
    subject: `Hóa đơn ${params.invoiceNumber} — GymMaster Pro`,
    html: layout(`
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">
        Hóa đơn thanh toán
      </h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:${BRAND.muted};">
        Cảm ơn <strong style="color:${BRAND.chalk};">${fullName}</strong> — hóa đơn chi tiết
        được đính kèm file PDF trong email này.
      </p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;">
        ${kvRow("Số hóa đơn", invoiceNumber)}
        ${kvRow("Gói hội viên", packageName)}
        ${kvRow("Ngày phát hành", formatDateTimeVi(params.issuedAt))}
        ${kvRow("Tổng cộng", formatVnd(params.amount), true)}
      </table>
      <p style="margin:0;font-size:13px;line-height:1.7;color:${BRAND.muted};">
        Bạn cũng có thể xem và in hóa đơn bất kỳ lúc nào tại mục <strong style="color:${BRAND.chalk};">Thanh toán</strong> trong tài khoản.
      </p>
    `),
    text: [
      `Xin chào ${params.fullName.trim()},`,
      "",
      "Hóa đơn thanh toán GymMaster Pro (đính kèm PDF):",
      "",
      `    Số hóa đơn   : ${params.invoiceNumber}`,
      `    Gói hội viên  : ${params.packageName}`,
      `    Ngày phát hành: ${formatDateTimeVi(params.issuedAt)}`,
      `    Tổng cộng     : ${formatVnd(params.amount)}`,
      "",
      "Bạn cũng xem hóa đơn tại mục Thanh toán trong tài khoản.",
    ].join("\n"),
  };
}

/**
 * Email xác nhận thanh toán thành công (gửi kèm/gần hóa đơn PDF).
 * Khác invoiceEmail ở chỗ tập trung vào việc "đã nhận được tiền" + trạng thái.
 */
export function paymentConfirmedEmail(params: {
  fullName: string;
  invoiceNumber: string;
  packageName: string;
  amount: number;
  paidAt: Date;
  method: string;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const invoiceNumber = escapeHtml(params.invoiceNumber);
  const packageName = escapeHtml(params.packageName);
  const METHOD_LABELS: Record<string, string> = {
    CASH: "Tiền mặt",
    BANK_TRANSFER: "Chuyển khoản",
    MOMO: "Ví MoMo",
    VNPAY: "VNPay",
  };
  const method = escapeHtml(METHOD_LABELS[params.method] || params.method);

  return {
    subject: "Thanh toán thành công — GymMaster Pro",
    html: layout(`
      <div style="margin:0 0 16px;padding:10px 16px;background:${BRAND.ink};border:1px solid ${BRAND.neon};border-radius:10px;display:inline-block;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:${BRAND.neon};">
        ✓ Đã xác nhận
      </div>
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">
        Thanh toán thành công
      </h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:${BRAND.muted};">
        Cảm ơn <strong style="color:${BRAND.chalk};">${fullName}</strong> — chúng tôi đã xác nhận
        khoản thanh toán của bạn cho gói <strong style="color:${BRAND.chalk};">${packageName}</strong>.
        Hội viên của bạn đã được kích hoạt/gia hạn.
      </p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;">
        ${kvRow("Mã hóa đơn", invoiceNumber)}
        ${kvRow("Số tiền", formatVnd(params.amount), true)}
        ${kvRow("Phương thức", method)}
        ${kvRow("Thời gian", formatDateTimeVi(params.paidAt))}
      </table>
      <p style="margin:0;font-size:13px;line-height:1.7;color:${BRAND.muted};">
        Hóa đơn chi tiết (PDF) được gửi kèm email này / trong mục <strong style="color:${BRAND.chalk};">Thanh toán</strong>.
      </p>
    `),
    text: [
      `Xin chào ${params.fullName.trim()},`,
      "",
      "Thanh toán GymMaster Pro đã được xác nhận:",
      "",
      `    Mã hóa đơn : ${params.invoiceNumber}`,
      `    Gói hội viên : ${params.packageName}`,
      `    Số tiền      : ${formatVnd(params.amount)}`,
      `    Phương thức  : ${METHOD_LABELS[params.method] || params.method}`,
      `    Thời gian   : ${formatDateTimeVi(params.paidAt)}`,
    ].join("\n"),
  };
}

/** Xác nhận hệ thống đã nhận yêu cầu tư vấn hợp tác. */
export function partnerLeadReceivedEmail(params: {
  contactName: string;
  direction: "OWNER" | "COMMUNITY";
}): VerificationCodeEmail {
  const contactName = escapeHtml(params.contactName.trim());
  const direction =
    params.direction === "COMMUNITY"
      ? "Gym Cộng đồng"
      : "quản lý phòng gym riêng";
  return {
    subject: "Đã nhận yêu cầu tư vấn hợp tác — GymMaster Pro",
    html: layout(
      `
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">Đã nhận yêu cầu tư vấn</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:${BRAND.muted};">Xin chào <strong style="color:${BRAND.chalk};">${contactName}</strong>, GymMaster Pro đã nhận được yêu cầu trao đổi về <strong style="color:${BRAND.chalk};">${direction}</strong> của bạn.</p>
      <p style="margin:0;font-size:14px;line-height:1.7;color:${BRAND.muted};">Đội ngũ của chúng tôi sẽ xem thông tin và liên hệ lại qua email hoặc số điện thoại bạn đã cung cấp. Vui lòng chờ phản hồi từ GymMaster Pro.</p>
    `,
      "Nếu bạn không gửi yêu cầu này, bạn có thể bỏ qua email.",
    ),
    text: [
      `Xin chào ${params.contactName.trim()},`,
      "",
      "GymMaster Pro đã nhận được yêu cầu tư vấn của bạn.",
      "Đội ngũ sẽ xem thông tin và liên hệ lại qua email hoặc số điện thoại bạn đã cung cấp. Vui lòng chờ phản hồi.",
      "",
    ].join("\n"),
  };
}

/** Thông báo yêu cầu hợp tác đã kết thúc (kèm lý do do admin ghi). */
export function partnerLeadClosedEmail(params: {
  contactName: string;
  reason: string;
}): VerificationCodeEmail {
  const contactName = escapeHtml(params.contactName.trim());
  const reason = escapeHtml(params.reason.trim());
  return {
    subject: "Cập nhật yêu cầu hợp tác — GymMaster Pro",
    html: layout(
      `
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">Yêu cầu hợp tác đã được khép lại</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:${BRAND.muted};">Xin chào <strong style="color:${BRAND.chalk};">${contactName}</strong>, cảm ơn bạn đã quan tâm hợp tác cùng GymMaster Pro. Yêu cầu tư vấn của bạn đã được khép lại với ghi chú sau:</p>
      <p style="margin:0 0 16px;padding:12px 14px;border-left:3px solid ${BRAND.neon};background:${BRAND.ink};font-size:14px;line-height:1.7;color:${BRAND.chalk};">${reason}</p>
      <p style="margin:0;font-size:14px;line-height:1.7;color:${BRAND.muted};">Nếu sau này bạn muốn trao đổi lại, chỉ cần gửi yêu cầu mới trên trang Đối tác hoặc trả lời email này.</p>
    `,
      "Bạn nhận email này vì đã gửi yêu cầu hợp tác trên GymMaster Pro.",
    ),
    text: [
      `Xin chào ${params.contactName.trim()},`,
      "",
      "Yêu cầu tư vấn hợp tác của bạn với GymMaster Pro đã được khép lại.",
      `Ghi chú: ${params.reason.trim()}`,
      "",
      "Nếu muốn trao đổi lại, bạn có thể gửi yêu cầu mới trên trang Đối tác.",
    ].join("\n"),
  };
}

/** Gửi thông tin đăng nhập ban đầu cho đối tác sau khi admin tạo tài khoản. */
export function partnerAccountCreatedEmail(params: {
  contactName: string;
  businessName: string;
  email: string;
  temporaryPassword: string;
  loginUrl: string;
}): VerificationCodeEmail {
  const contactName = escapeHtml(params.contactName.trim());
  const businessName = escapeHtml(params.businessName.trim());
  const email = escapeHtml(params.email.trim());
  const password = escapeHtml(params.temporaryPassword);
  const loginUrl = escapeHtml(params.loginUrl);
  return {
    subject: "Tài khoản đối tác GymMaster Pro của bạn",
    html: layout(
      `
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">Tài khoản đối tác đã sẵn sàng</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:${BRAND.muted};">Xin chào <strong style="color:${BRAND.chalk};">${contactName}</strong>, tài khoản cho <strong style="color:${BRAND.chalk};">${businessName}</strong> đã được tạo sau khi hai bên chốt hợp đồng.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;">${kvRow("Email đăng nhập", email)}${kvRow("Mật khẩu tạm thời", password, true)}</table>
      <p style="margin:0;font-size:14px;line-height:1.7;color:${BRAND.muted};">Đăng nhập tại <a href="${loginUrl}" style="color:${BRAND.neon};">${loginUrl}</a>. Hãy đổi mật khẩu sau lần đăng nhập đầu tiên và không chia sẻ thông tin này.</p>
    `,
      "Email này chứa thông tin đăng nhập riêng của đối tác.",
    ),
    text: [
      `Xin chào ${params.contactName.trim()},`,
      "",
      `Tài khoản đối tác ${params.businessName.trim()} đã được tạo.`,
      `Email đăng nhập: ${params.email.trim()}`,
      `Mật khẩu tạm thời: ${params.temporaryPassword}`,
      `Đăng nhập tại: ${params.loginUrl}`,
      "",
      "Vui lòng đổi mật khẩu sau lần đăng nhập đầu tiên và không chia sẻ thông tin này.",
    ].join("\n"),
  };
}

/**
 * Email cảnh báo gói hội viên sắp hết hạn (≤7 ngày).
 * Nhắc gia hạn kèm ngày hết hạn để hội viên không bị gián đoạn tập luyện.
 */
export function membershipExpiringEmail(params: {
  fullName: string;
  packageName: string;
  expiresAt: Date;
  daysLeft: number;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const packageName = escapeHtml(params.packageName);

  return {
    subject: `Gói hội viên sắp hết hạn (${params.daysLeft} ngày) — GymMaster Pro`,
    html: layout(`
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">
        Gói hội viên sắp hết hạn
      </h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:${BRAND.muted};">
        Chào <strong style="color:${BRAND.chalk};">${fullName}</strong> — gói
        <strong style="color:${BRAND.chalk};">${packageName}</strong> của bạn sẽ hết hạn sau
        <strong style="color:${BRAND.neon};">${params.daysLeft} ngày</strong>. Gia hạn để không bị gián đoạn tập luyện.
      </p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;">
        ${kvRow("Gói hội viên", packageName)}
        ${kvRow("Ngày hết hạn", formatDateVi(params.expiresAt))}
        ${kvRow("Còn lại", `${params.daysLeft} ngày`, true)}
      </table>
      <p style="margin:0;font-size:13px;line-height:1.7;color:${BRAND.muted};">
        Đăng nhập và chọn <strong style="color:${BRAND.chalk};">Gia hạn gói</strong> trong mục Hội viên để tiếp tục tập luyện.
      </p>
    `),
    text: [
      `Chào ${params.fullName.trim()},`,
      "",
      `Gói ${params.packageName} của bạn sắp hết hạn:`,
      "",
      `    Ngày hết hạn : ${formatDateVi(params.expiresAt)}`,
      `    Còn lại      : ${params.daysLeft} ngày`,
      "",
      "Gia hạn trong mục Hội viên để không bị gián đoạn tập luyện.",
    ].join("\n"),
  };
}

/**
 * Email chào mừng sau khi đăng ký hội viên thành công (sau khi đã xác minh OTP).
 * Không kèm dữ liệu nhạy cảm — chỉ mã hội viên + lời chào.
 */
export function welcomeEmail(params: {
  fullName: string;
  memberCode: string;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const memberCode = escapeHtml(params.memberCode);

  return {
    subject: "Chào mừng bạn đến với GymMaster Pro",
    html: layout(`
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">
        Chào mừng ${fullName}! 🎉
      </h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:${BRAND.muted};">
        Tài khoản hội viên của bạn đã được tạo thành công. Dưới đây là mã hội viên — dùng khi
        tiếp nhận tại lễ tân hoặc liên hệ bộ phận hỗ trợ.
      </p>
      <div style="margin:24px 0;padding:22px 20px;background:${BRAND.ink};border:1px solid ${BRAND.neon};border-radius:14px;text-align:center;">
        <div style="font-family:'Courier New',Courier,monospace;font-size:30px;font-weight:700;letter-spacing:6px;color:${BRAND.neon};text-indent:6px;">
          ${memberCode}
        </div>
      </div>
      <p style="margin:0;font-size:13px;line-height:1.7;color:${BRAND.muted};">
        Chọn gói hội viên phù hợp và đăng ký buổi tập đầu tiên ngay trong tài khoản nhé!
      </p>
    `),
    text: [
      `Chào mừng ${params.fullName.trim()} đến với GymMaster Pro!`,
      "",
      `Mã hội viên của bạn: ${params.memberCode}`,
      "",
      "Chọn gói hội viên và đăng ký buổi tập đầu tiên ngay trong tài khoản.",
    ].join("\n"),
  };
}

/**
 * Email xác nhận đăng ký buổi tập thành công (lớp nhóm / kèm riêng PT).
 * Gửi nền ngay sau khi booking được tạo — kèm thời gian + phòng + HLV.
 */
export function bookingConfirmedEmail(params: {
  fullName: string;
  title: string;
  startTime: Date;
  endTime: Date;
  roomName?: string | null;
  trainerName?: string | null;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const title = escapeHtml(params.title);
  const roomName = params.roomName
    ? escapeHtml(params.roomName)
    : "Chưa xếp phòng";
  const trainerName = params.trainerName
    ? escapeHtml(params.trainerName)
    : "Chưa phân công";

  return {
    subject: `Đã xác nhận đăng ký buổi tập: ${params.title} — GymMaster Pro`,
    html: layout(`
      <div style="margin:0 0 16px;padding:10px 16px;background:${BRAND.ink};border:1px solid ${BRAND.neon};border-radius:10px;display:inline-block;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:${BRAND.neon};">
        ✓ Đã xếp lịch
      </div>
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">
        Đăng ký buổi tập thành công
      </h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:${BRAND.muted};">
        Chào <strong style="color:${BRAND.chalk};">${fullName}</strong> — bạn đã đăng ký
        <strong style="color:${BRAND.chalk};">${title}</strong> thành công. Có mặt trước giờ tập 10 phút nhé!
      </p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;">
        ${kvRow("Buổi tập", title)}
        ${kvRow("Thời gian", `${formatDateTimeVi(params.startTime)} – ${formatDateTimeVi(params.endTime)}`)}
        ${kvRow("Phòng tập", roomName)}
        ${kvRow("Huấn luyện viên", trainerName)}
      </table>
      <p style="margin:0;font-size:13px;line-height:1.7;color:${BRAND.muted};">
        Bạn có thể xem lại lịch trong mục <strong style="color:${BRAND.chalk};">Lịch tập</strong> của tài khoản.
      </p>
    `),
    text: [
      `Chào ${params.fullName.trim()},`,
      "",
      `Bạn đã đăng ký buổi tập "${params.title}" thành công:`,
      "",
      `    Thời gian : ${formatDateTimeVi(params.startTime)} – ${formatDateTimeVi(params.endTime)}`,
      `    Phòng tập : ${params.roomName || "Chưa xếp phòng"}`,
      `    HLV       : ${params.trainerName || "Chưa phân công"}`,
      "",
      "Có mặt trước giờ tập 10 phút. Xem lại trong mục Lịch tập.",
    ].join("\n"),
  };
}

/**
 * Kết quả admin duyệt ảnh khuôn mặt hội viên tự gửi (Face ID).
 * Duyệt → dùng được check-in bằng khuôn mặt; từ chối → kèm lý do, mời chụp lại.
 */
export function faceReviewEmail(params: {
  fullName: string;
  approved: boolean;
  reason?: string | null;
  link: string;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const reason = params.reason?.trim() ? escapeHtml(params.reason.trim()) : "";
  const link = escapeHtml(params.link);
  const subject = params.approved
    ? "Ảnh khuôn mặt của bạn đã được duyệt — GymMaster Pro"
    : "Ảnh khuôn mặt của bạn chưa được duyệt — GymMaster Pro";
  const heading = params.approved ? "Face ID đã sẵn sàng ✅" : "Ảnh khuôn mặt chưa được duyệt";
  const body = params.approved
    ? "Ảnh khuôn mặt bạn gửi đã được quản trị viên duyệt. Từ giờ bạn có thể check-in tại phòng tập chỉ bằng khuôn mặt."
    : "Rất tiếc, ảnh khuôn mặt bạn gửi chưa đạt yêu cầu nên quản trị viên đã từ chối. Dữ liệu khuôn mặt của lần gửi này đã được xoá.";

  return {
    subject,
    html: layout(
      `
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">${heading}</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:${BRAND.muted};">Xin chào <strong style="color:${BRAND.chalk};">${fullName}</strong>, ${body}</p>
      ${
        reason
          ? `<p style="margin:0 0 16px;padding:12px 14px;border-left:3px solid ${BRAND.neon};background:${BRAND.ink};font-size:14px;line-height:1.7;color:${BRAND.chalk};">Lý do: ${reason}</p>`
          : ""
      }
      <p style="margin:24px 0 0;">
        <a href="${link}" style="display:inline-block;padding:12px 22px;background:${BRAND.neon};color:${BRAND.ink};font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;">
          ${params.approved ? "Xem trạng thái Face ID" : "Chụp lại ảnh khuôn mặt"}
        </a>
      </p>
    `,
      "Bạn nhận email này vì đã gửi ảnh khuôn mặt để đăng ký Face ID trên GymMaster Pro.",
    ),
    text: [
      `Xin chào ${params.fullName.trim()},`,
      "",
      params.approved
        ? "Ảnh khuôn mặt của bạn đã được duyệt. Bạn có thể check-in bằng khuôn mặt."
        : "Ảnh khuôn mặt của bạn chưa được duyệt.",
      ...(reason ? [`Lý do: ${params.reason?.trim()}`] : []),
      "",
      `${params.approved ? "Xem trạng thái" : "Chụp lại ảnh"}: ${params.link}`,
    ].join("\n"),
  };
}

/** Kết quả admin duyệt bản chỉnh sửa hồ sơ công khai PT gửi lên. */
export function trainerProfileReviewEmail(params: {
  fullName: string;
  approved: boolean;
  reason?: string | null;
  link: string;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const reason = params.reason?.trim() ? escapeHtml(params.reason.trim()) : "";
  const link = escapeHtml(params.link);
  const subject = params.approved
    ? "Chỉnh sửa hồ sơ PT đã được duyệt — GymMaster Pro"
    : "Chỉnh sửa hồ sơ PT chưa được duyệt — GymMaster Pro";
  const heading = params.approved
    ? "Hồ sơ công khai đã được cập nhật ✅"
    : "Chỉnh sửa hồ sơ chưa được duyệt";
  const body = params.approved
    ? "nội dung chỉnh sửa hồ sơ bạn gửi đã được duyệt và đang hiển thị công khai."
    : "nội dung chỉnh sửa hồ sơ bạn gửi chưa được duyệt nên hồ sơ công khai vẫn giữ như cũ.";

  return {
    subject,
    html: layout(
      `
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">${heading}</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:${BRAND.muted};">Xin chào <strong style="color:${BRAND.chalk};">${fullName}</strong>, ${body}</p>
      ${
        reason
          ? `<p style="margin:0 0 16px;padding:12px 14px;border-left:3px solid ${BRAND.neon};background:${BRAND.ink};font-size:14px;line-height:1.7;color:${BRAND.chalk};">Lý do: ${reason}</p>`
          : ""
      }
      <p style="margin:24px 0 0;">
        <a href="${link}" style="display:inline-block;padding:12px 22px;background:${BRAND.neon};color:${BRAND.ink};font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;">
          Xem hồ sơ của tôi
        </a>
      </p>
    `,
      "Bạn nhận email này vì là huấn luyện viên trên GymMaster Pro.",
    ),
    text: [
      `Xin chào ${params.fullName.trim()},`,
      "",
      `${heading}.`,
      ...(reason ? [`Lý do: ${params.reason?.trim()}`] : []),
      "",
      `Xem hồ sơ: ${params.link}`,
    ].join("\n"),
  };
}

/**
 * Đơn đăng ký làm PT tự do:
 *   RECEIVED — xác nhận đã nhận đơn (chưa có tài khoản)
 *   REJECTED — đơn chưa đạt, kèm lý do, mời gửi đơn mới
 *   APPROVED — đơn được duyệt, kèm email + mật khẩu tạm để đăng nhập
 */
export function trainerApplicationEmail(params: {
  status: "RECEIVED" | "REJECTED" | "APPROVED";
  fullName: string;
  email: string;
  reason?: string | null;
  temporaryPassword?: string;
  link: string;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const email = escapeHtml(params.email.trim());
  const reason = params.reason?.trim() ? escapeHtml(params.reason.trim()) : "";
  const link = escapeHtml(params.link);
  const password = params.temporaryPassword ? escapeHtml(params.temporaryPassword) : "";

  const copy = {
    RECEIVED: {
      subject: "Đã nhận đơn đăng ký huấn luyện viên — GymMaster Pro",
      heading: "Đã nhận hồ sơ của bạn",
      body: "GymMaster đã nhận đơn đăng ký làm huấn luyện viên cùng ảnh bằng cấp bạn gửi. Quản trị viên sẽ thẩm định và gửi kết quả qua email này, thường trong 1–2 ngày làm việc. Tài khoản đăng nhập chỉ được tạo sau khi hồ sơ được duyệt.",
      cta: "Về trang GymMaster",
    },
    REJECTED: {
      subject: "Đơn đăng ký huấn luyện viên chưa được duyệt — GymMaster Pro",
      heading: "Hồ sơ PT chưa được duyệt",
      body: "rất tiếc, đơn đăng ký huấn luyện viên của bạn chưa đạt yêu cầu. Bạn có thể bổ sung theo góp ý bên dưới và gửi đơn mới bất cứ lúc nào.",
      cta: "Gửi đơn đăng ký mới",
    },
    APPROVED: {
      subject: "Tài khoản huấn luyện viên GymMaster Pro của bạn",
      heading: "Chào mừng bạn đến với GymMaster ✅",
      body: "hồ sơ huấn luyện viên của bạn đã được duyệt. Tài khoản PT đã được tạo và hồ sơ của bạn đã hiển thị công khai trên GymMaster.",
      cta: "Đăng nhập cổng huấn luyện viên",
    },
  }[params.status];
  const greeting =
    params.status === "RECEIVED"
      ? `Xin chào <strong style="color:${BRAND.chalk};">${fullName}</strong>. ${copy.body}`
      : `Xin chào <strong style="color:${BRAND.chalk};">${fullName}</strong>, ${copy.body}`;

  return {
    subject: copy.subject,
    html: layout(
      `
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">${copy.heading}</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:${BRAND.muted};">${greeting}</p>
      ${
        reason
          ? `<p style="margin:0 0 16px;padding:12px 14px;border-left:3px solid ${BRAND.neon};background:${BRAND.ink};font-size:14px;line-height:1.7;color:${BRAND.chalk};">Lý do: ${reason}</p>`
          : ""
      }
      ${
        password
          ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;">${kvRow("Email đăng nhập", email)}${kvRow("Mật khẩu tạm thời", password, true)}</table>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:${BRAND.muted};">Hãy đổi mật khẩu ở trang Hồ sơ của tôi sau lần đăng nhập đầu tiên và không chia sẻ thông tin này.</p>`
          : ""
      }
      <p style="margin:24px 0 0;">
        <a href="${link}" style="display:inline-block;padding:12px 22px;background:${BRAND.neon};color:${BRAND.ink};font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;">
          ${copy.cta}
        </a>
      </p>
    `,
      "Bạn nhận email này vì đã gửi đơn đăng ký làm huấn luyện viên trên GymMaster Pro.",
    ),
    text: [
      `Xin chào ${params.fullName.trim()},`,
      "",
      `${copy.heading}.`,
      ...(reason ? [`Lý do: ${params.reason?.trim()}`] : []),
      ...(params.temporaryPassword
        ? [
            `Email đăng nhập: ${params.email.trim()}`,
            `Mật khẩu tạm thời: ${params.temporaryPassword}`,
            "Hãy đổi mật khẩu sau lần đăng nhập đầu tiên.",
          ]
        : []),
      "",
      `${copy.cta}: ${params.link}`,
    ].join("\n"),
  };
}

/** Nhắc hội viên cập nhật ảnh khuôn mặt (Face ID) — admin bấm "Nhắc nhở" ở danh sách hội viên. */
export function faceReminderEmail(params: {
  fullName: string;
  link: string;
}): VerificationCodeEmail {
  const fullName = escapeHtml(params.fullName.trim());
  const link = escapeHtml(params.link);
  return {
    subject: "Nhắc nhở cập nhật ảnh khuôn mặt — GymMaster Pro",
    html: layout(
      `
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.4;color:${BRAND.chalk};">Cập nhật ảnh khuôn mặt để check-in nhanh hơn</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:${BRAND.muted};">Xin chào <strong style="color:${BRAND.chalk};">${fullName}</strong>, tài khoản của bạn chưa có ảnh khuôn mặt đã xác thực. Hãy chụp và gửi ảnh khuôn mặt trong tài khoản hội viên — sau khi được duyệt, bạn có thể check-in tại phòng tập chỉ bằng khuôn mặt.</p>
      <p style="margin:24px 0 0;">
        <a href="${link}" style="display:inline-block;padding:12px 22px;background:${BRAND.neon};color:${BRAND.ink};font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;">
          Cập nhật ảnh khuôn mặt
        </a>
      </p>
    `,
      "Bạn nhận email này vì là hội viên của GymMaster Pro.",
    ),
    text: [
      `Xin chào ${params.fullName.trim()},`,
      "",
      "Tài khoản của bạn chưa có ảnh khuôn mặt đã xác thực. Hãy cập nhật để check-in bằng khuôn mặt.",
      `Cập nhật tại: ${params.link}`,
    ].join("\n"),
  };
}
