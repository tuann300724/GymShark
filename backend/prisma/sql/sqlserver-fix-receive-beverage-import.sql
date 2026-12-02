/* Sửa usp_ReceiveBeverageImport: bản cũ bị dính câu
   "ALTER TABLE MembershipPackage ADD CONSTRAINT DF_MembershipPackage_dailyVisitLimit ..."
   vào cuối thân thủ tục (thiếu GO khi tạo) → mỗi lần nhận hàng, kho đã nhập xong nhưng câu ALTER
   lỗi 1781 khiến API trả 500. Tạo lại thủ tục, logic giữ nguyên. Chạy lại nhiều lần an toàn. */
CREATE OR ALTER PROCEDURE [dbo].[usp_ReceiveBeverageImport]
    @ImportId uniqueidentifier,
    @ReceivedById uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @BranchId nvarchar(100);
        DECLARE @Status nvarchar(20);

        SELECT @BranchId = branchId, @Status = status
        FROM dbo.BeverageImport WITH (UPDLOCK, HOLDLOCK)
        WHERE id = @ImportId;

        IF @BranchId IS NULL
            THROW 51001, N'Khong tim thay phieu nhap.', 1;
        IF @Status <> N'DRAFT'
            THROW 51002, N'Phieu nhap khong o trang thai DRAFT hoac da duoc nhan.', 1;
        IF NOT EXISTS (SELECT 1 FROM dbo.BeverageImportItem WHERE importId = @ImportId)
            THROW 51003, N'Phieu nhap chua co san pham nao.', 1;

        INSERT INTO dbo.BeverageStockMovement
            (branchId, productId, importItemId, movementType, quantityChange, createdById, notes)
        SELECT
            @BranchId, ii.productId, ii.id, N'IMPORT', ii.quantity, @ReceivedById,
            N'Nhap kho tu phieu ' + i.code
        FROM dbo.BeverageImportItem AS ii
        INNER JOIN dbo.BeverageImport AS i ON i.id = ii.importId
        WHERE ii.importId = @ImportId;

        UPDATE dbo.BeverageImport
        SET status = N'RECEIVED',
            receivedById = @ReceivedById,
            receivedAt = SYSDATETIME(),
            subtotal = COALESCE((SELECT SUM(lineTotal) FROM dbo.BeverageImportItem WHERE importId = @ImportId), 0),
            updatedAt = SYSDATETIME()
        WHERE id = @ImportId;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
