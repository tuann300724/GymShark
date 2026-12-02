-- Kênh chat Chăm sóc khách hàng (hội viên ↔ đội ngũ Gym Master). Chạy lại nhiều lần an toàn.
IF OBJECT_ID(N'dbo.SupportConversation', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.SupportConversation (
    id NVARCHAR(100) NOT NULL CONSTRAINT SupportConversation_pkey PRIMARY KEY,
    memberId UNIQUEIDENTIFIER NOT NULL, -- cùng kiểu với Member.id
    status NVARCHAR(40) NOT NULL CONSTRAINT SupportConversation_status_df DEFAULT N'OPEN',
    lastMessageAt DATETIME2 NULL,
    lastMessagePreview NVARCHAR(MAX) NULL,
    lastSenderRole NVARCHAR(40) NULL,
    memberUnread INT NOT NULL CONSTRAINT SupportConversation_memberUnread_df DEFAULT 0,
    staffUnread INT NOT NULL CONSTRAINT SupportConversation_staffUnread_df DEFAULT 0,
    createdAt DATETIME2 NOT NULL CONSTRAINT SupportConversation_createdAt_df DEFAULT CURRENT_TIMESTAMP,
    updatedAt DATETIME2 NOT NULL,
    CONSTRAINT SupportConversation_memberId_key UNIQUE (memberId),
    CONSTRAINT SupportConversation_memberId_fkey FOREIGN KEY (memberId) REFERENCES dbo.Member(id) ON DELETE CASCADE ON UPDATE NO ACTION
  );
  CREATE INDEX SupportConversation_status_idx ON dbo.SupportConversation(status);
  CREATE INDEX SupportConversation_lastMessageAt_idx ON dbo.SupportConversation(lastMessageAt);
END;

IF OBJECT_ID(N'dbo.SupportMessage', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.SupportMessage (
    id NVARCHAR(100) NOT NULL CONSTRAINT SupportMessage_pkey PRIMARY KEY,
    conversationId NVARCHAR(100) NOT NULL,
    senderId UNIQUEIDENTIFIER NOT NULL, -- cùng kiểu với User.id
    senderSide NVARCHAR(20) NOT NULL,
    content NVARCHAR(MAX) NULL,
    imageData NVARCHAR(MAX) NULL,
    createdAt DATETIME2 NOT NULL CONSTRAINT SupportMessage_createdAt_df DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT SupportMessage_conversationId_fkey FOREIGN KEY (conversationId) REFERENCES dbo.SupportConversation(id) ON DELETE CASCADE ON UPDATE NO ACTION,
    CONSTRAINT SupportMessage_senderId_fkey FOREIGN KEY (senderId) REFERENCES dbo.[User](id) ON DELETE NO ACTION ON UPDATE NO ACTION
  );
  CREATE INDEX SupportMessage_conversationId_createdAt_idx ON dbo.SupportMessage(conversationId, createdAt);
  CREATE INDEX SupportMessage_senderId_idx ON dbo.SupportMessage(senderId);
END;
