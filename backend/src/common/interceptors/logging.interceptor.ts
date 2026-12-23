import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { FastifyRequest, FastifyReply } from 'fastify';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const ctx = context.switchToHttp();
    const req = ctx.getRequest<FastifyRequest>();
    const res = ctx.getResponse<FastifyReply>();
    const startTime = Date.now();

    const { method, url, ip } = req;
    const reqId = req.id || 'unknown';

    return next.handle().pipe(
      tap({
        next: () => {
          const duration = Date.now() - startTime;
          const statusCode = res.statusCode;
          this.logger.log(
            `[${reqId}] ${method} ${url} ${statusCode} - ${duration}ms - IP: ${ip}`,
          );
        },
        error: (err) => {
          const duration = Date.now() - startTime;
          const resp = typeof err.getResponse === 'function' ? (err.getResponse() as any) : null;
          const detailsStr = resp?.details ? ` - Details: ${JSON.stringify(resp.details)}` : '';
          this.logger.warn(
            `[${reqId}] ${method} ${url} ERROR - ${duration}ms - IP: ${ip} - Message: ${err.message}${detailsStr}`,
          );
        },
      }),
    );
  }
}
