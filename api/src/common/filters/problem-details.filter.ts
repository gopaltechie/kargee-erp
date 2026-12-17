import { STATUS_CODES } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { DomainError, type DomainErrorKind, type FieldError } from '../errors/domain-error.js';
import { REQUEST_ID_LOCAL } from '../middleware/request-id.middleware.js';

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail: string;
  errors?: FieldError[];
  traceId?: string;
}

const KIND_STATUS: Record<DomainErrorKind, number> = {
  not_found: HttpStatus.NOT_FOUND,
  conflict: HttpStatus.CONFLICT,
  forbidden: HttpStatus.FORBIDDEN,
  invalid: HttpStatus.UNPROCESSABLE_ENTITY,
};

const STATUS_CODE_NAMES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'VALIDATION_FAILED',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  503: 'SERVICE_UNAVAILABLE',
};

interface HttpErrorLike {
  status?: unknown;
  statusCode?: unknown;
  expose?: unknown;
  message?: unknown;
}

/** Errors thrown by Express middleware such as body-parser (malformed JSON, payload too large). */
function asClientHttpError(exception: unknown): { status: number; message: string } | undefined {
  if (typeof exception !== 'object' || exception === null) return undefined;
  const candidate = exception as HttpErrorLike;
  const status = Number(candidate.status ?? candidate.statusCode);
  if (!Number.isInteger(status) || status < 400 || status > 499 || candidate.expose !== true) return undefined;
  return { status, message: typeof candidate.message === 'string' ? candidate.message : STATUS_CODES[status] ?? 'Error' };
}

function httpExceptionMessage(exception: HttpException): string {
  const body = exception.getResponse();
  if (typeof body === 'string') return body;
  const message = (body as { message?: unknown }).message;
  if (Array.isArray(message)) return message.join('; ');
  return typeof message === 'string' ? message : exception.message;
}

/** Maps every error to one RFC 9457 problem-details body (api.md). Never leaks stack traces, SQL or secrets. */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();
    const traceId = (response.locals as Record<string, unknown>)[REQUEST_ID_LOCAL] as string | undefined;

    const problem = this.toProblem(exception, traceId);

    if (problem.status >= 500) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error({ event: 'request.failed', traceId, method: request.method, path: request.path, code: problem.code }, stack);
    }

    if (response.headersSent) return;
    response.status(problem.status).type('application/problem+json').send(problem);
  }

  toProblem(exception: unknown, traceId?: string): ProblemDetails {
    if (exception instanceof DomainError) {
      const status = KIND_STATUS[exception.kind];
      return this.build(status, exception.code, exception.message, traceId, exception.errors);
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = STATUS_CODE_NAMES[status] ?? `HTTP_${status}`;
      return this.build(status, code, httpExceptionMessage(exception), traceId);
    }
    const clientError = asClientHttpError(exception);
    if (clientError) {
      const code = STATUS_CODE_NAMES[clientError.status] ?? `HTTP_${clientError.status}`;
      return this.build(clientError.status, code, clientError.message, traceId);
    }
    return this.build(HttpStatus.INTERNAL_SERVER_ERROR, 'INTERNAL_ERROR', 'Internal server error', traceId);
  }

  private build(status: number, code: string, detail: string, traceId?: string, errors: FieldError[] = []): ProblemDetails {
    return {
      type: 'about:blank',
      title: STATUS_CODES[status] ?? 'Error',
      status,
      code,
      detail,
      ...(errors.length > 0 ? { errors } : {}),
      ...(traceId ? { traceId } : {}),
    };
  }
}
