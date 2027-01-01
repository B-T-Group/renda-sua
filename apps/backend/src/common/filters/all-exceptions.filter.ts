import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Inject,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Request, Response } from 'express';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';
import {
  REDIS_UNAVAILABLE_MESSAGE,
  isTransientRedisError,
} from '../redis-error.util';
import {
  HASURA_UNAVAILABLE_MESSAGE,
  hasuraUnavailableResponse,
  isTransientHasuraNetworkError,
  isWrappedTransientHasuraHttpException,
  remapHasuraDataException,
} from '../../hasura/hasura-request.util';
import {
  POSTGRES_UNAVAILABLE_MESSAGE,
  isTransientPostgresConnectError,
} from '../../database/postgres-error.util';
import { httpExceptionFromMetaError } from '../../meta-marketing/meta-http-error';
import { getRequestLogContext } from '../request-context-log.util';
import { withCashAtDeliveryErrorCode } from './cash-at-delivery-error-code';
import { redactSensitivePath } from '../redact-sensitive-path.util';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const status = this.resolveStatus(exception);
    const body = withCashAtDeliveryErrorCode(this.resolveBody(exception, status));
    const logCtx = getRequestLogContext();

    this.logException(exception, request, status, logCtx);
    this.reportToSentry(exception, status, request, logCtx);
    if (
      status === HttpStatus.TOO_MANY_REQUESTS &&
      typeof response.getHeader === 'function' &&
      !response.getHeader('Retry-After')
    ) {
      const retry = (body as { retryAfterSeconds?: unknown }).retryAfterSeconds;
      if (typeof retry === 'number' && Number.isFinite(retry) && retry > 0) {
        response.setHeader('Retry-After', String(Math.ceil(retry)));
      }
    }
    response.status(status).json(body);
  }

  private resolveStatus(exception: unknown): number {
    if (isWrappedTransientHasuraHttpException(exception)) {
      return HttpStatus.SERVICE_UNAVAILABLE;
    }
    if (exception instanceof HttpException) {
      return exception.getStatus();
    }
    const dataException = remapHasuraDataException(exception);
    if (dataException) {
      return dataException.getStatus();
    }
    const metaException = httpExceptionFromMetaError(exception);
    if (metaException) {
      return metaException.getStatus();
    }
    if (this.isTransientUnavailable(exception)) {
      return HttpStatus.SERVICE_UNAVAILABLE;
    }
    return HttpStatus.INTERNAL_SERVER_ERROR;
  }

  private resolveBody(exception: unknown, status: number): object {
    if (isWrappedTransientHasuraHttpException(exception)) {
      return hasuraUnavailableResponse();
    }
    const httpBody = this.httpExceptionBody(exception, status);
    if (httpBody) return httpBody;
    const dataException = remapHasuraDataException(exception);
    if (dataException) {
      return dataException.getResponse() as object;
    }
    const metaException = httpExceptionFromMetaError(exception);
    if (metaException) {
      return metaException.getResponse() as object;
    }
    return this.fallbackBody(exception, status);
  }

  private httpExceptionBody(
    exception: unknown,
    status: number
  ): object | null {
    if (!(exception instanceof HttpException)) return null;
    const response = exception.getResponse();
    if (typeof response === 'string') {
      return { statusCode: status, message: response };
    }
    return response as object;
  }

  private fallbackBody(exception: unknown, status: number): object {
    const message = this.unavailableMessage(exception);
    if (message) {
      return { success: false, statusCode: status, message };
    }
    return {
      success: false,
      statusCode: status,
      message: 'Internal server error',
    };
  }

  private isTransientUnavailable(exception: unknown): boolean {
    return (
      isTransientHasuraNetworkError(exception) ||
      isTransientRedisError(exception) ||
      isTransientPostgresConnectError(exception)
    );
  }

  private unavailableMessage(exception: unknown): string | null {
    if (isTransientHasuraNetworkError(exception)) return HASURA_UNAVAILABLE_MESSAGE;
    if (isTransientRedisError(exception)) return REDIS_UNAVAILABLE_MESSAGE;
    if (isTransientPostgresConnectError(exception)) {
      return POSTGRES_UNAVAILABLE_MESSAGE;
    }
    return null;
  }

  private logException(
    exception: unknown,
    request: Request,
    status: number,
    logCtx: { requestId?: string; userId?: string }
  ): void {
    const message =
      exception instanceof Error ? exception.message : String(exception);
    const meta = {
      status,
      method: request.method,
      path: this.pathWithoutQuery(request),
      requestId: logCtx.requestId,
      userId: logCtx.userId,
      stack: exception instanceof Error ? exception.stack : undefined,
    };
    if (status >= 500 && status !== HttpStatus.SERVICE_UNAVAILABLE) {
      this.logger.error(message, meta);
      return;
    }
    this.logger.warn(message, meta);
  }

  private reportToSentry(
    exception: unknown,
    status: number,
    request: Request,
    logCtx: { requestId?: string; userId?: string }
  ): void {
    if (!this.shouldReportToSentry(status)) {
      return;
    }
    Sentry.withScope((scope) => {
      scope.setTag('path', this.pathWithoutQuery(request));
      scope.setTag('method', request.method);
      if (logCtx.requestId) {
        scope.setTag('requestId', logCtx.requestId);
      }
      if (logCtx.userId && logCtx.userId !== 'anonymous') {
        scope.setUser({ id: logCtx.userId });
      }
      Sentry.captureException(exception);
    });
  }

  private shouldReportToSentry(status: number): boolean {
    return (
      status >= 500 &&
      status !== HttpStatus.SERVICE_UNAVAILABLE &&
      !!Sentry.getClient()
    );
  }

  private pathWithoutQuery(request: Request): string {
    const raw = request.originalUrl || request.url || '';
    const q = raw.indexOf('?');
    // Path tokens (e.g. the MyPVit secret-refresh URL) are credentials: never log them.
    return redactSensitivePath(q === -1 ? raw : raw.slice(0, q));
  }
}
