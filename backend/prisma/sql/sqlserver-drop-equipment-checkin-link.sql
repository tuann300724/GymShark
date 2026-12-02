-- Gỡ hẳn tính năng thiết bị (2026-12-02): bỏ liên kết CheckIn.equipmentId rồi xoá 2 bảng
-- Equipment / EquipmentMaintenance (sqlserver-remove-equipment-feature.sql chỉ xoá khi bảng rỗng).
-- Chạy lại nhiều lần an toàn.
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_CheckIn_Equipment')
  ALTER TABLE dbo.CheckIn DROP CONSTRAINT FK_CheckIn_Equipment;

DECLARE @sql NVARCHAR(MAX) = N'';
SELECT @sql = @sql + N'DROP INDEX ' + QUOTENAME(i.name) + N' ON dbo.CheckIn;'
FROM sys.indexes i
JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
WHERE i.object_id = OBJECT_ID(N'dbo.CheckIn') AND c.name = N'equipmentId' AND i.is_primary_key = 0;
IF @sql <> N'' EXEC sys.sp_executesql @sql;

IF COL_LENGTH(N'dbo.CheckIn', N'equipmentId') IS NOT NULL
  ALTER TABLE dbo.CheckIn DROP COLUMN equipmentId;
