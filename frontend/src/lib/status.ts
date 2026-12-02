// Nhãn + màu badge cho các trạng thái (dùng chung toàn frontend)

export type BadgeVariant = 'default' | 'success' | 'warning' | 'destructive' | 'outline' | 'info';

export const MEMBERSHIP_STATUS_META: Record<string, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: 'Đang chờ xác nhận', variant: 'warning' },
  ACTIVE: { label: 'Đang hoạt động', variant: 'success' },
  EXPIRED: { label: 'Hết hạn', variant: 'info' },
  CANCELLED: { label: 'Đã hủy', variant: 'destructive' },
  SUSPENDED: { label: 'Tạm khóa', variant: 'outline' },
};

export const PAYMENT_STATUS_META: Record<string, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: 'Đang chờ xác nhận', variant: 'warning' },
  PAID: { label: 'Đã thanh toán', variant: 'success' },
  COMPLETED: { label: 'Đã thanh toán', variant: 'success' }, // tương thích dữ liệu cũ
  FAILED: { label: 'Thất bại', variant: 'destructive' },
  CANCELLED: { label: 'Đã hủy', variant: 'destructive' },
  REFUNDED: { label: 'Hoàn tiền', variant: 'info' },
};

export const MEMBER_STATUS_META: Record<string, { label: string; variant: BadgeVariant }> = {
  ACTIVE: { label: 'Hoạt động', variant: 'success' },
  INACTIVE: { label: 'Ngừng hoạt động', variant: 'outline' },
  SUSPENDED: { label: 'Bị khóa', variant: 'destructive' },
  EXPIRED: { label: 'Hết hạn', variant: 'warning' },
};

/** Trạng thái hồ sơ đối tác phòng gym */
export const PARTNER_STATUS_META: Record<string, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: 'Chờ duyệt', variant: 'warning' },
  APPROVED: { label: 'Đã duyệt', variant: 'success' },
  REJECTED: { label: 'Từ chối', variant: 'destructive' },
  SUSPENDED: { label: 'Tạm khóa', variant: 'outline' },
};

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  CASH: 'Tiền mặt',
  BANK_TRANSFER: 'Chuyển khoản',
  CREDIT_CARD: 'Thẻ tín dụng/ghi nợ',
  MOMO: 'Ví MoMo',
  VNPAY: 'VNPay',
};

export const TRAINER_STATUS_META: Record<string, { label: string; variant: BadgeVariant }> = {
  ACTIVE: { label: 'Đang hoạt động', variant: 'success' },
  INACTIVE: { label: 'Ngừng hoạt động', variant: 'destructive' },
  ON_LEAVE: { label: 'Tạm nghỉ', variant: 'warning' },
};

const SESSION_STATUS_META: Record<string, { label: string; variant: BadgeVariant }> = {
  SCHEDULED: { label: 'Chờ diễn ra', variant: 'info' },
  COMPLETED: { label: 'Hoàn thành', variant: 'success' },
  CANCELLED: { label: 'Đã hủy', variant: 'destructive' },
  NO_SHOW: { label: 'Vắng mặt', variant: 'outline' },
};

/**
 * Trạng thái hiển thị của buổi tập theo thời gian thực.
 * Buổi SCHEDULED nhưng đã qua khung giờ thì không được phép hiện "Chờ diễn ra":
 * - chưa tới giờ → "Chờ diễn ra"
 * - đang trong khung giờ → "Đang diễn ra"
 * - đã qua giờ kết thúc → "Đã kết thúc" (HLV/admin vẫn có thể chốt Hoàn thành sau)
 */
export function getSessionDisplayStatus(
  status: string,
  startTime?: string | Date | null,
  endTime?: string | Date | null,
): { label: string; variant: BadgeVariant } {
  if (status === 'SCHEDULED' && startTime && endTime) {
    const now = Date.now();
    const start = new Date(startTime).getTime();
    const end = new Date(endTime).getTime();
    if (now >= end) return { label: 'Đã kết thúc', variant: 'outline' };
    if (now >= start) return { label: 'Đang diễn ra', variant: 'success' };
  }
  return SESSION_STATUS_META[status] || { label: status, variant: 'outline' };
}

export const SESSION_TYPE_META: Record<string, { label: string; variant: BadgeVariant }> = {
  PERSONAL_TRAINING: { label: 'Kèm riêng (PT)', variant: 'success' },
  GROUP_CLASS: { label: 'Lớp nhóm', variant: 'info' },
  FREE_TRAINING: { label: 'Tự do', variant: 'outline' },
};

export const ASSIGNMENT_STATUS_META: Record<string, { label: string; variant: BadgeVariant }> = {
  ACTIVE: { label: 'Đang phụ trách', variant: 'success' },
  INACTIVE: { label: 'Đã kết thúc', variant: 'outline' },
};

// ============ Thông báo ============

export const NOTIFICATION_TYPE_META: Record<string, { label: string; variant: BadgeVariant }> = {
  PAYMENT: { label: 'Thanh toán', variant: 'success' },
  MEMBERSHIP: { label: 'Gói tập', variant: 'info' },
  CHECKIN: { label: 'Check-in', variant: 'warning' },
  TRAINING: { label: 'Lịch tập', variant: 'warning' },
  SYSTEM: { label: 'Hệ thống', variant: 'default' },
};

export const ANNOUNCEMENT_TARGET_LABEL: Record<string, string> = {
  ALL: 'Tất cả mọi người',
  MEMBERS: 'Hội viên',
  TRAINERS: 'Huấn luyện viên',
  STAFF: 'Nhân viên lễ tân',
  MANAGERS: 'Quản lý',
  ADMIN: 'Quản trị viên',
};

// ============ STEP 9 — Nhật ký hoạt động (Audit log) ============

/** Nhãn + màu badge cho từng hành động ghi nhật ký */
export const AUDIT_ACTION_META: Record<string, { label: string; variant: BadgeVariant }> = {
  // Tài khoản & bảo mật
  AUTH_LOGIN: { label: 'Đăng nhập', variant: 'info' },
  PASSWORD_CHANGE: { label: 'Đổi mật khẩu', variant: 'warning' },
  PASSWORD_RESET_REQUEST: { label: 'Yêu cầu đặt lại mật khẩu', variant: 'info' },
  PASSWORD_RESET_SUCCESS: { label: 'Đặt lại mật khẩu thành công', variant: 'success' },
  USER_CREATE: { label: 'Tạo tài khoản', variant: 'default' },

  // Xác minh email khi đăng ký hội viên
  MEMBER_REGISTER_CODE_SENT: { label: 'Gửi mã xác minh đăng ký', variant: 'info' },
  MEMBER_REGISTER_CODE_RESENT: { label: 'Gửi lại mã xác minh', variant: 'info' },
  MEMBER_REGISTER_CODE_INVALID: { label: 'Nhập sai mã xác minh', variant: 'destructive' },

  // Hội viên
  MEMBER_CREATE: { label: 'Tạo hội viên tại quầy', variant: 'success' },
  MEMBER_REGISTER: { label: 'Đăng ký hội viên', variant: 'success' },
  MEMBER_UPDATE: { label: 'Cập nhật hội viên', variant: 'default' },
  MEMBER_PROFILE_UPDATE: { label: 'Cập nhật hồ sơ cá nhân', variant: 'default' },

  // Gói tập
  MEMBERSHIP_STATUS_CHANGE: { label: 'Đổi trạng thái gói tập', variant: 'warning' },
  MEMBERSHIP_EXTEND: { label: 'Gia hạn gói tập', variant: 'info' },
  MEMBERSHIP_REGISTER: { label: 'Hội viên đăng ký gói', variant: 'info' },
  MEMBERSHIP_RENEW: { label: 'Hội viên gia hạn gói', variant: 'info' },
  MEMBERSHIP_PT_QUOTA_RECONCILED: { label: 'Đối soát quota PT', variant: 'warning' },
  MEMBERSHIP_CANCEL_REQUEST: { label: 'Hội viên hủy yêu cầu', variant: 'destructive' },
  MEMBERSHIP_CANCEL_REQUESTED: { label: 'Yêu cầu hủy gói', variant: 'warning' },
  MEMBERSHIP_CANCEL_APPROVED: { label: 'Duyệt hủy gói', variant: 'destructive' },
  MEMBERSHIP_CANCEL_REJECTED: { label: 'Từ chối hủy gói', variant: 'info' },

  // Thanh toán
  PAYMENT_CONFIRM: { label: 'Xác nhận thanh toán', variant: 'success' },
  PAYMENT_REJECT: { label: 'Từ chối thanh toán', variant: 'destructive' },
  PAYMENT_REFUND: { label: 'Hoàn tiền', variant: 'destructive' },

  // Check-in
  CHECK_IN: { label: 'Check-in', variant: 'success' },
  CHECK_OUT: { label: 'Check-out', variant: 'default' },

  // Sinh trắc học (khuôn mặt)
  FACE_ENROLL: { label: 'Đăng ký khuôn mặt', variant: 'success' },
  FACE_DELETE: { label: 'Xoá dữ liệu khuôn mặt', variant: 'destructive' },
  FACE_APPROVE: { label: 'Duyệt ảnh khuôn mặt', variant: 'success' },
  FACE_REJECT: { label: 'Từ chối ảnh khuôn mặt', variant: 'destructive' },

  // Huấn luyện viên
  TRAINER_CREATE: { label: 'Tạo huấn luyện viên', variant: 'success' },
  TRAINER_UPDATE: { label: 'Cập nhật huấn luyện viên', variant: 'default' },
  TRAINER_REMOVE: { label: 'Ngừng hoạt động HLV', variant: 'warning' },
  TRAINER_APPLICATION_APPROVE: { label: 'Duyệt đơn PT, tạo tài khoản', variant: 'success' },
  TRAINER_APPLICATION_REJECT: { label: 'Từ chối đơn đăng ký PT', variant: 'destructive' },
  TRAINER_PROFILE_SUBMIT: { label: 'PT gửi chỉnh sửa hồ sơ', variant: 'info' },
  TRAINER_PROFILE_APPROVE: { label: 'Duyệt chỉnh sửa hồ sơ PT', variant: 'success' },
  TRAINER_PROFILE_REJECT: { label: 'Từ chối chỉnh sửa hồ sơ PT', variant: 'destructive' },
  TRAINER_REVIEW_CREATE: { label: 'Đánh giá huấn luyện viên', variant: 'success' },
  TRAINER_REVIEW_UPDATE: { label: 'Sửa đánh giá HLV', variant: 'default' },
  TRAINER_REVIEW_DELETE: { label: 'Xoá đánh giá HLV', variant: 'destructive' },

  // Lịch tập
  SCHEDULE_CREATE: { label: 'Tạo buổi tập', variant: 'success' },
  SCHEDULE_UPDATE: { label: 'Sửa buổi tập', variant: 'default' },
  SCHEDULE_CANCEL: { label: 'Hủy buổi tập', variant: 'destructive' },
  SCHEDULE_COMPLETE: { label: 'Hoàn thành buổi tập', variant: 'success' },
  SCHEDULE_DELETE: { label: 'Xóa buổi tập', variant: 'destructive' },

  // Kinh doanh quầy hàng (nước uống, TPCN, dinh dưỡng)
  BEVERAGE_PRODUCT_CREATE: { label: 'Tạo sản phẩm quầy hàng', variant: 'success' },
  BEVERAGE_PRODUCT_UPDATE: { label: 'Cập nhật sản phẩm quầy hàng', variant: 'default' },
  BEVERAGE_PRODUCT_DEACTIVATE: { label: 'Ngừng kinh doanh sản phẩm', variant: 'warning' },
  BEVERAGE_IMPORT_CREATE: { label: 'Tạo phiếu nhập kho', variant: 'info' },
  BEVERAGE_IMPORT_RECEIVE: { label: 'Xác nhận nhập kho', variant: 'success' },
  BEVERAGE_SALE_COMPLETE: { label: 'Thanh toán hóa đơn quầy hàng', variant: 'success' },
  BEVERAGE_STOCK_ADJUST: { label: 'Điều chỉnh tồn kho quầy hàng', variant: 'warning' },

  // Thư viện thực phẩm
  FOOD_CREATE: { label: 'Tạo thực phẩm', variant: 'success' },
  FOOD_UPDATE: { label: 'Cập nhật thực phẩm', variant: 'default' },
  FOOD_DELETE: { label: 'Ẩn thực phẩm', variant: 'warning' },
  FOOD_RESTORE: { label: 'Bỏ ẩn thực phẩm', variant: 'info' },

  // Đối tác phòng gym
  PARTNER_REGISTER: { label: 'Đăng ký đối tác', variant: 'info' },
  PARTNER_PROFILE_UPDATE: { label: 'Cập nhật hồ sơ đối tác', variant: 'default' },
  PARTNER_BRANCH_CREATE: { label: 'Thêm chi nhánh đối tác', variant: 'success' },
  PARTNER_BRANCH_UPDATE: { label: 'Sửa chi nhánh đối tác', variant: 'default' },
  PARTNER_BRANCH_DELETE: { label: 'Xóa chi nhánh đối tác', variant: 'destructive' },
  PARTNER_APPROVE: { label: 'Duyệt đối tác', variant: 'success' },
  PARTNER_REJECT: { label: 'Từ chối đối tác', variant: 'destructive' },
  PARTNER_SUSPEND: { label: 'Tạm khóa đối tác', variant: 'warning' },
  PARTNER_PAYMENT_ASSIGN: { label: 'Gán doanh thu cho đối tác', variant: 'info' },
  PARTNER_PAYMENT_UNASSIGN: { label: 'Bỏ gán doanh thu đối tác', variant: 'warning' },
  PARTNER_LEAD_STATUS: { label: 'Chuyển bước yêu cầu hợp tác', variant: 'info' },
  PARTNER_LEAD_NOTE: { label: 'Ghi chú yêu cầu hợp tác', variant: 'default' },
  PARTNER_LEAD_ACCOUNT: { label: 'Cấp tài khoản từ yêu cầu hợp tác', variant: 'success' },
  PARTNER_LEAD_ASSESS: { label: 'Xếp hạng phòng gym (yêu cầu hợp tác)', variant: 'info' },
  PARTNER_TIER_UPDATE: { label: 'Cập nhật hạng phòng gym đối tác', variant: 'info' },
  PARTNER_CONTRACT_UPDATE: { label: 'Cập nhật hợp đồng đối tác', variant: 'info' },
  PARTNERSHIP_PLAN_UPDATE: { label: 'Sửa giá gói hợp tác', variant: 'warning' },
};

/** Nhãn cho loại đối tượng bị tác động */
export const AUDIT_ENTITY_LABEL: Record<string, string> = {
  Auth: 'Bảo mật',
  User: 'Tài khoản',
  Partner: 'Đối tác phòng gym',
  PartnerBranch: 'Chi nhánh đối tác',
  Member: 'Hội viên',
  Membership: 'Gói tập',
  Payment: 'Thanh toán',
  CheckIn: 'Check-in',
  Trainer: 'Huấn luyện viên',
  TrainingSchedule: 'Buổi tập',
  Face: 'Sinh trắc học',
  BeverageProduct: 'Sản phẩm quầy hàng',
  BeverageImport: 'Phiếu nhập kho',
  BeverageSale: 'Hóa đơn quầy hàng',
  BeverageStockMovement: 'Biến động kho quầy hàng',
  Food: 'Thực phẩm',
};

/** Nhãn vai trò người thực hiện (hiển thị trong nhật ký) */
export const AUDIT_ROLE_LABEL: Record<string, string> = {
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  STAFF: 'Lễ tân',
  TRAINER: 'Huấn luyện viên',
  MEMBER: 'Hội viên',
  PARTNER: 'Đối tác phòng gym',
};

/** Tên khoản thu của hoá đơn: gói tập, buổi PT đặt qua chat, hoặc nhãn mặc định */
export function paymentItemLabel(
  payment: { notes?: string | null; membership?: { package?: { name?: string } | null } | null },
  fallback = '--',
): string {
  if (payment.membership?.package?.name) return payment.membership.package.name;
  if (payment.notes?.startsWith('[PT_SESSION:')) return 'Buổi tập PT 1:1';
  return fallback;
}
