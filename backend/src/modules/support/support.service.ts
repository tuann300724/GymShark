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
import {
  SendSupportMessageDto,
  SupportConversationQueryDto,
} from './dto/support.dto';

type Side = 'MEMBER' | 'STAFF';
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

/**
 * Kênh Chăm sóc khách hàng: mỗi hội viên Gym Master có 1 hội thoại với đội ngũ quản trị
 * (ADMIN / MANAGER / STAFF). Tách riêng khỏi chat HLV để không ảnh hưởng luồng PT.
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
      include: { member: { select: { id: true, code: true, fullName: true, userId: true } } },
    });
    if (!before) throw new NotFoundException('Không tìm thấy hội thoại.');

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
          // Hội viên nhắn lại → tự mở lại hội thoại đã giải quyết
          ...(side === 'MEMBER'
            ? { staffUnread: { increment: 1 }, status: 'OPEN' }
            : { memberUnread: { increment: 1 }, staffUnread: 0 }),
        },
      }),
    ]);

    const payload = { conversationId, memberId: before.member.id, message };
    if (before.member.userId) this.gateway.emitToUser(before.member.userId, 'support:message', payload);
    this.gateway.emitToAdmins('support:message', payload);

    // Chuông thông báo chỉ khi bên kia chưa có tin chưa đọc (tránh spam mỗi tin)
    if (side === 'MEMBER' && before.staffUnread === 0) {
      await this.notifications.notifyAdmins({
        type: 'SYSTEM',
        title: 'Tin nhắn CSKH mới 💬',
        content: `${before.member.fullName} (${before.member.code}): ${this.preview(dto)}`,
        link: `/admin/support-chat?c=${conversationId}`,
        referenceType: 'SUPPORT_MESSAGE',
        referenceId: message.id,
      });
    }
    if (side === 'STAFF' && before.memberUnread === 0) {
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
      ...(search
        ? {
            member: {
              is: {
                OR: [
                  { fullName: { contains: search } },
                  { code: { contains: search } },
                  { phone: { contains: search } },
                ],
              },
            },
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
