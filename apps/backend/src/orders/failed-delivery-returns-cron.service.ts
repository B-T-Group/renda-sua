import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { FailedDeliveryReturnsService } from './failed-delivery-returns.service';

/** Singleton cron host: alerts ops when a returned item is stuck with the agent or unanswered. */
@Injectable()
export class FailedDeliveryReturnsCronService {
  private readonly logger = new Logger(FailedDeliveryReturnsCronService.name);
  private running = false;

  constructor(private readonly returns: FailedDeliveryReturnsService) {}

  @Cron(CronExpression.EVERY_6_HOURS)
  async handle(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.returns.sweepStale();
      if (result.notHandedOver + result.atHub + result.noAnswer > 0) {
        this.logger.log(
          `Failed-delivery returns: notHandedOver=${result.notHandedOver} atHub=${result.atHub} noAnswer=${result.noAnswer}`
        );
      }
    } catch (error: unknown) {
      this.logger.error(
        `Failed-delivery returns sweep failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    } finally {
      this.running = false;
    }
  }
}
