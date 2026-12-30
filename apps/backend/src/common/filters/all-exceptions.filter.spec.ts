import {
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Logger } from 'winston';
import { META_PERMISSION_MESSAGE } from '../../meta-marketing/meta-http-error';
import { MetaApiError } from '../../meta-marketing/meta-marketing.types';
import { AllExceptionsFilter } from './all-exceptions.filter';

jest.mock('@sentry/nestjs', () => ({
  getClient: jest.fn(),
  withScope: jest.fn((cb: (scope: unknown) => void) =>
    cb({
      setTag: jest.fn(),
      setUser: jest.fn(),
    })
  ),
  captureException: jest.fn(),
}));

jest.mock('../request-context-log.util', () => ({
  getRequestLogContext: () => ({
    requestId: 'req-123',
    userId: 'user-1',
  }),
}));

describe('AllExceptionsFilter', () => {
  const logger = {
    error: jest.fn(),
    warn: jest.fn(),
  } as unknown as Logger;

  const response = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  };

  const request = {
    method: 'POST',
    url: '/api/orders',
  };

  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => request,
    }),
  } as unknown as ArgumentsHost;

  let filter: AllExceptionsFilter;

  beforeEach(() => {
    jest.clearAllMocks();
    filter = new AllExceptionsFilter(logger);
  });

  it('preserves HttpException response body for 4xx and does not report to Sentry', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue({});
    const body = { success: false, error: 'bad request' };
    const exception = new HttpException(body, HttpStatus.BAD_REQUEST);

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith(body);
    expect(logger.warn).toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('wraps string HttpException bodies like Nest default', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue(undefined);
    filter.catch(
      new HttpException('Order not found', HttpStatus.NOT_FOUND),
      host
    );

    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.json).toHaveBeenCalledWith({
      statusCode: 404,
      message: 'Order not found',
    });
  });

  it('reports 5xx to Sentry and logs error', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue({});
    const body = { success: false, error: 'boom' };
    const exception = new HttpException(
      body,
      HttpStatus.INTERNAL_SERVER_ERROR
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith(body);
    expect(logger.error).toHaveBeenCalled();
    expect(Sentry.captureException).toHaveBeenCalledWith(exception);
  });

  it('returns stable JSON body for unexpected errors', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue(undefined);
    filter.catch(new Error('unexpected'), host);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 500,
      message: 'Internal server error',
    });
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('maps transient Hasura GraphQL 503 failures to 503', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue({});
    const exception = new Error(
      'GraphQL Error (Code: 503): {"response":{"error":"<html><title>503 Service Temporarily Unavailable</title></html>","status":503}}'
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 503,
      message: 'Temporarily unable to reach the data service',
    });
    expect(logger.warn).toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('maps nginx HTML 404 GraphQL failures to 503', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue({});
    const exception = new Error(
      'GraphQL Error (Code: 404): {"response":{"error":"<html><title>404 Not Found</title></html>","status":404}}'
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 503,
      message: 'Temporarily unable to reach the data service',
    });
  });

  it('maps Postgres connect timeouts to 503 and does not report to Sentry', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue({});
    const exception = new Error(
      'Connection terminated due to connection timeout'
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 503,
      message: 'Temporarily unable to reach the data service',
    });
    expect(logger.warn).toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('maps Redis AbortSignal timeout errors to 503', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue({});
    const exception = new Error();
    exception.stack = [
      'Error',
      '    at AbortSignal.? (node_modules/redis/node_modules/@redis/client/lib/client/commands-queue.ts:298:13)',
    ].join('\n');

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 503,
      message: 'Temporarily unable to complete this request',
    });
    expect(logger.warn).toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('remaps controller-wrapped Hasura 503s from 500 to 503', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue({});
    const exception = new HttpException(
      {
        success: false,
        error:
          'GraphQL Error (Code: 503): {"response":{"error":"<html><title>503 Service Temporarily Unavailable</title></html>","status":503}}',
      },
      HttpStatus.INTERNAL_SERVER_ERROR
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 503,
      message: 'Temporarily unable to reach the data service',
      error: 'Temporarily unable to reach the data service',
    });
    expect(logger.warn).toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('maps Hasura boolean data-exceptions to 400 and does not report to Sentry', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue({});
    const exception = new Error(
      'invalid input syntax for type boolean: "nope": {"response":{"errors":[{"message":"invalid input syntax for type boolean: \\"nope\\"","extensions":{"path":"$","code":"data-exception"}}],"status":200},"request":{"query":"mutation UpdateFlag"}}'
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 400,
      message: 'Invalid value',
      error: 'Invalid value',
    });
    expect(JSON.stringify(response.json.mock.calls[0][0])).not.toContain(
      'nope'
    );
    expect(logger.warn).toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('maps Hasura uuid data-exceptions to 400 and does not report to Sentry', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue({});
    const exception = new Error(
      'invalid input syntax for type uuid: "not-a-uuid"'
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 400,
      message: 'Invalid identifier',
      error: 'Invalid identifier',
    });
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('maps Meta (#200) permission errors to 400 and does not report to Sentry', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue({});
    const exception = new MetaApiError(
      '(#200) Permissions error',
      200,
      undefined,
      false,
      false,
      403
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 400,
      message: META_PERMISSION_MESSAGE,
      error: META_PERMISSION_MESSAGE,
    });
    expect(logger.warn).toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('still reports unexpected Meta API errors to Sentry', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue({});
    const exception = new MetaApiError(
      'Invalid parameter',
      100,
      1487,
      false,
      false,
      400
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(logger.error).toHaveBeenCalled();
    expect(Sentry.captureException).toHaveBeenCalledWith(exception);
  });

  it('does not report remapped Hasura 503 HttpExceptions to Sentry', () => {
    (Sentry.getClient as jest.Mock).mockReturnValue({});
    const exception = new HttpException(
      {
        success: false,
        statusCode: 503,
        message: 'Temporarily unable to reach the data service',
        error: 'Temporarily unable to reach the data service',
      },
      HttpStatus.SERVICE_UNAVAILABLE
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(logger.warn).toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});
