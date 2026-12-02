-- ===========================================================================
-- Tính năng: Gắn dữ liệu đối tác vào CƠ SỞ (PartnerBranch)
--   User.branchId        — nhân viên đối tác làm ở cơ sở nào (NULL = toàn doanh nghiệp)
--   Trainer.branchId     — cơ sở chính của PT
--   Member.homeBranchId  — cơ sở hội viên đăng ký (vẫn tập được mọi cơ sở cùng doanh nghiệp)
--   Room.branchId        — phòng tập thuộc cơ sở (lịch tập/lớp lấy cơ sở theo phòng)
--   CheckIn.branchId     — lượt tập ghi nhận tại cơ sở nào
--   Payment.branchId     — thu tiền tại quầy cơ sở nào
--
-- CHẠY THỦ CÔNG (không dùng `prisma db push`). Idempotent, chạy lại an toàn.
-- Chỉ THÊM cột cho phép NULL + khóa ngoại + index; không sửa/xoá dữ liệu cũ, ngoại trừ
-- bước cuối: đối tác chỉ có ĐÚNG 1 cơ sở thì gán dữ liệu cũ chưa gán vào cơ sở đó.
-- Nên sao lưu DB trước khi chạy (AGENTS.md).
--
--   npx prisma db execute --file prisma/sqlserver-add-partner-branch-links.sql --schema prisma/schema.prisma
--   npx prisma generate
--
-- PartnerBranch.id trong DB thực tế là UNIQUEIDENTIFIER → các cột tham chiếu cũng vậy.
-- Lệnh dùng cột vừa thêm chạy qua EXEC để được biên dịch SAU khi cột tồn tại
-- (prisma db execute không hỗ trợ dấu phân lô GO).
-- ===========================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'gym_db'
  THROW 51051, 'Refusing to run partner branch links migration outside gym_db.', 1;

-- 1) Thêm cột
IF COL_LENGTH(N'dbo.User', N'branchId') IS NULL
  ALTER TABLE [dbo].[User] ADD [branchId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH(N'dbo.Trainer', N'branchId') IS NULL
  ALTER TABLE [dbo].[Trainer] ADD [branchId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH(N'dbo.Member', N'homeBranchId') IS NULL
  ALTER TABLE [dbo].[Member] ADD [homeBranchId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH(N'dbo.Room', N'branchId') IS NULL
  ALTER TABLE [dbo].[Room] ADD [branchId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH(N'dbo.CheckIn', N'branchId') IS NULL
  ALTER TABLE [dbo].[CheckIn] ADD [branchId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH(N'dbo.Payment', N'branchId') IS NULL
  ALTER TABLE [dbo].[Payment] ADD [branchId] UNIQUEIDENTIFIER NULL;

-- 2) Khóa ngoại tới PartnerBranch
IF OBJECT_ID(N'dbo.FK_User_PartnerBranch', N'F') IS NULL
  EXEC(N'ALTER TABLE [dbo].[User] ADD CONSTRAINT [FK_User_PartnerBranch] FOREIGN KEY ([branchId]) REFERENCES [dbo].[PartnerBranch]([id])');
IF OBJECT_ID(N'dbo.FK_Trainer_PartnerBranch', N'F') IS NULL
  EXEC(N'ALTER TABLE [dbo].[Trainer] ADD CONSTRAINT [FK_Trainer_PartnerBranch] FOREIGN KEY ([branchId]) REFERENCES [dbo].[PartnerBranch]([id])');
IF OBJECT_ID(N'dbo.FK_Member_HomeBranch', N'F') IS NULL
  EXEC(N'ALTER TABLE [dbo].[Member] ADD CONSTRAINT [FK_Member_HomeBranch] FOREIGN KEY ([homeBranchId]) REFERENCES [dbo].[PartnerBranch]([id])');
IF OBJECT_ID(N'dbo.FK_Room_PartnerBranch', N'F') IS NULL
  EXEC(N'ALTER TABLE [dbo].[Room] ADD CONSTRAINT [FK_Room_PartnerBranch] FOREIGN KEY ([branchId]) REFERENCES [dbo].[PartnerBranch]([id])');
IF OBJECT_ID(N'dbo.FK_CheckIn_PartnerBranch', N'F') IS NULL
  EXEC(N'ALTER TABLE [dbo].[CheckIn] ADD CONSTRAINT [FK_CheckIn_PartnerBranch] FOREIGN KEY ([branchId]) REFERENCES [dbo].[PartnerBranch]([id])');
IF OBJECT_ID(N'dbo.FK_Payment_PartnerBranch', N'F') IS NULL
  EXEC(N'ALTER TABLE [dbo].[Payment] ADD CONSTRAINT [FK_Payment_PartnerBranch] FOREIGN KEY ([branchId]) REFERENCES [dbo].[PartnerBranch]([id])');

-- 3) Index
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_User_branchId' AND object_id = OBJECT_ID(N'dbo.User'))
  EXEC(N'CREATE INDEX [IX_User_branchId] ON [dbo].[User]([branchId])');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Trainer_branchId' AND object_id = OBJECT_ID(N'dbo.Trainer'))
  EXEC(N'CREATE INDEX [IX_Trainer_branchId] ON [dbo].[Trainer]([branchId])');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Member_homeBranchId' AND object_id = OBJECT_ID(N'dbo.Member'))
  EXEC(N'CREATE INDEX [IX_Member_homeBranchId] ON [dbo].[Member]([homeBranchId])');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Room_branchId' AND object_id = OBJECT_ID(N'dbo.Room'))
  EXEC(N'CREATE INDEX [IX_Room_branchId] ON [dbo].[Room]([branchId])');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_CheckIn_branchId' AND object_id = OBJECT_ID(N'dbo.CheckIn'))
  EXEC(N'CREATE INDEX [IX_CheckIn_branchId] ON [dbo].[CheckIn]([branchId], [checkInTime])');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Payment_branchId' AND object_id = OBJECT_ID(N'dbo.Payment'))
  EXEC(N'CREATE INDEX [IX_Payment_branchId] ON [dbo].[Payment]([branchId])');

-- 4) Đối tác chỉ có đúng 1 cơ sở → dữ liệu cũ chưa gán thuộc về cơ sở đó.
--    Đối tác nhiều cơ sở → để NULL ("Chưa gán cơ sở"), chủ đối tác tự gán lại.
EXEC(N'
WITH single AS (
  SELECT partnerId, MIN(CONVERT(NVARCHAR(100), id)) AS branchId
  FROM [dbo].[PartnerBranch] GROUP BY partnerId HAVING COUNT(*) = 1
)
UPDATE u SET u.branchId = s.branchId
FROM [dbo].[User] u JOIN single s ON u.ownerPartnerId = CONVERT(NVARCHAR(100), s.partnerId)
WHERE u.branchId IS NULL AND u.role = N''PARTNER''');

EXEC(N'
WITH single AS (
  SELECT partnerId, MIN(CONVERT(NVARCHAR(100), id)) AS branchId
  FROM [dbo].[PartnerBranch] GROUP BY partnerId HAVING COUNT(*) = 1
)
UPDATE t SET t.branchId = s.branchId
FROM [dbo].[Trainer] t JOIN single s ON t.ownerPartnerId = CONVERT(NVARCHAR(100), s.partnerId)
WHERE t.branchId IS NULL');

EXEC(N'
WITH single AS (
  SELECT partnerId, MIN(CONVERT(NVARCHAR(100), id)) AS branchId
  FROM [dbo].[PartnerBranch] GROUP BY partnerId HAVING COUNT(*) = 1
)
UPDATE m SET m.homeBranchId = s.branchId
FROM [dbo].[Member] m JOIN single s ON m.ownerPartnerId = CONVERT(NVARCHAR(100), s.partnerId)
WHERE m.homeBranchId IS NULL');

EXEC(N'
WITH single AS (
  SELECT partnerId, MIN(CONVERT(NVARCHAR(100), id)) AS branchId
  FROM [dbo].[PartnerBranch] GROUP BY partnerId HAVING COUNT(*) = 1
)
UPDATE r SET r.branchId = s.branchId
FROM [dbo].[Room] r JOIN single s ON r.ownerPartnerId = CONVERT(NVARCHAR(100), s.partnerId)
WHERE r.branchId IS NULL');

EXEC(N'
WITH single AS (
  SELECT partnerId, MIN(CONVERT(NVARCHAR(100), id)) AS branchId
  FROM [dbo].[PartnerBranch] GROUP BY partnerId HAVING COUNT(*) = 1
)
UPDATE c SET c.branchId = s.branchId
FROM [dbo].[CheckIn] c JOIN single s ON c.partnerId = s.partnerId
WHERE c.branchId IS NULL');
