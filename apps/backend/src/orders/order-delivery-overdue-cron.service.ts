import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { OrderDeliveryOverdueService } from './order-delivery-overdue.service';

/** Singleton cron host for overdue in-delivery orders (hourly; daytime-gated notices). */
@Injectable()
export class OrderDeliveryOverdueCronService {
  private readonly logger = new Logger(OrderDeliveryOverdueCronService.name);
  private running = false;

  constructor(private readonly overdue: OrderDeliveryOverdueService) {}

  @Cron(CronExpression.EVERY_HOUR)
  async handle(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.overdue.runSweep();
      if (result.marked || result.notices || result.escalated) {
        this.logger.log(
          `Delivery overdue: marked=${result.marked} notices=${result.notices} escalated=${result.escalated}`
        );
      }
    } catch (error: unknown) {
      this.logger.error(
        `Delivery overdue sweep failed: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      this.running = false;
    }
  }
}
