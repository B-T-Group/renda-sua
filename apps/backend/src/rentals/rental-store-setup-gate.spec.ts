import { HttpException } from '@nestjs/common';
import { RentalsService } from './rentals.service';

function makeService(locations: Array<{ id: string; store_setup_completed: boolean }>) {
  const hasuraSystemService = {
    executeQuery: jest.fn().mockResolvedValue({ business_locations: locations }),
  };
  const svc = Object.create(RentalsService.prototype) as RentalsService & {
    hasuraSystemService: typeof hasuraSystemService;
    assertBusinessStoreSetupCompleted: (
      businessId: string,
      locationId?: string
    ) => Promise<void>;
  };
  svc.hasuraSystemService = hasuraSystemService;
  return { svc, hasuraSystemService };
}

describe('RentalsService assertBusinessStoreSetupCompleted', () => {
  it('blocks publishing when business has no active locations', async () => {
    const { svc } = makeService([]);
    await expect(
      svc.assertBusinessStoreSetupCompleted('biz-1')
    ).rejects.toThrow(HttpException);
    try {
      await svc.assertBusinessStoreSetupCompleted('biz-1');
    } catch (err) {
      const body = (err as HttpException).getResponse() as Record<string, unknown>;
      expect(body.code).toBe('STORE_SETUP_INCOMPLETE');
      expect(body.missingLocation).toBe(true);
    }
  });

  it('blocks publishing on a secondary location whose setup is incomplete even if primary is complete', async () => {
    const { svc } = makeService([
      { id: 'loc-primary', store_setup_completed: true },
      { id: 'loc-rentals', store_setup_completed: false },
    ]);
    try {
      await svc.assertBusinessStoreSetupCompleted('biz-1', 'loc-rentals');
      fail('Expected STORE_SETUP_INCOMPLETE');
    } catch (err) {
      const body = (err as HttpException).getResponse() as Record<string, unknown>;
      expect(body.code).toBe('STORE_SETUP_INCOMPLETE');
      expect(body.locationId).toBe('loc-rentals');
    }
  });

  it('allows publishing when the target location has completed setup', async () => {
    const { svc } = makeService([
      { id: 'loc-primary', store_setup_completed: false },
      { id: 'loc-rentals', store_setup_completed: true },
    ]);
    await expect(
      svc.assertBusinessStoreSetupCompleted('biz-1', 'loc-rentals')
    ).resolves.toBeUndefined();
  });
});
