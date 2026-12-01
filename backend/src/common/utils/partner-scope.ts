import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { Role } from "../enums/role.enum";
import { currentRequest, memoInRequest } from "./request-context";

/**
 * Phạm vi dữ liệu theo đối tác (phòng gym tự quản lý).
 *
 * - Tài khoản PARTNER chỉ thấy/sửa dữ liệu có `ownerPartnerId = partner.id`.
 * - Tài khoản hệ thống (ADMIN/MANAGER/STAFF/TRAINER) chỉ thấy dữ liệu của Gym Master
 *   (`ownerPartnerId = null`) — sổ sách đối tác không lẫn vào doanh thu hệ thống.
 *
 * `null` = phạm vi hệ thống, chuỗi = id đối tác.
 */
export type OwnerScope = string | null;

export interface ScopeActor {
  id?: string;
  role?: string;
}

/**
 * Đối tác của một tài khoản PARTNER: chủ đối tác (Partner.userId) hoặc nhân viên
 * của đối tác (User.ownerPartnerId). Trả null nếu tài khoản không gắn đối tác nào.
 */
export async function resolvePartnerIdForUser(
  prisma: PrismaService,
  userId: string | undefined,
): Promise<string | null> {
  if (!userId) return null;
  const own = await prisma.partner.findUnique({ where: { userId }, select: { id: true } });
  if (own) return own.id;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, ownerPartnerId: true },
  });
  return user?.role === Role.PARTNER ? (user.ownerPartnerId ?? null) : null;
}

/** Chỉ chủ đối tác (không phải nhân viên) được quản lý nhân viên, cơ sở, hợp đồng. */
export async function assertPartnerOwner(
  prisma: PrismaService,
  userId: string | undefined,
): Promise<void> {
  if (!userId) throw new ForbiddenException("Phiên đăng nhập không hợp lệ");
  const own = await prisma.partner.findUnique({ where: { userId }, select: { id: true } });
  if (!own) {
    throw new ForbiddenException("Chỉ chủ tài khoản đối tác được thực hiện thao tác này");
  }
}

export async function resolveOwnerScope(
  prisma: PrismaService,
  actor: ScopeActor | undefined,
): Promise<OwnerScope> {
  if (actor?.role !== Role.PARTNER) return null;
  if (!actor.id) throw new ForbiddenException("Phiên đăng nhập không hợp lệ");
  const partnerId = await resolvePartnerIdForUser(prisma, actor.id);
  const partner = partnerId
    ? await prisma.partner.findUnique({
        where: { id: partnerId },
        select: { id: true, status: true },
      })
    : null;
  if (!partner) throw new ForbiddenException("Không tìm thấy hồ sơ đối tác của tài khoản này");
  if (partner.status !== "APPROVED") {
    throw new ForbiddenException("Tài khoản đối tác chưa được duyệt hoặc đang bị khóa");
  }
  return partner.id;
}

/** Điều kiện where cho bảng có cột ownerPartnerId (Member, MembershipPackage). */
export function ownerWhere(scope: OwnerScope) {
  return { ownerPartnerId: scope };
}

/** Điều kiện where cho bảng gắn với hội viên (Membership, Payment, Invoice). */
export function memberOwnerWhere(scope: OwnerScope) {
  return { member: { is: { ownerPartnerId: scope } } };
}

/** Bản ghi không thuộc phạm vi → coi như không tồn tại (không lộ dữ liệu đối tác khác). */
export function assertInScope(
  ownerPartnerId: string | null | undefined,
  scope: OwnerScope,
  message = "Không tìm thấy dữ liệu",
): void {
  if ((ownerPartnerId ?? null) !== scope) throw new NotFoundException(message);
}

// ---------------------------------------------------------------------------
// Phạm vi CƠ SỞ (PartnerBranch) trong một đối tác
// ---------------------------------------------------------------------------

/**
 * Cơ sở áp dụng cho request hiện tại của một đối tác:
 * - lockedBranchId: nhân viên đối tác được gắn 1 cơ sở → luôn bị khoá vào cơ sở đó.
 * - selectedBranchId: chủ đối tác (hoặc nhân viên quản lý chung) chọn cơ sở ở header
 *   (gửi qua header `X-Branch-Id`) — đã kiểm tra thuộc đối tác.
 * - singleBranchId: đối tác chỉ có 1 cơ sở đang hoạt động → mặc định cơ sở đó.
 */
export interface BranchScope {
  partnerId: string;
  lockedBranchId: string | null;
  selectedBranchId: string | null;
  activeBranchCount: number;
  singleBranchId: string | null;
}

/** So sánh id không phân biệt hoa thường (UNIQUEIDENTIFIER SQL Server trả chữ hoa) */
export function sameId(a?: string | null, b?: string | null): boolean {
  return Boolean(a && b && a.toLowerCase() === b.toLowerCase());
}

export async function resolveBranchScope(
  prisma: PrismaService,
  partnerId: OwnerScope,
): Promise<BranchScope | null> {
  if (!partnerId) return null;
  return memoInRequest(`branch-scope:${partnerId}`, async () => {
    const req = currentRequest();
    const userId = req?.user?.id;
    const rawHeader = req?.headers?.["x-branch-id"];
    const header = (Array.isArray(rawHeader) ? rawHeader[0] : rawHeader)?.trim() || null;

    const [user, branches] = await Promise.all([
      userId
        ? prisma.user.findUnique({
            where: { id: userId },
            select: { role: true, ownerPartnerId: true, branchId: true },
          })
        : null,
      prisma.partnerBranch.findMany({
        where: { partnerId },
        select: { id: true, status: true },
      }),
    ]);
    const find = (id: string | null | undefined) => branches.find((b) => sameId(b.id, id));

    const locked =
      user?.role === Role.PARTNER && sameId(user.ownerPartnerId, partnerId) && user.branchId
        ? (find(user.branchId)?.id ?? null)
        : null;
    const active = branches.filter((b) => b.status === "ACTIVE");
    return {
      partnerId,
      lockedBranchId: locked,
      selectedBranchId: find(header)?.id ?? null,
      activeBranchCount: active.length,
      singleBranchId: active.length === 1 ? active[0].id : null,
    };
  });
}

/**
 * Cơ sở để LỌC danh sách (null = không lọc). `applyLock = false` dùng cho dữ liệu dùng chung
 * toàn doanh nghiệp (vd hội viên tập được mọi cơ sở): nhân viên gắn cơ sở vẫn thấy toàn bộ,
 * chỉ khi chủ đối tác chọn cơ sở ở header mới lọc.
 */
export async function branchFilter(
  prisma: PrismaService,
  partnerId: OwnerScope,
  { applyLock = true }: { applyLock?: boolean } = {},
): Promise<string | null> {
  const scope = await resolveBranchScope(prisma, partnerId);
  if (!scope) return null;
  if (scope.lockedBranchId) return applyLock ? scope.lockedBranchId : null;
  return scope.selectedBranchId;
}

/** Cơ sở ghi nhận cho thao tác mới (check-in, thu tiền, tạo mới không chọn cơ sở) */
export async function defaultBranchId(
  prisma: PrismaService,
  partnerId: OwnerScope,
): Promise<string | null> {
  const scope = await resolveBranchScope(prisma, partnerId);
  if (!scope) return null;
  return scope.lockedBranchId ?? scope.selectedBranchId ?? scope.singleBranchId;
}

/**
 * Kiểm tra cơ sở do client gửi lên (form tạo/sửa).
 * - undefined → giữ nguyên. null/"" → bỏ gán (không được khi đang bị khoá cơ sở).
 * - Phạm vi hệ thống (admin Gym Master) → bỏ qua, không gán cơ sở đối tác.
 * - Nhân viên bị khoá cơ sở chỉ được dùng đúng cơ sở của mình.
 */
export async function assertBranchInScope(
  prisma: PrismaService,
  partnerId: OwnerScope,
  branchId: string | null | undefined,
): Promise<string | null | undefined> {
  if (branchId === undefined || !partnerId) return undefined;
  const scope = await resolveBranchScope(prisma, partnerId);
  if (!scope) return undefined;
  if (branchId === null || branchId === "") {
    if (scope.lockedBranchId) {
      throw new ForbiddenException("Bạn chỉ được thao tác trong cơ sở của mình");
    }
    return null;
  }
  const branch = await prisma.partnerBranch.findFirst({
    where: { id: branchId, partnerId },
    select: { id: true },
  });
  if (!branch) throw new BadRequestException("Cơ sở không thuộc doanh nghiệp của bạn");
  if (scope.lockedBranchId && !sameId(scope.lockedBranchId, branch.id)) {
    throw new ForbiddenException("Bạn chỉ được thao tác trong cơ sở của mình");
  }
  return branch.id;
}

/** Cơ sở khi tạo mới: cơ sở client gửi (đã kiểm tra) hoặc cơ sở mặc định của request */
export async function branchForCreate(
  prisma: PrismaService,
  partnerId: OwnerScope,
  requested: string | null | undefined,
): Promise<string | null> {
  if (!partnerId) return null;
  const checked = await assertBranchInScope(prisma, partnerId, requested);
  if (checked !== undefined) return checked;
  return defaultBranchId(prisma, partnerId);
}

/** Thông tin cơ sở gọn để trả kèm danh sách */
export const BRANCH_BRIEF_SELECT = { id: true, name: true } as const;
