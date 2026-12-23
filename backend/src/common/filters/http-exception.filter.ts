import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { FastifyReply, FastifyRequest } from 'fastify';
import { ApiErrorResponse } from '../types';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<FastifyReply>();
    const request = ctx.getRequest<FastifyRequest>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse =
      exception instanceof HttpException ? exception.getResponse() : null;

    let message = 'An unexpected internal server error occurred';
    let code = 'INTERNAL_SERVER_ERROR';
    let details: Array<{ field?: string; message: string }> | undefined;

    if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `[${request.id}] Unhandled error at ${request.method} ${request.url}:`,
        exception instanceof Error ? exception.stack : exception,
      );
      // In production, do not expose internal error message
      message =
        process.env.NODE_ENV === 'production'
          ? 'An unexpected error occurred. Please contact support.'
          : exception instanceof Error
            ? exception.message
            : 'An unexpected error occurred.';
    } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
      const respObj = exceptionResponse as Record<string, unknown>;
      message =
        (respObj['message'] as string) ||
        (exception instanceof Error ? exception.message : 'Request failed');
      code = (respObj['error'] as string) || `HTTP_${status}`;
      if (Array.isArray(respObj['message'])) {
        details = respObj['message'].map((m: string) => ({ message: m }));
        message = 'Validation failed';
      } else if (respObj['details']) {
        details = respObj['details'] as Array<{ field?: string; message: string }>;
      }
    } else if (typeof exceptionResponse === 'string') {
      message = exceptionResponse;
      code = `HTTP_${status}`;
    }

    // Redact any accidental credential/token patterns before sending API error response
    const safeMessage = message.replace(
      /(password|tokenid|secret|authorization|bearer\s+[a-z0-9._-]+)([\s:=]+[^\s,;}"']+)?/gi,
      '[REDACTED]',
    );

    const errorPayload: ApiErrorResponse = {
      success: false,
      message: safeMessage,
      error: {
        code,
        details,
      },
      meta: {
        timestamp: new Date().toISOString(),
        requestId: (request.id as string) || 'unknown',
      },
    };

    response.status(status).send(errorPayload);
  }
}
