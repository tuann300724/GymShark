import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from "./modules/auth/auth.module";
import { HealthModule } from "./modules/health/health.module";
import { UsersModule } from "./modules/users/users.module";
import { MembersModule } from "./modules/members/members.module";
import { TrainersModule } from "./modules/trainers/trainers.module";
import { PtSessionsModule } from "./modules/pt-sessions/pt-sessions.module";
import { RoomsModule } from "./modules/rooms/rooms.module";
import { PackagesModule } from "./modules/packages/packages.module";
import { MembershipsModule } from "./modules/memberships/memberships.module";
import { CheckinsModule } from "./modules/checkins/checkins.module";
import { FacesModule } from "./modules/faces/faces.module";
import { PaymentsModule } from "./modules/payments/payments.module";
import { InvoicesModule } from "./modules/invoices/invoices.module";
import { SchedulesModule } from "./modules/schedules/schedules.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { ReportsModule } from "./modules/reports/reports.module";
import { PublicModule } from "./modules/public/public.module";
import { MemberModule } from "./modules/member/member.module";
import { AuditLogsModule } from "./modules/audit-logs/audit-logs.module";
import { MailModule } from "./modules/mail/mail.module";
import { FoodsModule } from "./modules/foods/foods.module";
import { MealPlansModule } from "./modules/meal-plans/meal-plans.module";
import { ChatModule } from "./modules/chat/chat.module";
import { ExercisesModule } from "./modules/exercises/exercises.module";
import { ProgramsModule } from "./modules/programs/programs.module";
import { ClassBookingsModule } from "./modules/class-bookings/class-bookings.module";
import { BodyMetricsModule } from "./modules/body-metrics/body-metrics.module";
import { CassoModule } from "./modules/casso/casso.module";
import { EquipmentModule } from "./modules/equipment/equipment.module";
import { BeveragesModule } from "./modules/beverages/beverages.module";
import { PartnersModule } from "./modules/partners/partners.module";
import { TrainerReviewsModule } from "./modules/trainer-reviews/trainer-reviews.module";
import { PartnerLeadsModule } from "./modules/partner-leads/partner-leads.module";
import { SocialModule } from "./modules/social/social.module";
import { WorkShiftsModule } from "./modules/work-shifts/work-shifts.module";
import { SupportModule } from "./modules/support/support.module";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { RealtimeMutationInterceptor } from "./common/interceptors/realtime-mutation.interceptor";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ".env",
    }),
    // Rate limiting toàn cục: mặc định 300 request / phút / IP.
    // Các endpoint nhạy cảm (login/register/validate mã) được đặt ngưỡng thấp hơn qua @Throttle.
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 300,
      },
    ]),
    // EventEmitter nội bộ: gửi email nền (hóa đơn, thông báo...) không chặn API
    EventEmitterModule.forRoot(),
    PrismaModule,
    EquipmentModule,
    MailModule,
    HealthModule,
    AuthModule,
    UsersModule,
    MembersModule,
    TrainersModule,
    PtSessionsModule,
    RoomsModule,
    PackagesModule,
    MembershipsModule,
    CheckinsModule,
    FacesModule,
    PaymentsModule,
    InvoicesModule,
    SchedulesModule,
    NotificationsModule,
    ReportsModule,
    PublicModule,
    MemberModule,
    AuditLogsModule,
    FoodsModule,
    ChatModule,
    MealPlansModule,
    CassoModule,
    ExercisesModule,
    ProgramsModule,
    ClassBookingsModule,
    BodyMetricsModule,
    BeveragesModule,
    PartnersModule,
    TrainerReviewsModule,
    PartnerLeadsModule,
    SocialModule,
    WorkShiftsModule,
    SupportModule,
  ],
  providers: [
    // Rate limiting: áp dụng cho mọi request
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Thống nhất format lỗi, không lộ stack trace / thông tin nội bộ
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Phát một sự kiện metadata sau mỗi thao tác ghi HTTP thành công
    { provide: APP_INTERCEPTOR, useClass: RealtimeMutationInterceptor },
  ],
})
export class AppModule {}
