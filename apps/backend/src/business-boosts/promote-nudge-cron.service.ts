import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PromoteNudgeService } from './promote-nudge.service';

/**
 * Hourly at minute 5 (UTC). Each business is only considered when it is 10:00 in the owner's
 * time zone, so Africa (UTC+1) is checked at 09:05 UTC and Canada (Toronto) at 15:05 UTC in
 * winter / 14:05 UTC in summer. Caps and the per-day idempotency key make repeats harmless.
 */
@Injectable()
export class PromoteNudgeCronService {
  private readonly logger = new Logger(PromoteNudgeCronService.name);

  constructor(private readonly nudges: PromoteNudgeService) {}

  @Cron('5 * * * *', { timeZone: 'UTC' })
  async handleHourly(): Promise<void> {
    try {
      const r = await this.nudges.run();
      if (r.sent > 0) this.logger.log('Sent ' + r.sent + ' promote nudge(s)');
    } catch (error: unknown) {
      this.logger.error(error instanceof Error ? error.message : String(error));
    }
  }
}
