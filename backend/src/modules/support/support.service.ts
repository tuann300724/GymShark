import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ChatGateway } from '../chat/chat.gateway';
import { resolvePartnerIdForUser } from '../../common/utils/partner-scope';
import {
  SendSupportMessageDto,
  SupportConversationQueryDto,
} from './dto/support.dto';

/** MEMBER / PARTNER = phía khách (hội viên hoặc đối tác), STAFF = đội ngũ Gym Master */
type Side = 'MEMBER' | 'PARTNER' | 'STAFF';
const MESSAGE_LIMIT = 200;

const messageSelect = {
  id: true,
  conversationId: true,
  senderSide: true,
  content: true,
  imageData: true,
  createdAt: true,
  sender: { select: { id: true, fullName: true, avatarUrl: true, role: true } },
} satisfies Prisma.SupportMessageSelect;

const partnerSelect = {
  id: true,
  businessName: true,
  phone: true,
  email: true,
  status: true,
  partnershipType: true,
  gymTier: true,
  userId: true,
  user: { select: { avatarUrl: true } },
} satisfies Prisma.PartnerSelect;

/**
 * Kênh Chăm sóc khách hàng: mỗi hội viên Gym Master và mỗi đối tác (phòng gym) có 1 hội thoại
 * với đội ngũ quản trị (ADMIN / MANAGER / STAFF). Tách riêng khỏi chat HLV.
 * Cột memberUnread = số tin "phía khách" (hội viên hoặc đối tác) chưa đọc.
 */
@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly gateway: ChatGateway,
  ) {}

  private async memberOf(userId: string) {
    const member = await this.prisma.member.findUnique({
      where: { userId },
      select: { id: true, code: true, fullName: true, ownerPartnerId: true },
    });
    if (!member) throw new ForbiddenException('Tài khoản chưa gắn hồ sơ hội viên.');
    return member;
  }

  /** Đối tác của tài khoản (chủ hoặc nhân viên đối tác) — cả doanh nghiệp dùng chung 1 hội thoại */
  private async partnerOf(userId: string) {
    const partnerId = await resolvePartnerIdForUser(this.prisma, userId);
    const partner = partnerId
      ? await this.prisma.partner.findUnique({
          where: { id: partnerId },
          select: { id: true, businessName: true, userId: true },
        })
      : null;
    if (!partner) throw new ForbiddenException('Tài khoản chưa gắn hồ sơ đối tác.');
    return partner;
  }

  private async ensurePartnerConversation(partnerId: string) {
    return this.prisma.supportConversation.upsert({
      where: { partnerId },
      update: {},
      create: { partnerId },
    });
  }

  /** Mọi tài khoản phía đối tác (chủ + nhân viên) — để đẩy realtime / thông báo */
  private async partnerUserIds(partner: { id: string; userId: string }) {
    const staff = await this.prisma.user.findMany({
      where: { ownerPartnerId: partner.id, role: 'PARTNER', status: 'ACTIVE' },
      select: { id: true },
    });
    return [partner.userId, ...staff.map((s) => s.id)];
  }

  private async ensureConversation(memberId: string) {
    return this.prisma.supportConversation.upsert({
      where: { memberId },
      update: {},
      create: { memberId },
    });
  }

  private preview(dto: SendSupportMessageDto) {
    const text = dto.content?.trim();
    if (text) return text.length > 120 ? `${text.slice(0, 117)}…` : text;
    return '[Hình ảnh]';
  }

  private validate(dto: SendSupportMessageDto) {
    if (!dto.content?.trim() && !dto.imageData) {
      throw new BadRequestException('Nội dung tin nhắn không được để trống.');
    }
  }

  private async listMessages(conversationId: string) {
    const rows = await this.prisma.supportMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: MESSAGE_LIMIT,
      select: messageSelect,
    });
    return rows.reverse();
  }

  private async conversationView(id: string) {
    const conv = await this.prisma.supportConversation.findUnique({
      where: { id },
      include: {
        partner: { select: partnerSelect },
        member: {
          select: {
            id: true,
            code: true,
            fullName: true,
            phone: true,
            email: true,
            avatarUrl: true,
            userId: true,
            memberships: {
              where: { status: 'ACTIVE' },
              orderBy: { endDate: 'desc' },
              take: 1,
              select: { endDate: true, package: { select: { name: true } } },
            },
          },
        },
      },
    });
    if (!conv) throw new NotFoundException('Không tìm thấy hội thoại.');
    if (!conv.member) return { ...conv, member: null };
    const { memberships, ...member } = conv.member;
    return {
      ...conv,
      member: {
        ...member,
        activePackage: memberships[0]?.package.name ?? null,
        activeUntil: memberships[0]?.endDate ?? null,
      },
    };
  }

  /** Gửi tin chung cho cả 2 phía: lưu, cập nhật bộ đếm, đẩy realtime, báo chuông lần đầu */
  private async send(conversationId: string, senderId: string, side: Side, dto: SendSupportMessageDto) {
    this.validate(dto);
    const before = await this.prisma.supportConversation.findUnique({
      where: { id: conversationId },
      include: {
        member: { select: { id: true, code: true, fullName: true, userId: true } },
        partner: { select: { id: true, businessName: true, userId: true } },
      },
    });
    if (!before) throw new NotFoundException('Không tìm thấy hội thoại.');
    const fromClient = side !== 'STAFF';

    const [message] = await this.prisma.$transaction([
      this.prisma.supportMessage.create({
        data: {
          conversationId,
          senderId,
          senderSide: side,
          content: dto.content?.trim() || null,
          imageData: dto.imageData ?? null,
        },
        select: messageSelect,
      }),
      this.prisma.supportConversation.update({
        where: { id: conversationId },
        data: {
          lastMessageAt: new Date(),
          lastMessagePreview: this.preview(dto),
          lastSenderRole: side,
          // Hội viên / đối tác nhắn lại → tự mở lại hội thoại đã giải quyết
          ...(fromClient
            ? { staffUnread: { increment: 1 }, status: 'OPEN' }
            : { memberUnread: { increment: 1 }, staffUnread: 0 }),
        },
      }),
    ]);

    const payload = {
      conversationId,
      memberId: before.member?.id ?? null,
      partnerId: before.partner?.id ?? null,
      message,
    };
    const clientUserIds = before.partner
      ? await this.partnerUserIds(before.partner)
      : before.member?.userId
        ? [before.member.userId]
        : [];
    for (const uid of clientUserIds) this.gateway.emitToUser(uid, 'support:message', payload);
    this.gateway.emitToAdmins('support:message', payload);

    // Chuông thông báo chỉ khi bên kia chưa có tin chưa đọc (tránh spam mỗi tin)
    if (fromClient && before.staffUnread === 0) {
      const who = before.partner
        ? `${before.partner.businessName} (đối tác)`
        : `${before.member?.fullName} (${before.member?.code})`;
      await this.notifications.notifyAdmins({
        type: 'SYSTEM',
        title: before.partner ? 'Tin nhắn mới từ đối tác 💬' : 'Tin nhắn CSKH mới 💬',
        content: `${who}: ${this.preview(dto)}`,
        link: `/admin/support-chat?c=${conversationId}`,
        referenceType: 'SUPPORT_MESSAGE',
        referenceId: message.id,
      });
    }
    if (side === 'STAFF' && before.memberUnread === 0) {
      if (before.member) {
        await this.notifications.create({
          memberId: before.member.id,
          type: 'SYSTEM',
          title: 'Gym Master đã trả lời bạn 💬',
          content: this.preview(dto),
          link: '/member/messages?tab=support',
          referenceType: 'SUPPORT_MESSAGE',
          referenceId: message.id,
        });
      }
      for (const uid of before.partner ? clientUserIds : []) {
        await this.notifications.create({
          userId: uid,
          type: 'SYSTEM',
          title: 'Gym Master đã trả lời doanh nghiệp của bạn 💬',
          content: this.preview(dto),
          link: '/partner/messages',
          referenceType: 'SUPPORT_MESSAGE',
          referenceId: message.id,
        });
      }
    }
    return message;
  }

  // ---------------------------------------------------------------------------
  // Hội viên
  // ---------------------------------------------------------------------------

  async getMyThread(userId: string) {
    const member = await this.memberOf(userId);
    const conv = await this.ensureConversation(member.id);
    if (conv.memberUnread > 0) {
      await this.prisma.supportConversation.update({
        where: { id: conv.id },
        data: { memberUnread: 0 },
      });
    }
    return {
      conversation: { id: conv.id, status: conv.status, memberUnread: 0 },
      messages: await this.listMessages(conv.id),
    };
  }

  async sendAsMember(userId: string, dto: SendSupportMessageDto) {
    const member = await this.memberOf(userId);
    const conv = await this.ensureConversation(member.id);
    return this.send(conv.id, userId, 'MEMBER', dto);
  }

  async myUnread(userId: string) {
    const member = await this.prisma.member.findUnique({ where: { userId }, select: { id: true } });
    if (!member) return { count: 0 };
    const conv = await this.prisma.supportConversation.findUnique({
      where: { memberId: member.id },
      select: { memberUnread: true },
    });
    return { count: conv?.memberUnread ?? 0 };
  }

  // ---------------------------------------------------------------------------
  // Đối tác (chủ + nhân viên đối tác dùng chung 1 hội thoại)
  // ---------------------------------------------------------------------------

  async getPartnerThread(userId: string) {
    const partner = await this.partnerOf(userId);
    const conv = await this.ensurePartnerConversation(partner.id);
    if (conv.memberUnread > 0) {
      await this.prisma.supportConversation.update({
        where: { id: conv.id },
        data: { memberUnread: 0 },
      });
      // Các tài khoản khác của doanh nghiệp cập nhật huy hiệu chưa đọc
      for (const uid of await this.partnerUserIds(partner)) {
        this.gateway.emitToUser(uid, 'support:read', { conversationId: conv.id });
      }
    }
    return {
      conversation: { id: conv.id, status: conv.status, memberUnread: 0 },
      messages: await this.listMessages(conv.id),
    };
  }

  async sendAsPartner(userId: string, dto: SendSupportMessageDto) {
    const partner = await this.partnerOf(userId);
    const conv = await this.ensurePartnerConversation(partner.id);
    return this.send(conv.id, userId, 'PARTNER', dto);
  }

  async partnerUnread(userId: string) {
    const partnerId = await resolvePartnerIdForUser(this.prisma, userId);
    if (!partnerId) return { count: 0 };
    const conv = await this.prisma.supportConversation.findUnique({
      where: { partnerId },
      select: { memberUnread: true },
    });
    return { count: conv?.memberUnread ?? 0 };
  }

  // ---------------------------------------------------------------------------
  // Đội ngũ CSKH (ADMIN / MANAGER / STAFF)
  // ---------------------------------------------------------------------------

  async listConversations(query: SupportConversationQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 30;
    const search = query.search?.trim();
    const where: Prisma.SupportConversationWhereInput = {
      lastMessageAt: { not: null },
      ...(query.status === 'OPEN' || query.status === 'RESOLVED' ? { status: query.status } : {}),
      ...(query.status === 'UNREAD' ? { staffUnread: { gt: 0 } } : {}),
      ...(query.kind === 'MEMBER' ? { memberId: { not: null } } : {}),
      ...(query.kind === 'PARTNER' ? { partnerId: { not: null } } : {}),
      ...(search
        ? {
            OR: [
              {
                member: {
                  is: {
                    OR: [
                      { fullName: { contains: search } },
                      { code: { contains: search } },
                      { phone: { contains: search } },
                    ],
                  },
                },
              },
              {
                partner: {
                  is: {
                    OR: [
                      { businessName: { contains: search } },
                      { phone: { contains: search } },
                      { email: { contains: search } },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    };
    const [rows, total, unreadTotal, openTotal] = await Promise.all([
      this.prisma.supportConversation.findMany({
        where,
        orderBy: [{ staffUnread: 'desc' }, { lastMessageAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          member: { select: { id: true, code: true, fullName: true, avatarUrl: true, phone: true } },
          partner: {
            select: { id: true, businessName: true, phone: true, user: { select: { avatarUrl: true } } },
          },
        },
      }),
      this.prisma.supportConversation.count({ where }),
      this.prisma.supportConversation.count({ where: { staffUnread: { gt: 0 } } }),
      this.prisma.supportConversation.count({
        where: { status: 'OPEN', lastMessageAt: { not: null } },
      }),
    ]);
    return { data: rows, total, page, limit, unreadTotal, openTotal };
  }

  async staffThread(conversationId: string) {
    const conv = await this.conversationView(conversationId);
    if (conv.staffUnread > 0) {
      await this.prisma.supportConversation.update({
        where: { id: conversationId },
        data: { staffUnread: 0 },
      });
      this.gateway.emitToAdmins('support:read', { conversationId });
    }
    return { conversation: { ...conv, staffUnread: 0 }, messages: await this.listMessages(conversationId) };
  }

  async sendAsStaff(userId: string, conversationId: string, dto: SendSupportMessageDto) {
    return this.send(conversationId, userId, 'STAFF', dto);
  }

  async updateStatus(conversationId: string, status: 'OPEN' | 'RESOLVED') {
    const conv = await this.prisma.supportConversation.findUnique({ where: { id: conversationId } });
    if (!conv) throw new NotFoundException('Không tìm thấy hội thoại.');
    const updated = await this.prisma.supportConversation.update({
      where: { id: conversationId },
      data: { status },
    });
    this.gateway.emitToAdmins('support:read', { conversationId });
    return updated;
  }

  async staffUnread() {
    const count = await this.prisma.supportConversation.count({ where: { staffUnread: { gt: 0 } } });
    return { count };
  }
}
