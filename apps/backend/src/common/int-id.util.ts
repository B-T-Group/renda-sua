import { HttpException, HttpStatus } from '@nestjs/common';

const INT_ID_RE = /^\d+$/;
const MAX_HASURA_INT = 2147483647;

export function requireIntId(
  value: string | undefined,
  fieldName = 'id'
): number {
  const trimmed = value?.trim();
  if (!trimmed || !INT_ID_RE.test(trimmed)) {
    throw invalidIntId(fieldName);
  }
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed > MAX_HASURA_INT) {
    throw invalidIntId(fieldName);
  }
  return parsed;
}

function invalidIntId(fieldName: string): HttpException {
  return new HttpException(
    `${fieldName} must be an integer`,
    HttpStatus.BAD_REQUEST
  );
}
