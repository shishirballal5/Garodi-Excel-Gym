import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Request, Response } from 'express';

/** The only error shape the API ever returns. Stack traces and internals never leave the server. */
export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string;
  details?: unknown;
  requestId: string | undefined;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request & { id?: string }>();
    const res = ctx.getResponse<Response>();
    const requestId = typeof req.id === 'string' ? req.id : undefined;

    const body = toErrorBody(exception, requestId);
    if (body.statusCode >= 500) {
      this.logger.error(
        { requestId, path: req.path, err: exception instanceof Error ? { name: exception.name, message: exception.message, stack: exception.stack } : exception },
        'Unhandled exception',
      );
    }
    if (!res.headersSent) res.status(body.statusCode).json(body);
  }
}

export function toErrorBody(exception: unknown, requestId: string | undefined): ApiErrorBody {
  if (exception instanceof ThrottlerException) {
    return { statusCode: 429, error: 'Too Many Requests', message: 'Too many requests. Please slow down and try again shortly.', requestId };
  }
  if (exception instanceof HttpException) {
    const statusCode = exception.getStatus();
    const response = exception.getResponse();
    const error = HttpStatus[statusCode] ? humanise(HttpStatus[statusCode]) : 'Error';
    if (typeof response === 'string') return { statusCode, error, message: response, requestId };

    const r = response as { message?: unknown; details?: unknown };
    // ValidationPipe puts an array of messages in `message`; surface it as details.
    if (Array.isArray(r.message)) {
      return { statusCode, error, message: 'Validation failed', details: r.message, requestId };
    }
    return {
      statusCode,
      error,
      message: typeof r.message === 'string' ? r.message : exception.message,
      ...(r.details !== undefined ? { details: r.details } : {}),
      requestId,
    };
  }
  return { statusCode: 500, error: 'Internal Server Error', message: 'An unexpected error occurred.', requestId };
}

function humanise(constant: string): string {
  return constant
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
