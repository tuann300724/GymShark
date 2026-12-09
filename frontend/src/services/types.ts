/* Shared API types (khớp với response backend) */

interface UserInfo {
  id: string;
  email: string;
  fullName: string;
  role: string;
  avatarUrl?: string | null;
  partnerStaff?: boolean;
  /** Tài khoản cấp mật khẩu tạm — phải đổi mật khẩu ở lần đăng nhập đầu */
  mustChangePassword?: boolean;
}

export interface LoginResponse {
  message: string;
  accessToken: string;
  memberId?: string | null;
  user: UserInfo;
}

export interface MemberRegisterPayload {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  dateOfBirth?: string;
  gender?: 'MALE' | 'FEMALE' | 'OTHER';
  address?: string;
  emergencyContact?: string;
  /** Mã giới thiệu của hội viên đã giới thiệu (không bắt buộc) */
  referralCode?: string;
}

/** Bước 2 đăng ký hội viên — nhập mã xác minh để tạo tài khoản */
export interface MemberRegisterVerifyPayload {
  email: string;
  code: string;
}

export interface RegisterCodeResponse {
  message: string;
  /** Email đã gửi mã */
  email: string;
  /** Thời hạn mã (giây) — UI dùng để đếm ngược */
  expiresInSeconds: number;
  /** Phải chờ bao lâu mới được gửi lại mã (giây) */
  resendAfterSeconds: number;
}

export interface MemberRegisterVerifyResponse {
  message: string;
  user: {
    id: string;
    email: string;
    fullName: string;
    phone?: string | null;
    role: string;
    status: string;
  };
  member: {
    id: string;
    code: string;
    fullName: string;
    email?: string | null;
    phone: string;
    status: string;
  };
}

/** Loại hình gói tập — FIXED_TERM: theo thời hạn; CREDIT_BASED: theo số lượt; SESSION_BASED: gói cũ đã ngừng bán */
export type PackageBillingType = 'FIXED_TERM' | 'CREDIT_BASED' | 'SESSION_BASED';

/** Hạng phòng gym đối tác — gói càng cao mở khóa thêm hạng cao hơn */
export type GymTier = 'TIER_1' | 'TIER_2' | 'TIER_3';

export interface MembershipPackage {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  features?: { title?: string; items: string[] } | null;
  durationDays: number;
  price: string;
  /** Giới hạn số lượt: CREDIT_BASED = tổng số lượt; FIXED_TERM = lượt tối đa/tháng (null = không giới hạn) */
  visitLimit?: number | null;
  /** Tối đa số lượt check-in mỗi ngày (chống gian lận), mặc định 1 */
  dailyVisitLimit?: number;
  /** Hạng phòng gym đối tác được phép tập */
  gymTierAccess?: GymTier[] | null;
  type: PackageBillingType;
  status: string;
  /** Di sản gói theo buổi cũ — chỉ gói cũ mới có, gói mới không dùng nữa */
  sessions?: number | null;
  ptSessionValue?: string | null;
  _count?: { memberships: number };
  /** Có giá trị = gói riêng của phòng gym đối tác */
  ownerPartnerId?: string | null;
}

export interface PublicPartnerBranch {
  id: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  partner: { businessName: string; gymTier?: GymTier | null };
}

/** Payload tạo/cập nhật gói đa đối tác; mã gói do backend tự sinh. */
export interface MembershipPackageInput {
  name: string;
  type: Exclude<PackageBillingType, 'SESSION_BASED'>;
  durationDays: number;
  /** CREDIT_BASED: tổng lượt bắt buộc; FIXED_TERM: lượt tối đa/tháng hoặc null không giới hạn. */
  visitLimit: number | null;
  /** Giới hạn chống gian lận, mặc định 1 lượt check-in/ngày. */
  dailyVisitLimit: number;
  /** Bắt buộc với gói hệ thống; gói riêng của đối tác bỏ trống */
  gymTierAccess?: GymTier[];
  price: number;
  status: 'ACTIVE' | 'INACTIVE';
  description?: string;
  features: { title?: string; items: string[] };
}

export interface PublicTrainer {
  id: string;
  specialization: string;
  certification?: string | null;
  experienceYears: number;
  bio?: string | null;
  gender?: string | null;
  rating: number;
  hourlyRate?: string | null;
  status: string;
  user: { id: string; fullName: string; avatarUrl?: string | null };
  /** Khu vực dạy PT tự khai; toạ độ làm tròn ~1 km */
  workAddress?: string | null;
  workLatitude?: number | null;
  workLongitude?: number | null;
}

export interface PublicTrainerDetail extends PublicTrainer {
  createdAt?: string;
  reviewCount?: number;
  stats: {
    upcomingSessions: number;
    activeMembers: number;
  };
}

/** Đánh giá HLV hiển thị công khai trên trang hồ sơ */
export interface PublicTrainerReview {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  member: { fullName: string; avatarUrl?: string | null };
}

export interface PublicTrainerReviewList {
  data: PublicTrainerReview[];
  total: number;
  page: number;
  limit: number;
  averageRating: number | null;
}

/** Đánh giá của chính hội viên đang đăng nhập */
export interface MyTrainerReview {
  eligible: boolean;
  review: (PublicTrainerReview & { trainerId?: string; memberId?: string }) | null;
}

export interface PublicSchedule {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  status: string;
  trainer?: {
    user: { fullName: string; avatarUrl?: string | null };
  } | null;
  room?: { id: string; name: string; capacity: number } | null;
}

export interface Room {
  id: string;
  code: string | null;
  name: string;
  type: string;
  capacity: number;
  floor?: string | null;
  description?: string | null;
  status: string;
  createdAt?: string;
  _count?: { schedules: number };
  /** Cơ sở chứa phòng (phòng của đối tác) */
  branchId?: string | null;
  branch?: { id: string; name: string } | null;
}

interface MemberProfile {
  id: string;
  code: string;
  fullName: string;
  email?: string | null;
  phone: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  dateOfBirth?: string | null;
  address?: string | null;
  avatarUrl?: string | null;
  emergencyContact?: string | null;
  status: string;
  joinedAt: string;
}

export interface BodyMetric {
  id?: string;
  weightKg?: number;
  bodyFatPercent?: number;
  waistCm?: number;
  chestCm?: number;
  armCm?: number;
  thighCm?: number;
  note?: string;
  recordedAt?: string;
}

export interface ClassBookingRecord {
  id: string;
  title: string;
  type: 'PERSONAL_TRAINING' | 'GROUP_CLASS' | 'FREE_TRAINING';
  startTime: string;
  endTime: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
  description?: string | null;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface MemberMe {
  isTrainer: boolean;
  userId: string;
  email: string;
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  /** Phân loại hội viên: cộng đồng Gym Master hay hội viên phòng gym đối tác */
  affiliation?: MemberAffiliation;
  member: MemberProfile | null;
}

type MemberAffiliation =
  { type: 'COMMUNITY' } | { type: 'GYM'; gymName: string | null; branchName: string | null };

export interface Membership {
  id: string;
  memberId: string;
  packageId: string;
  startDate: string;
  endDate: string;
  price: string;
  discountAmount?: string | null;
  finalAmount?: string | null;
  remainingSessions?: number | null;
  ptSessionsIncluded?: number | null;
  ptSessionsUsed?: number;
  ptSessionValue?: string | null;
  freezeStartedAt?: string | null;
  freezeEndsAt?: string | null;
  status: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'SUSPENDED';
  /** Hội viên gửi yêu cầu hủy gói — chờ admin duyệt (null = không có) */
  cancelRequestedAt?: string | null;
  cancelRequestReason?: string | null;
  createdAt: string;
  package?: MembershipPackage;
  payments?: { id: string; amount: string; method: string; status: string; createdAt: string }[];
}

export interface MemberCheckIn {
  id: string;
  checkInTime: string;
  checkOutTime?: string | null;
  status: 'CHECKED_IN' | 'CHECKED_OUT';
  method?: string;
  notes?: string | null;
  durationMinutes?: number | null;
}

export interface CurrentCheckIn {
  checkedIn: boolean;
  checkInAt?: string | null;
  sinceMinutes?: number | null;
  checkInId?: string | null;
}

interface CheckInResultData {
  id: string;
  checkInAt: string;
  checkOutAt?: string | null;
  status: string;
  method?: string;
  durationMinutes?: number | null;
  member?: {
    id: string;
    code: string;
    fullName: string;
    avatarUrl?: string | null;
  } | null;
  membership?: { id: string; packageName?: string | null } | null;
}

export interface CheckInResult {
  success: boolean;
  message: string;
  data: CheckInResultData;
  /**
   * Quét khuôn mặt 1:N: CHECK_OUT khi hội viên đang trong phòng (quét lần 2).
   * ALREADY_*: vừa ra/vào chưa tới 5 phút → không đổi gì, hiện `message`.
   */
  action?: 'CHECK_IN' | 'CHECK_OUT' | 'ALREADY_IN' | 'ALREADY_OUT';
  /** Chỉ có ở check-in bằng khuôn mặt: độ khớp cosine + ảnh tham chiếu để lễ tân đối chiếu */
  face?: { similarity: number; imageData?: string | null };
}

export interface AdminCheckInRecord {
  id: string;
  memberId: string;
  checkInTime: string;
  checkOutTime?: string | null;
  status: 'CHECKED_IN' | 'CHECKED_OUT';
  method?: string;
  notes?: string | null;
  durationMinutes?: number | null;
  /** Cơ sở ghi nhận lượt tập (phòng gym đối tác) */
  branch?: { id: string; name: string } | null;
  member?: {
    id: string;
    code: string;
    fullName: string;
    phone?: string | null;
    avatarUrl?: string | null;
    ownerPartnerId?: string | null;
  } | null;
}

export interface CheckInsListResponse {
  data: AdminCheckInRecord[];
  total: number;
  page: number;
  limit: number;
}

export interface CurrentlyInsideRecord {
  id: string;
  memberId: string;
  member?: {
    id: string;
    code: string;
    fullName: string;
    phone?: string | null;
    avatarUrl?: string | null;
    ownerPartnerId?: string | null;
  } | null;
  packageName?: string | null;
  checkInTime: string;
  durationMinutes?: number | null;
  method?: string;
}

interface DailyAttendanceItem {
  date: string;
  checkIns: number;
  checkOuts: number;
}

export interface DailyAttendanceReport {
  data: DailyAttendanceItem[];
  summary: {
    totalCheckIns: number;
    totalCheckOuts: number;
    currentlyInside: number;
  };
}

interface HourlyAttendancePoint {
  hour: number;
  count: number;
}

export interface HourlyAttendanceReport {
  date: string;
  data: HourlyAttendancePoint[];
  peakHour: number | null;
  peakCount: number;
}

interface MemberAttendanceRow {
  member: {
    id: string;
    code: string;
    fullName: string;
    phone?: string | null;
    avatarUrl?: string | null;
    ownerPartnerId?: string | null;
  };
  totalVisits: number;
  /** Các cơ sở hội viên đã tập trong kỳ (id null = phòng hệ thống), nhiều lượt nhất trước */
  facilities: AttendanceFacility[];
  avgDuration: number;
  lastVisit: string | null;
}

interface AttendanceFacility {
  id: string | null;
  name: string;
  tier: GymTier | null;
  visits: number;
  lastVisit: string;
}

/** Lọc báo cáo chuyên cần theo hạng cơ sở; NONE = chưa xếp hạng, SYSTEM = phòng hệ thống */
export type AttendanceTierFilter = GymTier | 'NONE' | 'SYSTEM';

export interface MemberAttendanceReport {
  from: string;
  to: string;
  /** Cơ sở đối tác cho bộ lọc, đã sắp theo hạng (Premium → Plus → Standard → chưa xếp hạng) */
  facilityOptions: { id: string; name: string; tier: GymTier | null }[];
  data: MemberAttendanceRow[];
}

export interface Payment {
  id: string;
  code: string;
  amount: string;
  currency?: string;
  method: string;
  status: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED' | 'REFUNDED' | string;
  transactionRef?: string | null;
  notes?: string | null;
  paidAt?: string | null;
  confirmedAt?: string | null;
  /** Hoàn tiền: số tiền hoàn thực tế (có thể < amount) + phương thức trả lại tiền */
  refundAmount?: string | null;
  refundMethod?: string | null;
  confirmedBy?: { id: string; fullName: string; role?: string } | null;
  createdAt: string;
  membership?: {
    id?: string;
    startDate?: string | null;
    endDate?: string | null;
    status?: string | null;
    package?: { id: string; name: string; durationDays?: number } | null;
  } | null;
  invoice?: { id: string; invoiceNumber: string; status: string } | null;
}

export interface PaymentDetail extends Payment {
  member?: {
    id: string;
    code: string;
    fullName: string;
    phone: string;
    email?: string | null;
    address?: string | null;
    joinedAt?: string | null;
  };
  invoice?: Invoice | null;
  // Chỉ có khi phương thức BANK_TRANSFER
  bankInfo?: {
    bankName: string;
    shortName: string;
    accountName: string;
    accountNumber: string;
    branch: string;
    transferContent: string;
  } | null;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  subtotal: string;
  discount: string;
  total: string;
  status: 'DRAFT' | 'ISSUED' | 'PAID' | 'CANCELLED' | string;
  issuedAt: string;
  dueDate?: string | null;
  createdAt: string;
  membership?: {
    startDate?: string | null;
    endDate?: string | null;
    package?: { id: string; name: string; durationDays?: number } | null;
  } | null;
  payment?: {
    id: string;
    code: string;
    method: string;
    status: string;
    paidAt?: string | null;
    transactionRef?: string | null;
  } | null;
}

export interface AdminPaymentList {
  data: Payment[];
  total: number;
  page: number;
  limit: number;
  stats: {
    totalRevenue: string;
    revenueToday: string;
    pendingCount: number;
    paidCount: number;
    failedCount: number;
    cancelledCount: number;
    refundedCount: number;
    refundedTotal: string;
  };
}

export interface BankInfo {
  bankName: string;
  shortName: string;
  accountName: string;
  accountNumber: string;
  branch: string;
  note: string;
  transferContentFormat: string;
  gateways: { method: string; manualConfirmation: boolean; integrated: boolean }[];
}

/** Tài khoản nhận tiền (STK + ảnh QR) của đối tác / PT */
export interface PayoutBank {
  bankCode: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
  bankQrImage: string | null;
  bankUpdatedAt: string | null;
}

/** GET /reports/revenue-breakdown — thu về, chi đối tác, chi PT, lãi ròng (ADMIN/MANAGER) */
export interface RevenueBreakdown {
  range: { from: string | null; to: string | null };
  totals: {
    grossRevenue: number;
    partnerCommission: number;
    trainerPayout: number;
    trainerUnpaid: number;
    partnerUnpaid: number;
    totalCost: number;
    netProfit: number;
    /** Tỷ suất lãi 0..1 */
    margin: number;
  };
  sources: Record<'membership' | 'ptSession' | 'other', { revenue: number; count: number }>;
  partners: {
    partnerId: string;
    businessName: string;
    gymTier: GymTier | null;
    /** Tỷ lệ hoa hồng đối tác nhận, 0..1 */
    commissionRate: number;
    visits: number;
    visitValue: number;
    commission: number;
    retained: number;
    paidOut: number;
    unpaid: number;
    bank: PayoutBank | null;
  }[];
  trainers: {
    trainerId: string;
    fullName: string;
    avatarUrl: string | null;
    /** % Gym Master chiết khấu trên mỗi buổi, 0..100 */
    commissionRate: number;
    sessions: number;
    gross: number;
    trainerEarning: number;
    platformFee: number;
    paidOut: number;
    unpaid: number;
    bank: PayoutBank | null;
  }[];
}

export interface RevenueReport {
  stats: {
    revenueToday: string;
    revenueThisWeek: string;
    revenueThisMonth: string;
    revenueThisYear: string;
    totalRevenue: string;
    totalPaidCount: number;
    pendingCount: number;
    failedCount: number;
    cancelledCount: number;
    refundedThisMonth: string;
    refundedThisMonthCount: number;
    refundedCount: number;
  };
  byDay: { date: string; revenue: number; count: number }[];
  byMonth: { month: string; revenue: number; count: number }[];
  byMethod: { method: string; revenue: number; count: number }[];
  byPackage: { packageId: string; packageName: string; revenue: number; count: number }[];
  recentPayments: {
    id: string;
    code: string;
    amount: string;
    method: string;
    paidAt: string | null;
    member: { id: string; code: string; fullName: string };
    membership: { package: { id: string; name: string } } | null;
  }[];
  totalTransactions: number;
  data: { amount: string; createdAt: string }[];
}

export interface NotificationItem {
  id: string;
  title: string;
  content: string;
  type: string;
  isRead: boolean;
  readAt: string | null;
  link?: string | null;
  referenceType?: string | null;
  referenceId?: string | null;
  createdAt: string;
  member?: { id: string; code: string; fullName: string; phone?: string | null } | null;
  user?: { id: string; fullName: string; email: string; role: string } | null;
}

export interface NotificationListResponse {
  data: NotificationItem[];
  unreadCount: number;
  readCount: number;
  total: number;
}

export interface UnreadCountResponse {
  count: number;
}

export interface ReportSummary {
  totalMembers: number;
  activeMembers: number;
  expiredMembers: number;
  pendingMemberships: number;
  pendingPayments: number;
  newMembersThisMonth: number;
  totalRevenue: number | string;
  revenueThisMonth: number | string;
  totalTrainers: number;
  todayCheckIns: number;
  todayCheckOuts: number;
  currentlyInside: number;
}

export interface OverviewReport {
  summary: ReportSummary;
  revenue: {
    today: number | string;
    week: number | string;
    month: number | string;
    year: number | string;
    total: number | string;
  };
  attendance: {
    totalCheckIns: number;
    totalCheckOuts: number;
    peakHour: number | null;
    peakCount: number;
    avgPerDay: number;
  };
}

export interface MembersReport {
  stats: {
    totalMembers: number;
    activeMembers: number;
    expiredMembers: number;
    pendingMemberships: number;
  };
  byStatus: { status: string; count: number }[];
  growthByMonth: { month: string; count: number }[];
  recent: {
    id: string;
    code: string;
    fullName: string;
    joinedAt: string;
    _count: { payments: number; checkIns: number };
  }[];
}

export interface MembershipsReport {
  stats: {
    expiredCount: number;
    pendingCount: number;
    byMonth: { month: string; count: number }[];
  };
  byStatus: { status: string; count: number }[];
  packagePopularity: {
    packageId: string;
    packageName: string;
    price: number | string;
    count: number;
  }[];
}

export interface TrainersReport {
  stats: { totalTrainers: number; activeTrainers: number };
  data: {
    id: string;
    fullName: string;
    email: string;
    avatarUrl: string | null;
    status: string;
    memberCount: number;
    scheduleCount: number;
    completedSessions: number;
  }[];
}

export interface AttendanceReport {
  from: string;
  to: string;
  stats: {
    totalCheckIns: number;
    totalCheckOuts: number;
    peakHour: number | null;
    peakCount: number;
    avgPerDay: number;
  };
  byDay: { date: string; checkIns: number; checkOuts: number }[];
  byHour: { hour: number; count: number }[];
  byWeekday: { day: number; label: string; count: number }[];
  /** Số lượt theo hình thức check-in (MANUAL / STAFF / QR_CODE / FACE_ID) */
  byMethod: { method: string; count: number }[];
}

export interface MemberStats {
  isTrainer: boolean;
  totalCheckIns: number;
  monthCheckIns: number;
  weekCheckIns: number;
  remainingDays: number;
  membershipProgress: number;
  ptSessions: number;
  upcomingSessions?: number;
  monthSessions?: number;
  completedSessions?: number;
  trainer?: TrainerPublic | null;
  paymentSummary?: {
    totalSpent: string;
    paidCount: number;
    pendingCount: number;
    lastPayment: {
      id: string;
      code: string;
      amount: string;
      method: string;
      paidAt: string | null;
    } | null;
  };
  currentMembership: {
    id: string;
    packageName: string;
    price: string;
    startDate: string;
    endDate: string;
    status: string;
    remainingDays: number;
    progress: number;
    packageId?: string;
    packageType?: string;
    /** Gói lượt: tổng lượt và số lượt đã dùng (null với gói theo thời hạn) */
    visitLimit?: number | null;
    usedVisits?: number | null;
  } | null;
  /** Gói lượt vừa dùng hết lượt (không còn gói chạy) — hiện nút gia hạn / đổi gói */
  finishedMembership?: {
    id: string;
    packageId: string;
    packageName: string;
    startDate: string;
    endDate: string;
    visitLimit: number;
    usedVisits: number;
  } | null;
  pendingMembership?: {
    id: string;
    packageName: string;
    amount: string;
    createdAt: string;
    status: string;
  } | null;
}

interface SessionMemberInfo {
  id: string;
  code: string;
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
}

// ---------------------------------------------------------------------------
// Trainer / Training Sessions (Step 5)
// ---------------------------------------------------------------------------

export interface TrainerPublic {
  id: string;
  /** Cơ sở chính (PT của đối tác) */
  branchId?: string | null;
  branch?: { id: string; name: string } | null;
  specialization: string;
  certification?: string | null;
  experienceYears: number;
  bio?: string | null;
  rating: number;
  hourlyRate?: string | null;
  /** % chiết khấu GymMaster giữ lại mỗi buổi PT đặt qua hệ thống */
  commissionRate?: string | number | null;
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | null;
  dateOfBirth?: string | null;
  status: string;
  user: TrainerUser;
}

interface TrainerUser {
  id: string;
  email?: string;
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  status?: string;
}

export interface TrainerListItem extends TrainerPublic {
  _count?: {
    trainerMembers?: number;
    schedules?: number;
  };
}

export interface TrainerListResponse {
  data: TrainerListItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface TrainerMemberSummary {
  id: string;
  code: string;
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  status?: string;
  memberships?: {
    id: string;
    status: string;
    package?: { id: string; name: string } | null;
  }[];
}

export interface TrainerAssignment {
  id: string;
  trainerId: string;
  memberId: string;
  startDate: string;
  endDate?: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  note?: string | null;
  createdAt: string;
  trainer?: { id: string; user: TrainerUser };
  member?: TrainerMemberSummary;
}

/** Các field hồ sơ công khai PT tự sửa — bản nháp chờ admin duyệt */
export interface TrainerProfileDraft {
  specialization?: string;
  certification?: string | null;
  experienceYears?: number;
  bio?: string | null;
  avatarUrl?: string | null;
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | null;
  dateOfBirth?: string | null;
  hourlyRate?: number | null;
}

type TrainerProfileReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface TrainerDetail extends TrainerPublic {
  /** ADMIN = quản trị tạo, SELF = tạo từ đơn PT tự do được duyệt */
  source?: 'ADMIN' | 'SELF';
  /** PT riêng của phòng gym đối tác (NULL = PT hệ thống GymMaster) */
  ownerPartnerId?: string | null;
  pendingProfile?: TrainerProfileDraft | null;
  profileReviewStatus?: TrainerProfileReviewStatus | null;
  profileSubmittedAt?: string | null;
  profileReviewedAt?: string | null;
  profileRejectReason?: string | null;
  createdAt?: string;
  trainerMembers?: TrainerAssignment[];
  schedules?: TrainingSession[];
  stats?: {
    totalSessions: number;
    activeMembers: number;
    upcomingSessions: number;
    completedSessions: number;
  };
}

type SessionType = 'PERSONAL_TRAINING' | 'GROUP_CLASS' | 'FREE_TRAINING';
type ScheduleStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';

interface SessionTrainerInfo {
  id: string;
  specialization?: string;
  user: { id: string; fullName: string; phone?: string | null; avatarUrl?: string | null };
}

export interface TrainingSession {
  id: string;
  title: string;
  type: SessionType;
  startTime: string;
  endTime: string;
  status: ScheduleStatus;
  description?: string | null;
  notes?: string | null;
  cancellationNote?: string | null;
  completedAt?: string | null;
  roomId?: string | null;
  /** Sức chứa ca nhóm (null/undefined = buổi 1:1 hoặc tập tự do) */
  capacity?: number | null;
  createdAt?: string;
  trainer?: SessionTrainerInfo | null;
  member?: SessionMemberInfo | null;
  room?: { id: string; name: string; capacity?: number | null } | null;
}

export interface SessionProgress {
  id: string;
  sessionId: string;
  memberId: string;
  trainerId: string;
  note: string;
  performance?: string | null;
  recommendation?: string | null;
  createdAt: string;
  trainer?: { id: string; user: { id: string; fullName: string; avatarUrl?: string | null } };
}

export interface SessionDetail extends TrainingSession {
  progressNotes?: SessionProgress[];
}

export interface ClassSessionItem {
  id: string;
  title: string;
  type: SessionType;
  startTime: string;
  endTime: string;
  status: ScheduleStatus;
  description?: string | null;
  notes?: string | null;
  capacity: number;
  bookedCount: number;
  slotsLeft: number;
  booked: boolean;
  myBookingId?: string | null;
  trainer?: SessionTrainerInfo | null;
  room?: { id: string; name: string; capacity?: number | null } | null;
}

export interface SessionsListResponse {
  data: TrainingSession[];
  total: number;
  page: number;
  limit: number;
}

export interface MySessionsResponse {
  data: TrainingSession[];
  upcoming: number;
}

export interface TrainerSessionsResponse {
  data: TrainingSession[];
  stats: {
    today: number;
    upcoming: number;
    completed: number;
  };
}

interface AuditLogUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
}

export interface AuditLogItem {
  id: string;
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  ip?: string | null;
  createdAt: string;
  user?: AuditLogUser | null;
}

export interface AuditLogsListResponse {
  data: AuditLogItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  /** Danh sách action duy nhất phục vụ bộ lọc */
  actions: string[];
}

// ============ Đối tác phòng gym (Partner) ============

/** Trạng thái hồ sơ đối tác (inline để tránh export type chỉ dùng nội bộ). */
type PartnerStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

type PartnerUser = {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  role: string;
  status: string;
  createdAt: string;
};

type PartnerBranch = {
  id: string;
  partnerId: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  status: string;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PartnershipType = 'OWNER' | 'COMMUNITY';

/** Bảng giá gói hợp tác — admin sửa được */
export interface PartnershipPlan {
  code: PartnershipType;
  name: string;
  monthlyPrice: string | number;
  updatedAt?: string;
}

type PartnerBase = {
  id: string;
  userId: string;
  businessName: string;
  taxCode?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  status: PartnerStatus;
  /** Tỷ lệ hoa hồng lưu dạng 0..1 (0.3 = 30%). */
  commissionRate?: number | string;
  notes?: string | null;
  /** Hạng phòng gym do admin đánh giá (null = chưa xếp hạng) */
  gymTier?: GymTier | null;
  tierNote?: string | null;
  tierAssessedAt?: string | null;
  /** Loại hợp tác: OWNER (quản lý phòng gym riêng) | COMMUNITY (Gym Cộng đồng) */
  partnershipType?: PartnershipType | null;
  /** Phí hợp tác/tháng chốt lúc ký hợp đồng */
  monthlyFee?: string | number | null;
  contractStartAt?: string | null;
  contractEndAt?: string | null;
  createdAt: string;
  updatedAt: string;
  user?: PartnerUser;
  stats?: {
    branches?: number;
    paidPayments?: number;
    paidAmount?: string;
    pendingAmount?: string;
  };
};

export interface PartnerSummary extends PartnerBase {
  _count?: { branches: number };
  branches?: PartnerBranch[];
  payments?: unknown[];
}

export interface PartnerDetail extends PartnerBase {
  branches: PartnerBranch[];
  /** Yêu cầu gia hạn của đối tác chưa được xử lý */
  pendingRenewal?: { at: string; months: number | null; note: string | null } | null;
  payments: Array<{
    id: string;
    code: string;
    amount: string;
    status: string;
    method: string;
    paidAt?: string | null;
    createdAt: string;
    member?: { id: string; code: string; fullName: string } | null;
  }>;
}

export interface PartnerCommissionSummary {
  commissionRate: number;
  visitCount: number;
  totalRevenue: string;
  totalCommission: string;
  monthly: Array<{ month: string; amount: string }>;
  /** Hoa hồng gom theo hội viên, nhiều nhất trước (chỉ có ở /partners/me/commission) */
  byMember?: Array<{
    memberId: string;
    code: string;
    fullName: string;
    /** true = hội viên cộng đồng Gym Master, false = hội viên riêng của phòng */
    community: boolean;
    visitCount: number;
    revenue: string;
    commission: string;
    lastVisitAt: string;
  }>;
  /** 100 lượt gần nhất: giá 1 lượt × tỷ lệ chốt lúc check-in */
  recentVisits?: Array<{
    id: string;
    checkInTime: string;
    memberCode: string;
    memberName: string;
    unitPrice: string;
    commissionRate: number | null;
    commissionAmount: string;
    /** Gym Master đã chuyển hoa hồng của lượt này */
    paid?: boolean;
  }>;
  /** Tổng hoa hồng Gym Master đã chuyển (toàn thời gian) — chỉ ở /partners/me/commission */
  received?: string;
  /** Hoa hồng chưa được chuyển + số lượt tương ứng */
  pending?: string;
  pendingVisits?: number;
  /** Các lần Gym Master chuyển hoa hồng, mới nhất trước */
  payouts?: PartnerPayoutRecord[];
}

export interface PartnerPayoutRecord {
  id: string;
  amount: string;
  visitCount: number;
  periodFrom: string | null;
  periodTo: string | null;
  note: string | null;
  createdAt: string;
}

/** Hội viên Gym Master đã tập tại phòng đối tác — chỉ thông tin tối thiểu, không SĐT/email */
export interface PartnerNetworkMembers {
  partnershipType: PartnershipType | null;
  memberCount: number;
  visitCount: number;
  items: Array<{
    memberId: string;
    code: string;
    fullName: string;
    avatarUrl: string | null;
    visitCount: number;
    lastVisitAt: string;
    commission: string;
    packageName: string | null;
  }>;
}

export interface PartnerCommissionDetail extends PartnerCommissionSummary {
  partnerId: string;
  visits: Array<{
    id: string;
    checkInTime: string;
    checkOutTime?: string | null;
    method: string;
    unitPrice?: string | null;
    commissionRate?: number | string | null;
    commissionAmount?: string | null;
    member: { id: string; code: string; fullName: string };
  }>;
}

export interface PartnerRegisterResponse {
  message: string;
  partner: { id: string; businessName: string; status: PartnerStatus };
  user: { id: string; email: string; role: string };
}
