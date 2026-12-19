import { HttpStatus } from '@nestjs/common';
import {
  httpExceptionFromMetaError,
  isMetaPermissionError,
  META_PERMISSION_MESSAGE,
} from './meta-http-error';
import { MetaApiError } from './meta-marketing.types';

describe('httpExceptionFromMetaError', () => {
  it('maps Graph (#200) permissions errors to HTTP 400', () => {
    const error = new MetaApiError('(#200) Permissions error', 200, undefined, false, false, 403);
    expect(isMetaPermissionError(error)).toBe(true);
    const exception = httpExceptionFromMetaError(error);
    expect(exception?.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(exception?.getResponse()).toMatchObject({
      success: false,
      statusCode: 400,
      message: META_PERMISSION_MESSAGE,
    });
  });

  it('maps Graph (#10) application permission errors to HTTP 400', () => {
    const error = new MetaApiError('Application does not have permission', 10, undefined, false, false, 400);
    expect(httpExceptionFromMetaError(error)?.getStatus()).toBe(HttpStatus.BAD_REQUEST);
  });

  it('maps a bare HTTP 403 with no Graph code to HTTP 400', () => {
    const error = new MetaApiError('Forbidden', undefined, undefined, false, false, 403);
    expect(isMetaPermissionError(error)).toBe(true);
    expect(httpExceptionFromMetaError(error)?.getStatus()).toBe(HttpStatus.BAD_REQUEST);
  });

  it('does not remap invalid-parameter or token errors (those stay 500 / Sentry)', () => {
    expect(httpExceptionFromMetaError(new MetaApiError('Invalid parameter', 100, 1487, false, false, 400))).toBeNull();
    expect(httpExceptionFromMetaError(new MetaApiError('Invalid OAuth access token', 190, undefined, false, false, 401))).toBeNull();
    expect(httpExceptionFromMetaError(new Error('(#200) Permissions error'))).toBeNull();
  });
});
