import { Injectable } from '@nestjs/common';
import { LaunchPromoService } from './launch-promo.service';

/** Retired: launch promo campaign ended (Samuel, 2026-12-19). Cron disabled. */
@Injectable()
export class LaunchPromoCronService {
  constructor(private readonly launchPromoService: LaunchPromoService) {}

  async handleReleaseExpiredSlots(): Promise<void> {
    await this.launchPromoService.releaseExpiredSlots();
  }
}
