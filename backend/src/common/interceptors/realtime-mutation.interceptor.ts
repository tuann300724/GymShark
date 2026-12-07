import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { Request } from "express";
import { Observable, tap } from "rxjs";

@Injectable()
export class RealtimeMutationInterceptor implements NestInterceptor {
  constructor(private readonly eventEmitter: EventEmitter2) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();

    const request = context.switchToHttp().getRequest<Request>();
    const method = request.method.toUpperCase();
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(method))
      return next.handle();

    const routePath = request.route?.path;
    const resource =
      typeof routePath === "string"
        ? `${request.baseUrl}${routePath}`
        : "unknown";
    if (/\/auth\/(login|refresh|logout)$/i.test(resource)) return next.handle();

    // POST chỉ hỏi mã QR / trạng thái thanh toán (màn hình chờ gọi liên tục). Nếu báo thay đổi thì mọi
    // trình duyệt tải lại dữ liệu rồi gọi lại chính POST này → lặp vô hạn. Chỉ báo khi vừa nhận được tiền.
    const isPaymentPoll = /\/(payos-link|check-casso|verify-transfer)$/i.test(resource);
    const justPaid = (body: any) =>
      /\/check-casso$/i.test(resource) && body?.matched && !body?.alreadyPaid;

    let emitted = false;
    const emitMutation = () => {
      if (emitted) return;
      emitted = true;
      this.eventEmitter.emit("realtime.mutation.completed", {
        method,
        resource,
        occurredAt: new Date().toISOString(),
      });
    };

    return next.handle().pipe(
      tap({
        next: (body) => {
          if (!isPaymentPoll || justPaid(body)) emitMutation();
        },
        complete: () => {
          if (!isPaymentPoll) emitMutation();
        },
      }),
    );
  }
}
