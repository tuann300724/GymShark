import { ForbiddenException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { Role } from "../enums/role.enum";

/** Quá giờ kết thúc ca bao lâu thì coi như quên ra ca — khớp FORGOT_OUT_HOURS ở work-shifts */
const FORGOT_OUT_MS = 2 * 3_600_000;

/**
 * Nhân viên của phòng gym đối tác (role PARTNER, có ownerPartnerId) chỉ được thao tác tại quầy
 * (check-in/check-out hội viên, bán nước) khi đang trong ca làm (đã "Vào ca", chưa ra ca).
 * Chủ đối tác, admin và lễ tân hệ thống không bị ràng buộc.
 */
export async function assertStaffOnShift(
  prisma: PrismaService,
  actorId: string | undefined,
): Promise<void> {
  if (!actorId) return;
  const user = await prisma.user.findUnique({
    where: { id: actorId },
    select: { role: true, ownerPartnerId: true },
  });
  if (user?.role !== Role.PARTNER || !user.ownerPartnerId) return;
  const shift = await prisma.workShift.findFirst({
    where: {
      staffId: actorId,
      status: "IN_PROGRESS",
      endAt: { gt: new Date(Date.now() - FORGOT_OUT_MS) },
    },
    select: { id: true },
  });
  if (!shift) {
    throw new ForbiddenException(
      'Bạn chưa vào ca làm. Bấm "Vào ca" ở thanh trên cùng (hoặc mục Ca làm của tôi) rồi thao tác lại.',
    );
  }
}
