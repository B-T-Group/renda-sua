import { HttpException, HttpStatus } from '@nestjs/common';
import type { AppConfigService } from '../app-config/app-config.service';

/** Error code old app versions can read when the flag is off. */
export const BACKGROUND_REMOVAL_DISABLED_CODE = 'BACKGROUND_REMOVAL_DISABLED';

export function backgroundRemovalDisabledError(): HttpException {
  return new HttpException(
    {
      success: false,
      error: 'Background removal is turned off right now.',
      code: BACKGROUND_REMOVAL_DISABLED_CODE,
    },
    HttpStatus.BAD_REQUEST
  );
}

/**
 * Refuses new background-removal ('rembg') work while ai_background_removal_enabled
 * is off. Other cleanup kinds pass without reading the flag. Existing results and
 * jobs are never touched here. A flag read that fails counts as off.
 */
export async function assertBackgroundRemovalAllowed(
  appConfig: Pick<AppConfigService, 'getClientFlags'>,
  kinds: ReadonlyArray<string | null | undefined>
): Promise<void> {
  if (!kinds.some((kind) => kind === 'rembg')) return;
  const flags = await appConfig.getClientFlags();
  if (flags.ai_background_removal_enabled !== true) {
    throw backgroundRemovalDisabledError();
  }
}
