import { HttpException, HttpStatus } from '@nestjs/common';
import { MetaApiError } from './meta-marketing.types';

/** Graph (#200) / (#10) / HTTP 403: token or system user cannot do this catalog/ad action. */
export const META_PERMISSION_MESSAGE =
  'Meta refused this action (permissions). Grant catalog_management and ads_management on the system-user token, and assign the catalog MANAGE task (not only ADVERTISE) to that system user. Any Meta objects created earlier in this step were saved, so retrying approve will resume. No money moved.';

export const META_PRODUCT_SET_PERMISSION_MESSAGE =
  'Meta refused to create a product set on the catalog (permissions). The Marketing API token can list catalog products but cannot write product sets. Grant catalog_management on the system-user token and assign the catalog MANAGE task to that system user. Nothing was created on Meta and no money moved.';

const PERMISSION_CODES = new Set([10, 200]);

export function isMetaPermissionError(error: unknown): error is MetaApiError {
  if (!(error instanceof MetaApiError)) return false;
  if (error.code !== undefined && PERMISSION_CODES.has(error.code)) return true;
  return error.httpStatus === 403;
}

/** Remap expected Meta permission denials to HTTP 400. Other MetaApiError stays a 500. */
export function httpExceptionFromMetaError(error: unknown): HttpException | null {
  if (!isMetaPermissionError(error)) return null;
  return new HttpException(
    {
      success: false,
      statusCode: HttpStatus.BAD_REQUEST,
      message: META_PERMISSION_MESSAGE,
      error: META_PERMISSION_MESSAGE,
    },
    HttpStatus.BAD_REQUEST,
    { cause: error }
  );
}
