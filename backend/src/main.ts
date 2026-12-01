import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ValidationPipe, Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { runWithRequest } from './common/utils/request-context';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT') || 3001;

  // 0. Security headers (Helmet) — trước mọi middleware khác
  app.use(helmet());

  // 0a. Ngữ cảnh request (AsyncLocalStorage) — helper phạm vi cơ sở đối tác đọc header X-Branch-Id
  app.use((req: Parameters<typeof runWithRequest>[0], _res: unknown, next: () => void) =>
    runWithRequest(req, next),
  );

  // 0b. Body parser — payload vector khuôn mặt (tối đa 5 mẫu × 1024 số) và ảnh
  // chat/thực phẩm dạng data URL base64 đều có thể vượt giới hạn 100kb mặc định.
  app.useBodyParser('json', { limit: '4mb' });

  // 1. Enable Global Prefix
  app.setGlobalPrefix('api');

  // 2. Global Validation Pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // 3. CORS Configuration
  app.enableCors({
    origin: [
      configService.get<string>('CORS_ORIGIN') || 'http://localhost:3000',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ],
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // 4. Swagger OpenAPI Documentation
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Gym Management & Operations API')
    .setDescription(
      'Hệ thống REST API quản lý hội viên và vận hành chuỗi phòng gym (Full-Stack Gym Management System). ' +
      'Bao gồm quản lý hội viên, huấn luyện viên (PT), gói tập, check-in, hoá đơn, thiết bị và báo cáo.',
    )
    .setVersion('1.0.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'JWT Authorization',
        description: 'Nhập access token nhận được từ endpoint /api/auth/login',
        in: 'header',
      },
      'JWT-auth',
    )
    .addTag('Health', 'Kiểm tra trạng thái máy chủ')
    .addTag('Authentication', 'Đăng nhập, đăng ký và xác thực JWT')
    .addTag('Email Verification', 'Gửi & xác minh mã đăng ký hội viên qua email')
    .addTag('Users', 'Quản lý tài khoản người dùng và vai trò')
    .addTag('Members', 'Quản lý hồ sơ và thẻ hội viên phòng gym')
    .addTag('Trainers', 'Quản lý huấn luyện viên cá nhân (PT)')
    .addTag('Rooms', 'Quản lý phòng tập')
    .addTag('Membership Packages', 'Quản lý các gói tập gym')
    .addTag('Memberships', 'Quản lý các hợp đồng thẻ hội viên')
    .addTag('Check-ins', 'Quản lý lượt ra vào & quét thẻ check-in')
    .addTag('Face Recognition', 'Đăng ký & quét nhận diện khuôn mặt (sinh trắc học)')
    .addTag('Payments', 'Quản lý giao dịch thu tiền và hoá đơn')
    .addTag('Training Schedules', 'Quản lý lịch tập và lớp học PT')
    .addTag('Notifications', 'Quản lý thông báo hệ thống')
    .addTag('Reports', 'Báo cáo doanh thu & số liệu vận hành')
    .addTag('Partners', 'Hồ sơ đối tác phòng gym & chi nhánh thuộc quyền')
    .addTag('Admin — Partners', 'Duyệt hồ sơ đối tác & gán doanh thu riêng')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    customSiteTitle: 'Gym Management API Docs',
    swaggerOptions: {
      persistAuthorization: true,
    },
  });

  await app.listen(port);
  logger.log(`========================================================`);
  logger.log(`🚀 Backend REST API đang chạy tại: http://localhost:${port}/api`);
  logger.log(`📖 Swagger API Docs:               http://localhost:${port}/api/docs`);
  logger.log(`❤️  Healthcheck Endpoint:          http://localhost:${port}/api/health`);
  logger.log(`========================================================`);
}

bootstrap();
