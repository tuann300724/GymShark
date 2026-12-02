-- Quầy hàng bán thêm thực phẩm chức năng & thực phẩm dinh dưỡng (cùng quy trình nhập / bán / tồn kho).
-- BeverageProduct.productGroup: BEVERAGE (nước uống) | SUPPLEMENT (thực phẩm chức năng) | NUTRITION (thực phẩm dinh dưỡng).
-- Sản phẩm cũ mặc định BEVERAGE. Chạy lại nhiều lần an toàn.
IF COL_LENGTH(N'dbo.BeverageProduct', N'productGroup') IS NULL
  ALTER TABLE dbo.BeverageProduct ADD productGroup NVARCHAR(30) NOT NULL
    CONSTRAINT DF_BeverageProduct_productGroup DEFAULT N'BEVERAGE';
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_BeverageProduct_productGroup' AND object_id = OBJECT_ID(N'dbo.BeverageProduct'))
  EXEC(N'CREATE INDEX IX_BeverageProduct_productGroup ON dbo.BeverageProduct(productGroup)');
