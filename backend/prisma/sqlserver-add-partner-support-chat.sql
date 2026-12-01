-- ===========================================================================
-- Tính năng: Đối tác nhắn tin với đội ngũ Gym Master (dùng chung kênh CSKH của hội viên)
--   SupportConversation.memberId  → cho phép NULL (hội thoại của đối tác không có hội viên)
--   SupportConversation.partnerId → MỚI, mỗi đối tác 1 hội thoại
--   Ràng buộc: mỗi hội thoại thuộc ĐÚNG 1 bên (hội viên HOẶC đối tác)
--
-- CHẠY THỦ CÔNG (không dùng `prisma db push`). Idempotent, chạy lại an toàn.
-- KHÔNG xoá/sửa dữ liệu: hội thoại hội viên đang có giữ nguyên.
-- Unique cũ trên memberId đổi thành unique index có lọc (WHERE memberId IS NOT NULL)
-- vì SQL Server chỉ cho 1 giá trị NULL trong ràng buộc UNIQUE thường.
--
--   npx prisma db execute --file prisma/sqlserver-add-partner-support-chat.sql --schema prisma/schema.prisma
--   npx prisma generate
-- ===========================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'gym_db'
  THROW 51071, 'Refusing to run partner support chat migration outside gym_db.', 1;

BEGIN TRANSACTION;

-- 1) memberId: bỏ UNIQUE cũ → cho phép NULL → unique index có lọc
IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'SupportConversation_memberId_key')
  ALTER TABLE [dbo].[SupportConversation] DROP CONSTRAINT [SupportConversation_memberId_key];

IF EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID(N'dbo.SupportConversation') AND name = N'memberId' AND is_nullable = 0
)
  ALTER TABLE [dbo].[SupportConversation] ALTER COLUMN [memberId] UNIQUEIDENTIFIER NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_SupportConversation_memberId' AND object_id = OBJECT_ID(N'dbo.SupportConversation'))
  EXEC(N'CREATE UNIQUE INDEX [UX_SupportConversation_memberId] ON [dbo].[SupportConversation]([memberId]) WHERE [memberId] IS NOT NULL');

-- 2) partnerId mới
IF COL_LENGTH(N'dbo.SupportConversation', N'partnerId') IS NULL
  ALTER TABLE [dbo].[SupportConversation] ADD [partnerId] UNIQUEIDENTIFIER NULL;

IF OBJECT_ID(N'dbo.FK_SupportConversation_Partner', N'F') IS NULL
  EXEC(N'ALTER TABLE [dbo].[SupportConversation] ADD CONSTRAINT [FK_SupportConversation_Partner] FOREIGN KEY ([partnerId]) REFERENCES [dbo].[Partner]([id]) ON DELETE CASCADE');

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_SupportConversation_partnerId' AND object_id = OBJECT_ID(N'dbo.SupportConversation'))
  EXEC(N'CREATE UNIQUE INDEX [UX_SupportConversation_partnerId] ON [dbo].[SupportConversation]([partnerId]) WHERE [partnerId] IS NOT NULL');

-- 3) Mỗi hội thoại thuộc đúng 1 bên
IF OBJECT_ID(N'dbo.CK_SupportConversation_OneOwner', N'C') IS NULL
  EXEC(N'ALTER TABLE [dbo].[SupportConversation] ADD CONSTRAINT [CK_SupportConversation_OneOwner] CHECK (
    ([memberId] IS NOT NULL AND [partnerId] IS NULL) OR ([memberId] IS NULL AND [partnerId] IS NOT NULL)
  )');

COMMIT TRANSACTION;
