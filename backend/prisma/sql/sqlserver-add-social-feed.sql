-- ===========================================================================
-- Tính năng: Bảng tin (mạng xã hội nội bộ) — bài viết, ảnh, cảm xúc,
-- bình luận, báo cáo vi phạm.
--
-- CHẠY THỦ CÔNG (không dùng `prisma db push` — DB đang có drift kiểu
-- uniqueidentifier ở các bảng cũ). Script idempotent, chạy lại an toàn.
-- Chỉ TẠO bảng mới, không sửa/xoá bảng cũ.
--
--   npx prisma db execute --file prisma/sqlserver-add-social-feed.sql --schema prisma/schema.prisma
--   npx prisma generate
--
-- LƯU Ý: User.id trong DB thực tế là UNIQUEIDENTIFIER dù schema khai báo
-- NVarChar(100) — các cột tham chiếu User (authorId/userId/reporterId) vì thế
-- cũng dùng UNIQUEIDENTIFIER.
-- ===========================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'gym_db'
  THROW 51041, 'Refusing to run social feed migration outside gym_db.', 1;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'SocialPost' AND schema_id = SCHEMA_ID(N'dbo'))
BEGIN
  CREATE TABLE [dbo].[SocialPost] (
    [id]            NVARCHAR(100)    NOT NULL,
    [authorId]      UNIQUEIDENTIFIER NOT NULL,
    [content]       NVARCHAR(MAX)    NULL,
    [status]        NVARCHAR(40)     NOT NULL CONSTRAINT [DF_SocialPost_status] DEFAULT N'ACTIVE',
    [hiddenReason]  NVARCHAR(1000)   NULL,
    [hiddenById]    NVARCHAR(100)    NULL,
    [hiddenAt]      DATETIME2        NULL,
    [reactionCount] INT              NOT NULL CONSTRAINT [DF_SocialPost_reactionCount] DEFAULT 0,
    [commentCount]  INT              NOT NULL CONSTRAINT [DF_SocialPost_commentCount] DEFAULT 0,
    [editedAt]      DATETIME2        NULL,
    [createdAt]     DATETIME2        NOT NULL CONSTRAINT [DF_SocialPost_createdAt] DEFAULT GETDATE(),
    [updatedAt]     DATETIME2        NOT NULL CONSTRAINT [DF_SocialPost_updatedAt] DEFAULT GETDATE(),
    CONSTRAINT [PK_SocialPost] PRIMARY KEY ([id]),
    CONSTRAINT [FK_SocialPost_Author] FOREIGN KEY ([authorId]) REFERENCES [dbo].[User]([id])
  );
  CREATE INDEX [IX_SocialPost_status_createdAt] ON [dbo].[SocialPost]([status], [createdAt]);
  CREATE INDEX [IX_SocialPost_authorId] ON [dbo].[SocialPost]([authorId]);
END;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'SocialPostMedia' AND schema_id = SCHEMA_ID(N'dbo'))
BEGIN
  CREATE TABLE [dbo].[SocialPostMedia] (
    [id]        NVARCHAR(100) NOT NULL,
    [postId]    NVARCHAR(100) NOT NULL,
    [dataUrl]   NVARCHAR(MAX) NOT NULL,
    [width]     INT           NULL,
    [height]    INT           NULL,
    [sortOrder] INT           NOT NULL CONSTRAINT [DF_SocialPostMedia_sortOrder] DEFAULT 0,
    [createdAt] DATETIME2     NOT NULL CONSTRAINT [DF_SocialPostMedia_createdAt] DEFAULT GETDATE(),
    CONSTRAINT [PK_SocialPostMedia] PRIMARY KEY ([id]),
    CONSTRAINT [FK_SocialPostMedia_Post] FOREIGN KEY ([postId]) REFERENCES [dbo].[SocialPost]([id]) ON DELETE CASCADE
  );
  CREATE INDEX [IX_SocialPostMedia_postId] ON [dbo].[SocialPostMedia]([postId]);
END;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'SocialPostReaction' AND schema_id = SCHEMA_ID(N'dbo'))
BEGIN
  CREATE TABLE [dbo].[SocialPostReaction] (
    [id]        NVARCHAR(100)    NOT NULL,
    [postId]    NVARCHAR(100)    NOT NULL,
    [userId]    UNIQUEIDENTIFIER NOT NULL,
    [type]      NVARCHAR(20)     NOT NULL,
    [createdAt] DATETIME2        NOT NULL CONSTRAINT [DF_SocialPostReaction_createdAt] DEFAULT GETDATE(),
    [updatedAt] DATETIME2        NOT NULL CONSTRAINT [DF_SocialPostReaction_updatedAt] DEFAULT GETDATE(),
    CONSTRAINT [PK_SocialPostReaction] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_SocialPostReaction_postId_userId] UNIQUE ([postId], [userId]),
    CONSTRAINT [FK_SocialPostReaction_Post] FOREIGN KEY ([postId]) REFERENCES [dbo].[SocialPost]([id]) ON DELETE CASCADE,
    CONSTRAINT [FK_SocialPostReaction_User] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id])
  );
  CREATE INDEX [IX_SocialPostReaction_userId] ON [dbo].[SocialPostReaction]([userId]);
END;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'SocialComment' AND schema_id = SCHEMA_ID(N'dbo'))
BEGIN
  CREATE TABLE [dbo].[SocialComment] (
    [id]        NVARCHAR(100)    NOT NULL,
    [postId]    NVARCHAR(100)    NOT NULL,
    [authorId]  UNIQUEIDENTIFIER NOT NULL,
    [parentId]  NVARCHAR(100)    NULL,
    [content]   NVARCHAR(2000)   NOT NULL,
    [createdAt] DATETIME2        NOT NULL CONSTRAINT [DF_SocialComment_createdAt] DEFAULT GETDATE(),
    [updatedAt] DATETIME2        NOT NULL CONSTRAINT [DF_SocialComment_updatedAt] DEFAULT GETDATE(),
    CONSTRAINT [PK_SocialComment] PRIMARY KEY ([id]),
    CONSTRAINT [FK_SocialComment_Post] FOREIGN KEY ([postId]) REFERENCES [dbo].[SocialPost]([id]) ON DELETE CASCADE,
    CONSTRAINT [FK_SocialComment_Author] FOREIGN KEY ([authorId]) REFERENCES [dbo].[User]([id]),
    CONSTRAINT [FK_SocialComment_Parent] FOREIGN KEY ([parentId]) REFERENCES [dbo].[SocialComment]([id])
  );
  CREATE INDEX [IX_SocialComment_postId_createdAt] ON [dbo].[SocialComment]([postId], [createdAt]);
  CREATE INDEX [IX_SocialComment_parentId] ON [dbo].[SocialComment]([parentId]);
END;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'SocialPostReport' AND schema_id = SCHEMA_ID(N'dbo'))
BEGIN
  CREATE TABLE [dbo].[SocialPostReport] (
    [id]           NVARCHAR(100)    NOT NULL,
    [postId]       NVARCHAR(100)    NOT NULL,
    [reporterId]   UNIQUEIDENTIFIER NOT NULL,
    [reason]       NVARCHAR(1000)   NOT NULL,
    [status]       NVARCHAR(40)     NOT NULL CONSTRAINT [DF_SocialPostReport_status] DEFAULT N'OPEN',
    [resolvedById] NVARCHAR(100)    NULL,
    [resolvedAt]   DATETIME2        NULL,
    [createdAt]    DATETIME2        NOT NULL CONSTRAINT [DF_SocialPostReport_createdAt] DEFAULT GETDATE(),
    CONSTRAINT [PK_SocialPostReport] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_SocialPostReport_postId_reporterId] UNIQUE ([postId], [reporterId]),
    CONSTRAINT [FK_SocialPostReport_Post] FOREIGN KEY ([postId]) REFERENCES [dbo].[SocialPost]([id]) ON DELETE CASCADE,
    CONSTRAINT [FK_SocialPostReport_Reporter] FOREIGN KEY ([reporterId]) REFERENCES [dbo].[User]([id])
  );
  CREATE INDEX [IX_SocialPostReport_status] ON [dbo].[SocialPostReport]([status]);
END;
