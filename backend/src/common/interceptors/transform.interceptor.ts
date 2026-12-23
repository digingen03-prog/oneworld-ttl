import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { FastifyRequest, FastifyReply } from 'fastify';
import { ApiSuccessResponse } from '../types';

@Injectable()
export class TransformInterceptor<T>
  implements NestInterceptor<T, ApiSuccessResponse<T>>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiSuccessResponse<T>> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const response = context.switchToHttp().getResponse<FastifyReply>();
    const startTime = Date.now();

    return next.handle().pipe(
      map((data) => {
        if (response.sent) {
          return data as any;
        }
        // If data is already an envelope, return as is
        if (data && typeof data === 'object' && 'success' in data && 'meta' in data) {
          return data;
        }

        return {
          success: true,
          message: 'Request completed successfully',
          data,
          meta: {
            timestamp: new Date().toISOString(),
            requestId: (request.id as string) || 'unknown',
            durationMs: Date.now() - startTime,
          },
        };
      }),
    );
  }
}
