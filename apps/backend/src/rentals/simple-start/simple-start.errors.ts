import { HttpException, HttpStatus } from '@nestjs/common';
import { PIN_RETIRED_MESSAGE, START_WINDOW_CODE, type StartWindowState } from './simple-start.policy';

export function pinRetired(): HttpException {
  return new HttpException(PIN_RETIRED_MESSAGE, HttpStatus.CONFLICT);
}

export function startWindowClosed(
  opensAt: Date,
  state: StartWindowState,
  pickupDeadlineAt?: string | null
): HttpException {
  const message = startWindowMessage(state, pickupDeadlineAt);
  return new HttpException(
    {
      success: false,
      code: START_WINDOW_CODE,
      message,
      error: message,
      start_opens_at: Number.isNaN(opensAt.getTime()) ? null : opensAt.toISOString(),
      pickup_deadline_at: pickupDeadlineAt ?? null,
    },
    HttpStatus.CONFLICT
  );
}

function startWindowMessage(state: StartWindowState, pickupDeadlineAt?: string | null): string {
  if (state === 'before') return 'You can start this rental from the pickup day.';
  if (pickupDeadlineAt) return 'The pickup window for this rental has closed.';
  return 'This rental has ended.';
}

export const UNIT_IN_USE_CODE = 'RENTAL_UNIT_STILL_IN_USE';

export function unitStillInUse(): HttpException {
  const message = "The item hasn't been returned from an earlier rental yet.";
  return new HttpException(
    { success: false, code: UNIT_IN_USE_CODE, message, error: message },
    HttpStatus.CONFLICT
  );
}
