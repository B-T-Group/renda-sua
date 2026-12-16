import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { OrderReadyReminderService } from './order-ready-reminder.service';

/** Singleton cron host for the scheduled-order "is it ready?" reminders (every minute). */
@Injectable()
export class OrderReadyReminderCronService {
  private readonly logger = new Logger(OrderReadyReminderCronService.name);
  private running = false;

  constructor(private readonly reminders: OrderReadyReminderService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handle(): Promise<void> {
    // A slow sweep must not overlap the next tick (claims keep overlaps safe anyway).
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.reminders.runSweep();
      if (result.sent > 0) {
        this.logger.log(
          `Ready reminders: candidates=${result.candidates} due=${result.due} sent=${result.sent}`
        );
      }
    } catch (error: unknown) {
      this.logger.error(
        `Ready reminder sweep failed: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      this.running = false;
    }
  }
}
