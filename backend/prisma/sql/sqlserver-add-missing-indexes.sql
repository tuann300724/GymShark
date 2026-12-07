-- Bổ sung chỉ mục và ràng buộc chống trùng có trong schema.prisma nhưng database thật chưa có.
-- Chạy lại nhiều lần được: cột đã có chỉ mục tương đương thì bỏ qua.
-- Cột tùy chọn (phone, transactionRef...) nằm ở sqlserver-optional-unique-indexes.sql.
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
BEGIN TRANSACTION;

IF OBJECTPROPERTY(OBJECT_ID(N'dbo.Conversation'), 'TableHasPrimaryKey') = 0
  ALTER TABLE dbo.Conversation ADD CONSTRAINT PK_Conversation PRIMARY KEY (id);

-- Mã phòng: không trùng trong từng đơn vị, cho phép nhiều phòng chưa có mã
IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Room') AND name = N'Room_ownerPartnerId_code_key' AND has_filter = 0)
BEGIN
  IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'Room_ownerPartnerId_code_key')
    ALTER TABLE dbo.Room DROP CONSTRAINT Room_ownerPartnerId_code_key;
  ELSE
    DROP INDEX Room_ownerPartnerId_code_key ON dbo.Room;
END;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Room') AND name = N'Room_ownerPartnerId_code_key')
  EXEC(N'CREATE UNIQUE INDEX Room_ownerPartnerId_code_key ON dbo.Room (ownerPartnerId, code) WHERE code IS NOT NULL AND code <> N''''');

DECLARE @Targets TABLE (TableName sysname, Cols nvarchar(400), IndexName sysname, IsUnique bit);
INSERT INTO @Targets VALUES
  (N'Partner', N'[userId]', N'Partner_userId_key', 1),
  (N'User', N'[email]', N'User_email_key', 1),
  (N'Trainer', N'[userId]', N'Trainer_userId_key', 1),
  (N'Member', N'[code]', N'Member_code_key', 1),
  (N'MembershipPackage', N'[code]', N'MembershipPackage_code_key', 1),
  (N'Payment', N'[code]', N'Payment_code_key', 1),
  (N'Invoice', N'[invoiceNumber]', N'Invoice_invoiceNumber_key', 1),
  (N'ClassBooking', N'[scheduleId], [memberId]', N'ClassBooking_scheduleId_memberId_key', 1),
  (N'Program', N'[slug]', N'Program_slug_key', 1),
  (N'ProgramExercise', N'[programId], [orderIndex]', N'ProgramExercise_programId_orderIndex_key', 1),
  (N'Conversation', N'[trainerId], [memberId]', N'Conversation_trainerId_memberId_key', 1),
  (N'TrainerReview', N'[trainerId], [memberId]', N'TrainerReview_trainerId_memberId_key', 1),
  (N'SocialPostReaction', N'[postId], [userId]', N'SocialPostReaction_postId_userId_key', 1),
  (N'SocialPostReport', N'[postId], [reporterId]', N'SocialPostReport_postId_reporterId_key', 1),
  (N'SupportConversation', N'[memberId]', N'SupportConversation_memberId_key', 1),
  (N'SupportConversation', N'[partnerId]', N'SupportConversation_partnerId_key', 1),
  (N'Partner', N'[status]', N'Partner_status_idx', 0),
  (N'PartnerPayout', N'[partnerId], [createdAt]', N'PartnerPayout_partnerId_createdAt_idx', 0),
  (N'PartnerLead', N'[status]', N'PartnerLead_status_idx', 0),
  (N'PartnerLead', N'[createdAt]', N'PartnerLead_createdAt_idx', 0),
  (N'PartnerLeadPhoto', N'[leadId]', N'PartnerLeadPhoto_leadId_idx', 0),
  (N'PartnerBranch', N'[partnerId], [status]', N'PartnerBranch_partnerId_status_idx', 0),
  (N'Room', N'[status]', N'Room_status_idx', 0),
  (N'Room', N'[type]', N'Room_type_idx', 0),
  (N'Room', N'[ownerPartnerId]', N'Room_ownerPartnerId_idx', 0),
  (N'User', N'[role]', N'User_role_idx', 0),
  (N'User', N'[ownerPartnerId]', N'User_ownerPartnerId_idx', 0),
  (N'Trainer', N'[status]', N'Trainer_status_idx', 0),
  (N'Trainer', N'[specialization]', N'Trainer_specialization_idx', 0),
  (N'Trainer', N'[ownerPartnerId]', N'Trainer_ownerPartnerId_idx', 0),
  (N'Trainer', N'[profileReviewStatus]', N'Trainer_profileReviewStatus_idx', 0),
  (N'TrainerApplication', N'[status]', N'TrainerApplication_status_idx', 0),
  (N'TrainerApplication', N'[email]', N'TrainerApplication_email_idx', 0),
  (N'TrainerApplication', N'[createdAt]', N'TrainerApplication_createdAt_idx', 0),
  (N'TrainerApplicationDocument', N'[applicationId]', N'TrainerApplicationDocument_applicationId_idx', 0),
  (N'Member', N'[phone]', N'Member_phone_idx', 0),
  (N'Member', N'[status]', N'Member_status_idx', 0),
  (N'Member', N'[ownerPartnerId]', N'Member_ownerPartnerId_idx', 0),
  (N'EmailVerification', N'[email]', N'EmailVerification_email_idx', 0),
  (N'EmailVerification', N'[expiresAt]', N'EmailVerification_expiresAt_idx', 0),
  (N'EmailVerification', N'[lastSentAt]', N'EmailVerification_lastSentAt_idx', 0),
  (N'MembershipPackage', N'[status]', N'MembershipPackage_status_idx', 0),
  (N'MembershipPackage', N'[ownerPartnerId]', N'MembershipPackage_ownerPartnerId_idx', 0),
  (N'Membership', N'[memberId]', N'Membership_memberId_idx', 0),
  (N'Membership', N'[packageId]', N'Membership_packageId_idx', 0),
  (N'Membership', N'[status]', N'Membership_status_idx', 0),
  (N'Membership', N'[endDate]', N'Membership_endDate_idx', 0),
  (N'Payment', N'[memberId]', N'Payment_memberId_idx', 0),
  (N'Payment', N'[membershipId]', N'Payment_membershipId_idx', 0),
  (N'Payment', N'[status]', N'Payment_status_idx', 0),
  (N'Payment', N'[createdAt]', N'Payment_createdAt_idx', 0),
  (N'Payment', N'[paidAt]', N'Payment_paidAt_idx', 0),
  (N'Invoice', N'[memberId]', N'Invoice_memberId_idx', 0),
  (N'Invoice', N'[membershipId]', N'Invoice_membershipId_idx', 0),
  (N'Invoice', N'[status]', N'Invoice_status_idx', 0),
  (N'Invoice', N'[createdAt]', N'Invoice_createdAt_idx', 0),
  (N'CheckIn', N'[memberId]', N'CheckIn_memberId_idx', 0),
  (N'CheckIn', N'[status]', N'CheckIn_status_idx', 0),
  (N'CheckIn', N'[checkInTime]', N'CheckIn_checkInTime_idx', 0),
  (N'CheckIn', N'[partnerPayoutId]', N'CheckIn_partnerPayoutId_idx', 0),
  (N'FaceEmbedding', N'[memberId]', N'FaceEmbedding_memberId_idx', 0),
  (N'FaceEmbedding', N'[status]', N'FaceEmbedding_status_idx', 0),
  (N'TrainingSchedule', N'[trainerId]', N'TrainingSchedule_trainerId_idx', 0),
  (N'TrainingSchedule', N'[memberId]', N'TrainingSchedule_memberId_idx', 0),
  (N'TrainingSchedule', N'[roomId]', N'TrainingSchedule_roomId_idx', 0),
  (N'TrainingSchedule', N'[startTime]', N'TrainingSchedule_startTime_idx', 0),
  (N'TrainingSchedule', N'[endTime]', N'TrainingSchedule_endTime_idx', 0),
  (N'TrainingSchedule', N'[status]', N'TrainingSchedule_status_idx', 0),
  (N'TrainingSchedule', N'[type]', N'TrainingSchedule_type_idx', 0),
  (N'ClassBooking', N'[memberId]', N'ClassBooking_memberId_idx', 0),
  (N'BodyMetric', N'[memberId]', N'BodyMetric_memberId_idx', 0),
  (N'BodyMetric', N'[recordedAt]', N'BodyMetric_recordedAt_idx', 0),
  (N'TrainerMember', N'[memberId]', N'TrainerMember_memberId_idx', 0),
  (N'TrainerMember', N'[status]', N'TrainerMember_status_idx', 0),
  (N'TrainerMember', N'[trainerId], [memberId]', N'TrainerMember_trainerId_memberId_idx', 0),
  (N'Program', N'[trainerId]', N'Program_trainerId_idx', 0),
  (N'Program', N'[memberId]', N'Program_memberId_idx', 0),
  (N'Program', N'[status]', N'Program_status_idx', 0),
  (N'Exercise', N'[name]', N'Exercise_name_idx', 0),
  (N'Exercise', N'[group]', N'Exercise_group_idx', 0),
  (N'ProgramExercise', N'[exerciseId]', N'ProgramExercise_exerciseId_idx', 0),
  (N'TrainingProgress', N'[sessionId]', N'TrainingProgress_sessionId_idx', 0),
  (N'TrainingProgress', N'[memberId]', N'TrainingProgress_memberId_idx', 0),
  (N'TrainingProgress', N'[trainerId]', N'TrainingProgress_trainerId_idx', 0),
  (N'AuditLog', N'[userId]', N'AuditLog_userId_idx', 0),
  (N'AuditLog', N'[action]', N'AuditLog_action_idx', 0),
  (N'AuditLog', N'[entity]', N'AuditLog_entity_idx', 0),
  (N'AuditLog', N'[entityId]', N'AuditLog_entityId_idx', 0),
  (N'AuditLog', N'[createdAt]', N'AuditLog_createdAt_idx', 0),
  (N'Notification', N'[isRead]', N'Notification_isRead_idx', 0),
  (N'Notification', N'[referenceType], [referenceId]', N'Notification_referenceType_referenceId_idx', 0),
  (N'Notification', N'[memberId], [isRead]', N'Notification_memberId_isRead_idx', 0),
  (N'Notification', N'[userId], [isRead]', N'Notification_userId_isRead_idx', 0),
  (N'Notification', N'[memberId], [createdAt]', N'Notification_memberId_createdAt_idx', 0),
  (N'Notification', N'[userId], [createdAt]', N'Notification_userId_createdAt_idx', 0),
  (N'PasswordReset', N'[email]', N'PasswordReset_email_idx', 0),
  (N'PasswordReset', N'[expiresAt]', N'PasswordReset_expiresAt_idx', 0),
  (N'Conversation', N'[memberId]', N'Conversation_memberId_idx', 0),
  (N'Conversation', N'[lastMessageAt]', N'Conversation_lastMessageAt_idx', 0),
  (N'Conversation', N'[status]', N'Conversation_status_idx', 0),
  (N'TrainerReview', N'[memberId]', N'TrainerReview_memberId_idx', 0),
  (N'Message', N'[senderId]', N'Message_senderId_idx', 0),
  (N'Message', N'[conversationId], [createdAt]', N'Message_conversationId_createdAt_idx', 0),
  (N'Message', N'[conversationId], [isRead]', N'Message_conversationId_isRead_idx', 0),
  (N'Message', N'[mealPlanId]', N'Message_mealPlanId_idx', 0),
  (N'Message', N'[ptSessionId]', N'Message_ptSessionId_idx', 0),
  (N'PtSession', N'[trainerId]', N'PtSession_trainerId_idx', 0),
  (N'PtSession', N'[memberId]', N'PtSession_memberId_idx', 0),
  (N'PtSession', N'[status]', N'PtSession_status_idx', 0),
  (N'PtSession', N'[paymentId]', N'PtSession_paymentId_idx', 0),
  (N'PtSession', N'[payoutStatus]', N'PtSession_payoutStatus_idx', 0),
  (N'PtSession', N'[trainerPayoutId]', N'PtSession_trainerPayoutId_idx', 0),
  (N'TrainerPayout', N'[trainerId], [createdAt]', N'TrainerPayout_trainerId_createdAt_idx', 0),
  (N'MessageAttachment', N'[messageId]', N'MessageAttachment_messageId_idx', 0),
  (N'Food', N'[category]', N'Food_category_idx', 0),
  (N'Food', N'[name]', N'Food_name_idx', 0),
  (N'Food', N'[isActive]', N'Food_isActive_idx', 0),
  (N'MealPlan', N'[trainerId]', N'MealPlan_trainerId_idx', 0),
  (N'MealPlan', N'[memberId]', N'MealPlan_memberId_idx', 0),
  (N'MealPlan', N'[isTemplate]', N'MealPlan_isTemplate_idx', 0),
  (N'MealPlan', N'[status]', N'MealPlan_status_idx', 0),
  (N'Meal', N'[mealPlanId]', N'Meal_mealPlanId_idx', 0),
  (N'MealItem', N'[mealId]', N'MealItem_mealId_idx', 0),
  (N'MealItem', N'[foodId]', N'MealItem_foodId_idx', 0),
  (N'SocialPost', N'[status], [createdAt]', N'SocialPost_status_createdAt_idx', 0),
  (N'SocialPost', N'[authorId]', N'SocialPost_authorId_idx', 0),
  (N'SocialPostMedia', N'[postId]', N'SocialPostMedia_postId_idx', 0),
  (N'SocialPostReaction', N'[userId]', N'SocialPostReaction_userId_idx', 0),
  (N'SocialComment', N'[postId], [createdAt]', N'SocialComment_postId_createdAt_idx', 0),
  (N'SocialComment', N'[parentId]', N'SocialComment_parentId_idx', 0),
  (N'SocialPostReport', N'[status]', N'SocialPostReport_status_idx', 0),
  (N'SupportConversation', N'[status]', N'SupportConversation_status_idx', 0),
  (N'SupportConversation', N'[lastMessageAt]', N'SupportConversation_lastMessageAt_idx', 0),
  (N'SupportMessage', N'[conversationId], [createdAt]', N'SupportMessage_conversationId_createdAt_idx', 0),
  (N'SupportMessage', N'[senderId]', N'SupportMessage_senderId_idx', 0),
  (N'ShiftTemplate', N'[partnerId]', N'ShiftTemplate_partnerId_idx', 0),
  (N'MembershipChangeRequest', N'[membershipId], [type], [status]', N'IX_MembershipChangeRequest_membershipId_type_status', 0),
  (N'MembershipChangeRequest', N'[memberId], [status]', N'IX_MembershipChangeRequest_memberId_status', 0),
  (N'Payment', N'[partnerId], [status], [paidAt]', N'IX_Payment_Partner_Status_PaidAt', 0),
  (N'CheckIn', N'[partnerId], [checkInTime]', N'IX_CheckIn_Partner_Time', 0),
  (N'TrainingSchedule', N'[membershipId]', N'IX_TrainingSchedule_membershipId', 0),
  (N'WorkShift', N'[partnerId], [startAt]', N'IX_WorkShift_partner_startAt', 0),
  (N'WorkShift', N'[staffId], [startAt]', N'IX_WorkShift_staff_startAt', 0),
  (N'WorkShift', N'[branchId], [startAt]', N'IX_WorkShift_branch_startAt', 0),
  (N'PayosPaymentLink', N'[targetType], [targetId]', N'IX_PayosPaymentLink_target', 0);

DECLARE @Sql nvarchar(max) = N'';
SELECT @Sql += N'CREATE ' + CASE WHEN t.IsUnique = 1 THEN N'UNIQUE ' ELSE N'' END + N'INDEX ' + QUOTENAME(t.IndexName)
  + N' ON dbo.' + QUOTENAME(t.TableName) + N' (' + t.Cols + N');' + CHAR(10)
FROM @Targets t
WHERE OBJECT_ID(N'dbo.' + QUOTENAME(t.TableName), N'U') IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM sys.indexes i
    CROSS APPLY (
      SELECT STRING_AGG(CAST(QUOTENAME(COL_NAME(ic.object_id, ic.column_id)) AS nvarchar(max)), N', ')
        WITHIN GROUP (ORDER BY ic.key_ordinal) AS Cols
      FROM sys.index_columns ic
      WHERE ic.object_id = i.object_id AND ic.index_id = i.index_id AND ic.key_ordinal > 0
    ) k
    WHERE i.object_id = OBJECT_ID(N'dbo.' + QUOTENAME(t.TableName)) AND i.has_filter = 0
      AND ((t.IsUnique = 1 AND i.is_unique = 1 AND k.Cols = t.Cols)
        OR (t.IsUnique = 0 AND (k.Cols = t.Cols OR LEFT(k.Cols, LEN(t.Cols) + 1) = t.Cols + N',')))
  );
EXEC sys.sp_executesql @Sql;

COMMIT TRANSACTION;
