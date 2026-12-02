-- Hội viên tự nâng / hạ gói tập. Chạy lại nhiều lần an toàn.
-- Phiếu hạ gói (type = PACKAGE_DOWNGRADE) lưu gói đích, giá trị quy đổi của gói cũ
-- và tài khoản ngân hàng hội viên khai để admin chuyển hoàn phần chênh lệch.

IF COL_LENGTH(N'dbo.MembershipChangeRequest', N'targetPackageId') IS NULL
  ALTER TABLE dbo.MembershipChangeRequest ADD targetPackageId NVARCHAR(100) NULL;
IF COL_LENGTH(N'dbo.MembershipChangeRequest', N'targetPackagePrice') IS NULL
  ALTER TABLE dbo.MembershipChangeRequest ADD targetPackagePrice DECIMAL(12, 2) NULL;
IF COL_LENGTH(N'dbo.MembershipChangeRequest', N'creditAmount') IS NULL
  ALTER TABLE dbo.MembershipChangeRequest ADD creditAmount DECIMAL(12, 2) NULL;
IF COL_LENGTH(N'dbo.MembershipChangeRequest', N'newMembershipId') IS NULL
  ALTER TABLE dbo.MembershipChangeRequest ADD newMembershipId NVARCHAR(100) NULL;
IF COL_LENGTH(N'dbo.MembershipChangeRequest', N'bankName') IS NULL
  ALTER TABLE dbo.MembershipChangeRequest ADD bankName NVARCHAR(200) NULL;
IF COL_LENGTH(N'dbo.MembershipChangeRequest', N'bankAccountNumber') IS NULL
  ALTER TABLE dbo.MembershipChangeRequest ADD bankAccountNumber NVARCHAR(40) NULL;
IF COL_LENGTH(N'dbo.MembershipChangeRequest', N'bankAccountName') IS NULL
  ALTER TABLE dbo.MembershipChangeRequest ADD bankAccountName NVARCHAR(200) NULL;
