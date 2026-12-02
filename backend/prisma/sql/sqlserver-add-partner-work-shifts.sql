-- ===========================================================================
-- Tính năng: Ca làm nhân viên đối tác (khác bản StaffShift cũ đã gỡ — bản này
-- KHÔNG gắn bán nước/chốt tiền, chỉ lịch phân ca + vào ca/ra ca theo cơ sở).
--   ShiftTemplate — mẫu ca của doanh nghiệp (Ca sáng 06:00–14:00 ...)
--   WorkShift     — 1 ca đã phân cho 1 nhân viên tại 1 cơ sở + giờ vào/ra thực tế
--   User.jobTitle — chức vụ nhân viên (Lễ tân, Quản lý cơ sở ...)
--
-- CHẠY THỦ CÔNG (không dùng `prisma db push`). Idempotent, chạy lại an toàn.
-- Chỉ TẠO bảng mới + thêm 1 cột cho phép NULL; không sửa/xoá dữ liệu cũ.
--
--   npx prisma db execute --file prisma/sqlserver-add-partner-work-shifts.sql --schema prisma/schema.prisma
--   npx prisma generate
--
-- Partner.id, PartnerBranch.id, User.id trong DB thực tế là UNIQUEIDENTIFIER.
-- ===========================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'gym_db'
  THROW 51061, 'Refusing to run partner work shifts migration outside gym_db.', 1;

IF COL_LENGTH(N'dbo.User', N'jobTitle') IS NULL
  ALTER TABLE [dbo].[User] ADD [jobTitle] NVARCHAR(100) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'ShiftTemplate' AND schema_id = SCHEMA_ID(N'dbo'))
BEGIN
  CREATE TABLE [dbo].[ShiftTemplate] (
    [id]        NVARCHAR(100)    NOT NULL,
    [partnerId] UNIQUEIDENTIFIER NOT NULL,
    [name]      NVARCHAR(100)    NOT NULL,
    [startTime] NVARCHAR(5)      NOT NULL, -- HH:mm
    [endTime]   NVARCHAR(5)      NOT NULL, -- HH:mm (nhỏ hơn startTime = ca qua đêm)
    [isActive]  BIT              NOT NULL CONSTRAINT [DF_ShiftTemplate_isActive] DEFAULT 1,
    [createdAt] DATETIME2        NOT NULL CONSTRAINT [DF_ShiftTemplate_createdAt] DEFAULT GETDATE(),
    [updatedAt] DATETIME2        NOT NULL CONSTRAINT [DF_ShiftTemplate_updatedAt] DEFAULT GETDATE(),
    CONSTRAINT [PK_ShiftTemplate] PRIMARY KEY ([id]),
    CONSTRAINT [FK_ShiftTemplate_Partner] FOREIGN KEY ([partnerId]) REFERENCES [dbo].[Partner]([id]) ON DELETE CASCADE
  );
  CREATE INDEX [IX_ShiftTemplate_partnerId] ON [dbo].[ShiftTemplate]([partnerId]);
END;

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'WorkShift' AND schema_id = SCHEMA_ID(N'dbo'))
BEGIN
  CREATE TABLE [dbo].[WorkShift] (
    [id]          NVARCHAR(100)    NOT NULL,
    [partnerId]   UNIQUEIDENTIFIER NOT NULL,
    [branchId]    UNIQUEIDENTIFIER NULL,
    [staffId]     UNIQUEIDENTIFIER NOT NULL,
    [templateId]  NVARCHAR(100)    NULL,
    [title]       NVARCHAR(100)    NOT NULL,
    [startAt]     DATETIME2        NOT NULL,
    [endAt]       DATETIME2        NOT NULL,
    [status]      NVARCHAR(20)     NOT NULL CONSTRAINT [DF_WorkShift_status] DEFAULT N'SCHEDULED',
    [clockInAt]   DATETIME2        NULL,
    [clockOutAt]  DATETIME2        NULL,
    [note]        NVARCHAR(500)    NULL,
    [createdById] NVARCHAR(100)    NULL,
    [createdAt]   DATETIME2        NOT NULL CONSTRAINT [DF_WorkShift_createdAt] DEFAULT GETDATE(),
    [updatedAt]   DATETIME2        NOT NULL CONSTRAINT [DF_WorkShift_updatedAt] DEFAULT GETDATE(),
    CONSTRAINT [PK_WorkShift] PRIMARY KEY ([id]),
    CONSTRAINT [FK_WorkShift_Partner] FOREIGN KEY ([partnerId]) REFERENCES [dbo].[Partner]([id]),
    CONSTRAINT [FK_WorkShift_PartnerBranch] FOREIGN KEY ([branchId]) REFERENCES [dbo].[PartnerBranch]([id]),
    CONSTRAINT [FK_WorkShift_Staff] FOREIGN KEY ([staffId]) REFERENCES [dbo].[User]([id]),
    CONSTRAINT [FK_WorkShift_Template] FOREIGN KEY ([templateId]) REFERENCES [dbo].[ShiftTemplate]([id])
  );
  CREATE INDEX [IX_WorkShift_partner_startAt] ON [dbo].[WorkShift]([partnerId], [startAt]);
  CREATE INDEX [IX_WorkShift_staff_startAt] ON [dbo].[WorkShift]([staffId], [startAt]);
  CREATE INDEX [IX_WorkShift_branch_startAt] ON [dbo].[WorkShift]([branchId], [startAt]);
END;
