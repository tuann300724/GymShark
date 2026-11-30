import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit-logs/audit-logs.service";
import { NotificationsService } from "../notifications/notifications.service";
import {
  CreateCommentDto,
  CreateSocialPostDto,
  ModeratePostDto,
  QuerySocialPostsDto,
  ReactDto,
  ReportPostDto,
  UpdateSocialPostDto,
} from "./dto/social.dto";

export interface SocialActor {
  id: string;
  role: string;
}

/** Vai trò được kiểm duyệt bảng tin (ẩn/khôi phục bài, xoá bài & bình luận người khác) */
const MODERATOR_ROLES = ["ADMIN", "MANAGER"];
/** Tổng dung lượng ảnh 1 bài — dưới giới hạn body JSON 4MB của server */
const MAX_TOTAL_IMAGE_CHARS = 3_600_000;

const AUTHOR_SELECT = {
  id: true,
  fullName: true,
  avatarUrl: true,
  role: true,
  member: { select: { id: true, avatarUrl: true } },
} satisfies Prisma.UserSelect;

const POST_SELECT = {
  id: true,
  content: true,
  status: true,
  hiddenReason: true,
  hiddenAt: true,
  reactionCount: true,
  commentCount: true,
  editedAt: true,
  createdAt: true,
  authorId: true,
  author: { select: AUTHOR_SELECT },
  media: {
    select: { id: true, width: true, height: true },
    orderBy: { sortOrder: "asc" },
  },
  _count: { select: { reports: { where: { status: "OPEN" } } } },
} satisfies Prisma.SocialPostSelect;

type PostRow = Prisma.SocialPostGetPayload<{ select: typeof POST_SELECT }>;
type AuthorRow = Prisma.UserGetPayload<{ select: typeof AUTHOR_SELECT }>;

/** Chỉ thông tin công khai của tác giả — KHÔNG trả email/SĐT */
function publicAuthor(author: AuthorRow) {
  return {
    id: author.id,
    fullName: author.fullName,
    avatarUrl: author.avatarUrl ?? author.member?.avatarUrl ?? null,
    role: author.role,
  };
}

/** Trang bảng tin của người nhận thông báo theo vai trò */
function feedLink(role: string, postId: string): string | undefined {
  if (role === "MEMBER") return `/member/feed?post=${postId}`;
  if (role === "TRAINER") return `/trainer/feed?post=${postId}`;
  if (["ADMIN", "MANAGER", "STAFF"].includes(role)) return `/admin/feed?post=${postId}`;
  return undefined;
}

function preview(text: string | null | undefined, max = 60): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return "bài viết có ảnh";
  return clean.length > max ? `"${clean.slice(0, max)}…"` : `"${clean}"`;
}

@Injectable()
export class SocialService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private isModerator(actor: SocialActor) {
    return MODERATOR_ROLES.includes(actor.role);
  }

  // ---------------------------------------------------------------------------
  // Bài viết
  // ---------------------------------------------------------------------------

  async listPosts(actor: SocialActor, query: QuerySocialPostsDto) {
    const limit = query.limit ?? 10;
    const mod = this.isModerator(actor);
    const filter = mod ? (query.filter ?? "ACTIVE") : "ACTIVE";

    const where: Prisma.SocialPostWhereInput = {};
    if (filter === "ACTIVE") {
      // Người thường vẫn thấy bài của chính mình đã bị ẩn (kèm lý do)
      if (mod) where.status = "ACTIVE";
      else where.OR = [{ status: "ACTIVE" }, { authorId: actor.id }];
    } else if (filter === "HIDDEN") {
      where.status = "HIDDEN";
    } else if (filter === "REPORTED") {
      where.reports = { some: { status: "OPEN" } };
    }
    if (query.authorId) where.authorId = query.authorId;

    const rows = await this.prisma.socialPost.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: POST_SELECT,
    });

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: await this.decorate(actor, page),
      nextCursor: hasMore ? page[page.length - 1].id : null,
    };
  }

  async getPost(actor: SocialActor, id: string) {
    const row = await this.prisma.socialPost.findUnique({ where: { id }, select: POST_SELECT });
    if (!row || !this.canView(actor, row)) throw new NotFoundException("Không tìm thấy bài viết");
    const [post] = await this.decorate(actor, [row]);
    return post;
  }

  private canView(actor: SocialActor, post: { status: string; authorId: string }) {
    return post.status === "ACTIVE" || post.authorId === actor.id || this.isModerator(actor);
  }

  /** Thêm tóm tắt cảm xúc, cảm xúc của tôi và quyền thao tác cho từng bài */
  private async decorate(actor: SocialActor, rows: PostRow[]) {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [grouped, mine] = await Promise.all([
      this.prisma.socialPostReaction.groupBy({
        by: ["postId", "type"],
        where: { postId: { in: ids } },
        _count: { _all: true },
      }),
      this.prisma.socialPostReaction.findMany({
        where: { postId: { in: ids }, userId: actor.id },
        select: { postId: true, type: true },
      }),
    ]);
    const mod = this.isModerator(actor);

    return rows.map((row) => {
      const isAuthor = row.authorId === actor.id;
      const reactions = grouped
        .filter((g) => g.postId === row.id)
        .map((g) => ({ type: g.type, count: g._count._all }))
        .sort((a, b) => b.count - a.count);
      return {
        id: row.id,
        content: row.content,
        status: row.status,
        hiddenReason: isAuthor || mod ? row.hiddenReason : null,
        hiddenAt: row.hiddenAt,
        createdAt: row.createdAt,
        editedAt: row.editedAt,
        author: publicAuthor(row.author),
        media: row.media.map((m) => ({ ...m, url: `/social/media/${m.id}` })),
        reactionCount: row.reactionCount,
        commentCount: row.commentCount,
        reactions,
        myReaction: mine.find((m) => m.postId === row.id)?.type ?? null,
        openReports: mod ? row._count.reports : 0,
        canEdit: isAuthor && row.status === "ACTIVE",
        canDelete: isAuthor || mod,
        canModerate: mod,
        canReport: !isAuthor && row.status === "ACTIVE",
      };
    });
  }

  async createPost(actor: SocialActor, dto: CreateSocialPostDto) {
    const content = dto.content?.trim() || null;
    const images = dto.images ?? [];
    if (!content && images.length === 0) {
      throw new BadRequestException("Bài viết cần có nội dung hoặc ít nhất 1 ảnh");
    }
    const totalChars = images.reduce((sum, img) => sum + img.dataUrl.length, 0);
    if (totalChars > MAX_TOTAL_IMAGE_CHARS) {
      throw new BadRequestException("Tổng dung lượng ảnh quá lớn, vui lòng bớt ảnh");
    }

    const created = await this.prisma.socialPost.create({
      data: {
        authorId: actor.id,
        content,
        media: {
          create: images.map((img, index) => ({
            dataUrl: img.dataUrl,
            width: img.width ?? null,
            height: img.height ?? null,
            sortOrder: index,
          })),
        },
      },
      select: { id: true },
    });
    const post = await this.getPost(actor, created.id);

    // Thông báo chuông: gửi bất đồng bộ, không block response
    void this.notifySelfPost(actor, created.id, post.content).catch(() => {});
    void this.notifications
      .notifyAdmins(
        {
          type: "SYSTEM",
          title: "Bài viết mới trên Bảng tin",
          content: `${post.author.fullName} vừa đăng: ${preview(post.content)}`,
          link: `/admin/feed?post=${created.id}`,
          referenceType: "SOCIAL_POST",
          referenceId: created.id,
        },
        actor.id,
      )
      .catch(() => {});

    return post;
  }

  /** Gửi thông báo xác nhận đăng bài cho chính người đăng */
  private async notifySelfPost(actor: SocialActor, postId: string, content: string | null) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: actor.id },
        select: { member: { select: { id: true } } },
      });
      const isMember = actor.role === "MEMBER" && user?.member;
      await this.notifications.create({
        ...(isMember ? { memberId: user!.member!.id } : { userId: actor.id }),
        type: "SYSTEM",
        title: "Bài viết đã được đăng",
        content: `Bài viết của bạn đã xuất hiện trên Bảng tin: ${preview(content)}`,
        link: feedLink(actor.role, postId),
        referenceType: "SOCIAL_POST",
        referenceId: postId,
      });
    } catch {
      // Thông báo phụ không được làm hỏng thao tác chính
    }
  }

  async updatePost(actor: SocialActor, id: string, dto: UpdateSocialPostDto) {
    const post = await this.prisma.socialPost.findUnique({
      where: { id },
      select: { authorId: true, status: true, _count: { select: { media: true } } },
    });
    if (!post || !this.canView(actor, post)) throw new NotFoundException("Không tìm thấy bài viết");
    if (post.authorId !== actor.id) throw new ForbiddenException("Chỉ tác giả được sửa bài viết");
    if (post.status !== "ACTIVE") {
      throw new BadRequestException("Bài viết đã bị ẩn, không thể chỉnh sửa");
    }
    const content = dto.content?.trim() || null;
    if (!content && post._count.media === 0) {
      throw new BadRequestException("Bài viết cần có nội dung hoặc ít nhất 1 ảnh");
    }
    await this.prisma.socialPost.update({
      where: { id },
      data: { content, editedAt: new Date() },
    });
    return this.getPost(actor, id);
  }

  async deletePost(actor: SocialActor, id: string) {
    const post = await this.prisma.socialPost.findUnique({
      where: { id },
      select: {
        authorId: true,
        status: true,
        content: true,
        author: { select: { role: true, member: { select: { id: true } } } },
      },
    });
    if (!post || !this.canView(actor, post)) throw new NotFoundException("Không tìm thấy bài viết");
    const isAuthor = post.authorId === actor.id;
    if (!isAuthor && !this.isModerator(actor)) {
      throw new ForbiddenException("Bạn không có quyền xoá bài viết này");
    }

    // Xoá trả lời trước (khoá ngoại tự tham chiếu không cascade), rồi bài (cascade phần còn lại)
    await this.prisma.$transaction([
      this.prisma.socialComment.deleteMany({ where: { postId: id, parentId: { not: null } } }),
      this.prisma.socialPost.delete({ where: { id } }),
    ]);

    if (!isAuthor) {
      await this.audit.log({
        userId: actor.id,
        action: "SOCIAL_POST_DELETE",
        entity: "SocialPost",
        entityId: id,
        metadata: { authorId: post.authorId, preview: preview(post.content, 120) },
      });
      await this.notifyUser(post.authorId, post.author, {
        title: "Bài viết của bạn đã bị gỡ",
        content: `Quản trị viên đã gỡ ${preview(post.content)} khỏi Bảng tin.`,
        postId: null,
      });
    }
    return { message: "Đã xoá bài viết" };
  }

  // ---------------------------------------------------------------------------
  // Cảm xúc
  // ---------------------------------------------------------------------------

  private async findActivePost(actor: SocialActor, id: string) {
    const post = await this.prisma.socialPost.findUnique({
      where: { id },
      select: {
        id: true,
        authorId: true,
        status: true,
        content: true,
        author: { select: { role: true, member: { select: { id: true } } } },
      },
    });
    if (!post || !this.canView(actor, post)) throw new NotFoundException("Không tìm thấy bài viết");
    if (post.status !== "ACTIVE") {
      throw new BadRequestException("Bài viết đã bị ẩn, không thể tương tác");
    }
    return post;
  }

  private async reactionState(actor: SocialActor, postId: string) {
    const [grouped, mine] = await Promise.all([
      this.prisma.socialPostReaction.groupBy({
        by: ["type"],
        where: { postId },
        _count: { _all: true },
      }),
      this.prisma.socialPostReaction.findUnique({
        where: { postId_userId: { postId, userId: actor.id } },
        select: { type: true },
      }),
    ]);
    const reactions = grouped
      .map((g) => ({ type: g.type, count: g._count._all }))
      .sort((a, b) => b.count - a.count);
    return {
      reactionCount: reactions.reduce((sum, r) => sum + r.count, 0),
      reactions,
      myReaction: mine?.type ?? null,
    };
  }

  async react(actor: SocialActor, postId: string, dto: ReactDto) {
    const post = await this.findActivePost(actor, postId);
    await this.prisma.$transaction(async (tx) => {
      await tx.socialPostReaction.upsert({
        where: { postId_userId: { postId, userId: actor.id } },
        create: { postId, userId: actor.id, type: dto.type },
        update: { type: dto.type },
      });
      const count = await tx.socialPostReaction.count({ where: { postId } });
      await tx.socialPost.update({ where: { id: postId }, data: { reactionCount: count } });
    });

    if (post.authorId !== actor.id) {
      const me = await this.prisma.user.findUnique({
        where: { id: actor.id },
        select: { fullName: true },
      });
      // Dedupe theo (bài, người thả) → đổi/thả lại cảm xúc không gửi thông báo lặp
      await this.notifyUser(post.authorId, post.author, {
        title: "Cảm xúc mới",
        content: `${me?.fullName ?? "Ai đó"} đã bày tỏ cảm xúc về ${preview(post.content)}.`,
        postId,
        referenceType: "SOCIAL_REACTION",
        referenceId: `${postId}:${actor.id}`,
      });
    }
    return this.reactionState(actor, postId);
  }

  async unreact(actor: SocialActor, postId: string) {
    await this.findActivePost(actor, postId);
    await this.prisma.$transaction(async (tx) => {
      await tx.socialPostReaction.deleteMany({ where: { postId, userId: actor.id } });
      const count = await tx.socialPostReaction.count({ where: { postId } });
      await tx.socialPost.update({ where: { id: postId }, data: { reactionCount: count } });
    });
    return this.reactionState(actor, postId);
  }

  async listReactions(actor: SocialActor, postId: string) {
    const post = await this.prisma.socialPost.findUnique({
      where: { id: postId },
      select: { status: true, authorId: true },
    });
    if (!post || !this.canView(actor, post)) throw new NotFoundException("Không tìm thấy bài viết");
    const rows = await this.prisma.socialPostReaction.findMany({
      where: { postId },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { type: true, user: { select: AUTHOR_SELECT } },
    });
    return rows.map((r) => ({ type: r.type, user: publicAuthor(r.user) }));
  }

  // ---------------------------------------------------------------------------
  // Bình luận
  // ---------------------------------------------------------------------------

  async listComments(actor: SocialActor, postId: string) {
    const post = await this.prisma.socialPost.findUnique({
      where: { id: postId },
      select: { status: true, authorId: true },
    });
    if (!post || !this.canView(actor, post)) throw new NotFoundException("Không tìm thấy bài viết");

    const rows = await this.prisma.socialComment.findMany({
      where: { postId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 500,
      select: {
        id: true,
        content: true,
        createdAt: true,
        parentId: true,
        authorId: true,
        author: { select: AUTHOR_SELECT },
      },
    });
    const mod = this.isModerator(actor);
    const toItem = (c: (typeof rows)[number]) => ({
      id: c.id,
      content: c.content,
      createdAt: c.createdAt,
      parentId: c.parentId,
      author: publicAuthor(c.author),
      canDelete: c.authorId === actor.id || post.authorId === actor.id || mod,
    });
    const top = rows.filter((c) => !c.parentId);
    return top.map((c) => ({
      ...toItem(c),
      replies: rows.filter((r) => r.parentId === c.id).map(toItem),
    }));
  }

  async addComment(actor: SocialActor, postId: string, dto: CreateCommentDto) {
    const post = await this.findActivePost(actor, postId);
    const content = dto.content.trim();
    if (!content) throw new BadRequestException("Bình luận không được để trống");

    // Chỉ 1 cấp trả lời: trả lời một câu trả lời → gắn vào bình luận gốc
    let parent: {
      id: string;
      authorId: string;
      author: { role: string; member: { id: string } | null };
    } | null = null;
    if (dto.parentId) {
      const found = await this.prisma.socialComment.findUnique({
        where: { id: dto.parentId },
        select: { id: true, postId: true, parentId: true },
      });
      if (!found || found.postId !== postId) {
        throw new NotFoundException("Bình luận được trả lời không tồn tại");
      }
      parent = await this.prisma.socialComment.findUnique({
        where: { id: found.parentId ?? found.id },
        select: {
          id: true,
          authorId: true,
          author: { select: { role: true, member: { select: { id: true } } } },
        },
      });
    }

    const comment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.socialComment.create({
        data: { postId, authorId: actor.id, parentId: parent?.id ?? null, content },
        select: { id: true },
      });
      const count = await tx.socialComment.count({ where: { postId } });
      await tx.socialPost.update({ where: { id: postId }, data: { commentCount: count } });
      return created;
    });

    const me = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: { fullName: true },
    });
    const name = me?.fullName ?? "Ai đó";
    if (post.authorId !== actor.id) {
      await this.notifyUser(post.authorId, post.author, {
        title: "Bình luận mới",
        content: `${name} đã bình luận về ${preview(post.content)}: ${preview(content, 80)}`,
        postId,
        referenceType: "SOCIAL_COMMENT",
        referenceId: comment.id,
      });
    }
    if (parent && parent.authorId !== actor.id && parent.authorId !== post.authorId) {
      await this.notifyUser(parent.authorId, parent.author, {
        title: "Có người trả lời bạn",
        content: `${name} đã trả lời bình luận của bạn: ${preview(content, 80)}`,
        postId,
        referenceType: "SOCIAL_COMMENT",
        referenceId: comment.id,
      });
    }
    return this.listComments(actor, postId);
  }

  async deleteComment(actor: SocialActor, commentId: string) {
    const comment = await this.prisma.socialComment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        postId: true,
        authorId: true,
        content: true,
        post: { select: { authorId: true, status: true } },
      },
    });
    if (!comment || !this.canView(actor, comment.post)) {
      throw new NotFoundException("Không tìm thấy bình luận");
    }
    const mod = this.isModerator(actor);
    const allowed =
      comment.authorId === actor.id || comment.post.authorId === actor.id || mod;
    if (!allowed) throw new ForbiddenException("Bạn không có quyền xoá bình luận này");

    await this.prisma.$transaction(async (tx) => {
      await tx.socialComment.deleteMany({ where: { parentId: commentId } });
      await tx.socialComment.delete({ where: { id: commentId } });
      const count = await tx.socialComment.count({ where: { postId: comment.postId } });
      await tx.socialPost.update({
        where: { id: comment.postId },
        data: { commentCount: count },
      });
    });

    if (mod && comment.authorId !== actor.id && comment.post.authorId !== actor.id) {
      await this.audit.log({
        userId: actor.id,
        action: "SOCIAL_COMMENT_DELETE",
        entity: "SocialComment",
        entityId: commentId,
        metadata: {
          postId: comment.postId,
          authorId: comment.authorId,
          preview: preview(comment.content, 120),
        },
      });
    }
    return this.listComments(actor, comment.postId);
  }

  // ---------------------------------------------------------------------------
  // Báo cáo & kiểm duyệt
  // ---------------------------------------------------------------------------

  async report(actor: SocialActor, postId: string, dto: ReportPostDto) {
    const post = await this.findActivePost(actor, postId);
    if (post.authorId === actor.id) {
      throw new BadRequestException("Bạn không thể báo cáo bài viết của chính mình");
    }
    const existing = await this.prisma.socialPostReport.findUnique({
      where: { postId_reporterId: { postId, reporterId: actor.id } },
      select: { id: true },
    });
    if (existing) throw new ConflictException("Bạn đã báo cáo bài viết này rồi");

    await this.prisma.socialPostReport.create({
      data: { postId, reporterId: actor.id, reason: dto.reason.trim() },
    });
    await this.notifications.notifyAdmins(
      {
        type: "SYSTEM",
        title: "Bài viết bị báo cáo",
        content: `Một bài viết trên Bảng tin vừa bị báo cáo: ${preview(dto.reason, 80)}`,
        link: `/admin/feed?post=${postId}`,
        referenceType: "SOCIAL_REPORT",
        referenceId: `${postId}:${actor.id}`,
      },
      actor.id,
    );
    return { message: "Đã gửi báo cáo. Quản trị viên sẽ xem xét." };
  }

  async listReports(actor: SocialActor, postId: string) {
    if (!this.isModerator(actor)) throw new ForbiddenException("Chỉ quản trị viên được xem báo cáo");
    const rows = await this.prisma.socialPostReport.findMany({
      where: { postId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        reason: true,
        status: true,
        createdAt: true,
        reporter: { select: AUTHOR_SELECT },
      },
    });
    return rows.map((r) => ({ ...r, reporter: publicAuthor(r.reporter) }));
  }

  async moderate(actor: SocialActor, postId: string, dto: ModeratePostDto) {
    if (!this.isModerator(actor)) throw new ForbiddenException("Chỉ quản trị viên được kiểm duyệt");
    const post = await this.prisma.socialPost.findUnique({
      where: { id: postId },
      select: {
        id: true,
        status: true,
        authorId: true,
        content: true,
        author: { select: { role: true, member: { select: { id: true } } } },
      },
    });
    if (!post) throw new NotFoundException("Không tìm thấy bài viết");
    const now = new Date();
    const reason = dto.reason?.trim() || null;

    if (dto.action === "HIDE") {
      if (!reason) throw new BadRequestException("Vui lòng nhập lý do ẩn bài viết");
      await this.prisma.$transaction([
        this.prisma.socialPost.update({
          where: { id: postId },
          data: { status: "HIDDEN", hiddenReason: reason, hiddenById: actor.id, hiddenAt: now },
        }),
        this.prisma.socialPostReport.updateMany({
          where: { postId, status: "OPEN" },
          data: { status: "RESOLVED", resolvedById: actor.id, resolvedAt: now },
        }),
      ]);
      await this.notifyUser(post.authorId, post.author, {
        title: "Bài viết của bạn đã bị ẩn",
        content: `${preview(post.content)} đã bị ẩn khỏi Bảng tin. Lý do: ${reason}`,
        postId,
      });
    } else if (dto.action === "RESTORE") {
      await this.prisma.socialPost.update({
        where: { id: postId },
        data: { status: "ACTIVE", hiddenReason: null, hiddenById: null, hiddenAt: null },
      });
      await this.notifyUser(post.authorId, post.author, {
        title: "Bài viết đã được hiển thị lại",
        content: `${preview(post.content)} đã được quản trị viên hiển thị lại trên Bảng tin.`,
        postId,
      });
    } else {
      await this.prisma.socialPostReport.updateMany({
        where: { postId, status: "OPEN" },
        data: { status: "DISMISSED", resolvedById: actor.id, resolvedAt: now },
      });
    }

    await this.audit.log({
      userId: actor.id,
      action: `SOCIAL_POST_${dto.action}`,
      entity: "SocialPost",
      entityId: postId,
      metadata: { authorId: post.authorId, reason, preview: preview(post.content, 120) },
    });
    return this.getPost(actor, postId);
  }

  // ---------------------------------------------------------------------------
  // Ảnh
  // ---------------------------------------------------------------------------

  async getMedia(id: string) {
    const media = await this.prisma.socialPostMedia.findUnique({
      where: { id },
      select: { dataUrl: true },
    });
    const match = media?.dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    if (!match) throw new NotFoundException("Không tìm thấy ảnh");
    return { mimeType: match[1], buffer: Buffer.from(match[2], "base64") };
  }

  // ---------------------------------------------------------------------------

  /** Gửi thông báo cho 1 người: hội viên nhận theo memberId (chuông hội viên đọc theo memberId) */
  private async notifyUser(
    userId: string,
    recipient: { role: string; member: { id: string } | null },
    input: {
      title: string;
      content: string;
      postId: string | null;
      referenceType?: string;
      referenceId?: string;
    },
  ) {
    try {
      const isMember = recipient.role === "MEMBER" && recipient.member;
      await this.notifications.create({
        ...(isMember ? { memberId: recipient.member!.id } : { userId }),
        type: "SYSTEM",
        title: input.title,
        content: input.content,
        link: input.postId ? feedLink(recipient.role, input.postId) : undefined,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
      });
    } catch {
      // Thông báo phụ không được làm hỏng thao tác chính
    }
  }
}
