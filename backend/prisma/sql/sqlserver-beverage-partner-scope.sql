-- Tách module nước uống theo đối tác + cơ sở. Chạy lại nhiều lần an toàn.
-- * dbo.Branch (địa điểm kho): mỗi cơ sở đối tác có 1 địa điểm riêng, id = id cơ sở (chữ thường).
--   ownerPartnerId NULL = địa điểm của hệ thống Gym Master.
-- * dbo.BeverageProduct: ownerPartnerId NULL = sản phẩm Gym Master; mã sản phẩm unique theo từng chủ sở hữu.

IF COL_LENGTH(N'dbo.Branch', N'ownerPartnerId') IS NULL
  ALTER TABLE dbo.Branch ADD ownerPartnerId NVARCHAR(100) NULL;
IF COL_LENGTH(N'dbo.Branch', N'partnerBranchId') IS NULL
  ALTER TABLE dbo.Branch ADD partnerBranchId NVARCHAR(100) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Branch_ownerPartnerId' AND object_id = OBJECT_ID(N'dbo.Branch'))
  EXEC(N'CREATE INDEX IX_Branch_ownerPartnerId ON dbo.Branch(ownerPartnerId)');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Branch_partnerBranchId' AND object_id = OBJECT_ID(N'dbo.Branch'))
  EXEC(N'CREATE UNIQUE INDEX UX_Branch_partnerBranchId ON dbo.Branch(partnerBranchId) WHERE partnerBranchId IS NOT NULL');

IF COL_LENGTH(N'dbo.BeverageProduct', N'ownerPartnerId') IS NULL
  ALTER TABLE dbo.BeverageProduct ADD ownerPartnerId NVARCHAR(100) NULL;

IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'UQ_BeverageProduct_code' AND parent_object_id = OBJECT_ID(N'dbo.BeverageProduct'))
  ALTER TABLE dbo.BeverageProduct DROP CONSTRAINT UQ_BeverageProduct_code;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_BeverageProduct_owner_code' AND object_id = OBJECT_ID(N'dbo.BeverageProduct'))
  EXEC(N'CREATE UNIQUE INDEX UX_BeverageProduct_owner_code ON dbo.BeverageProduct(ownerPartnerId, code)');
