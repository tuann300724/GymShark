-- Cổng thanh toán payOS (tự xác nhận chuyển khoản). Chạy lại nhiều lần an toàn.
-- * PayosChannel: kênh payOS của Gym Master (ownerPartnerId NULL) hoặc của từng đối tác.
--   API Key / Checksum Key được mã hoá AES-256-GCM ở tầng ứng dụng trước khi lưu.
-- * PayosPaymentLink: mỗi link/QR payOS tạo cho một hoá đơn (PAYMENT) hoặc một đơn nước (BEVERAGE).

IF OBJECT_ID(N'dbo.PayosChannel', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.PayosChannel (
    id                 NVARCHAR(100)  NOT NULL CONSTRAINT PK_PayosChannel PRIMARY KEY,
    ownerPartnerId     NVARCHAR(100)  NULL,
    clientId           NVARCHAR(200)  NOT NULL,
    apiKeyEnc          NVARCHAR(MAX)  NOT NULL,
    checksumKeyEnc     NVARCHAR(MAX)  NOT NULL,
    status             NVARCHAR(40)   NOT NULL CONSTRAINT DF_PayosChannel_status DEFAULT N'ACTIVE',
    verifiedAt         DATETIME2      NULL,
    webhookUrl         NVARCHAR(1000) NULL,
    webhookConfirmedAt DATETIME2      NULL,
    lastError          NVARCHAR(MAX)  NULL,
    createdAt          DATETIME2      NOT NULL CONSTRAINT DF_PayosChannel_createdAt DEFAULT SYSUTCDATETIME(),
    updatedAt          DATETIME2      NOT NULL
  );
  CREATE UNIQUE INDEX UX_PayosChannel_ownerPartnerId ON dbo.PayosChannel(ownerPartnerId)
    WHERE ownerPartnerId IS NOT NULL;
END;

IF OBJECT_ID(N'dbo.PayosPaymentLink', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.PayosPaymentLink (
    id             NVARCHAR(100)  NOT NULL CONSTRAINT PK_PayosPaymentLink PRIMARY KEY,
    channelId      NVARCHAR(100)  NOT NULL
      CONSTRAINT FK_PayosPaymentLink_Channel REFERENCES dbo.PayosChannel(id),
    ownerPartnerId NVARCHAR(100)  NULL,
    orderCode      BIGINT         NOT NULL,
    targetType     NVARCHAR(40)   NOT NULL,
    targetId       NVARCHAR(200)  NOT NULL,
    amount         DECIMAL(12, 2) NOT NULL,
    description    NVARCHAR(100)  NOT NULL,
    paymentLinkId  NVARCHAR(200)  NULL,
    checkoutUrl    NVARCHAR(1000) NULL,
    qrCode         NVARCHAR(MAX)  NULL,
    bin            NVARCHAR(20)   NULL,
    accountNumber  NVARCHAR(50)   NULL,
    accountName    NVARCHAR(200)  NULL,
    status         NVARCHAR(40)   NOT NULL CONSTRAINT DF_PayosPaymentLink_status DEFAULT N'PENDING',
    paidAt         DATETIME2      NULL,
    reference      NVARCHAR(200)  NULL,
    expiresAt      DATETIME2      NULL,
    consumedAt     DATETIME2      NULL,
    createdAt      DATETIME2      NOT NULL CONSTRAINT DF_PayosPaymentLink_createdAt DEFAULT SYSUTCDATETIME(),
    updatedAt      DATETIME2      NOT NULL
  );
  CREATE UNIQUE INDEX UX_PayosPaymentLink_channel_order ON dbo.PayosPaymentLink(channelId, orderCode);
  CREATE INDEX IX_PayosPaymentLink_target ON dbo.PayosPaymentLink(targetType, targetId);
END;
