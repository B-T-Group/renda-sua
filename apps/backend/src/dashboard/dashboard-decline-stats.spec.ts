jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: jest.fn(),
}));
import { DashboardService } from './dashboard.service';

/** Decline stats ride in the same parallel batch as the other aggregates, in one request. */
describe('DashboardService decline stats', () => {
  const declineStat = (flagOn: boolean) => ({
    application_configurations: [{ boolean_value: flagOn }],
    rental_condition_decline_counts_90d: [{ decline_count: 3 }],
    rental_business_pickup_reach_90d: [{ pickups_reached: 12 }],
  });

  function build(declineResult: () => Promise<unknown>) {
    let completed = 0;
    let completedBeforeDecline: number | null = null;
    const executeQuery = jest.fn().mockImplementation(async (query: string) => {
      if (query.includes('BusinessDeclineStat')) completedBeforeDecline = completed;
      await new Promise((resolve) => setTimeout(resolve, 5));
      completed += 1;
      if (query.includes('BusinessDeclineStat')) return declineResult();
      if (query.includes('DashboardTopViewedCandidates')) return { business_inventory: [] };
      if (query.includes('DashboardLocationProfile')) return { business_locations: [] };
      return {};
    });
    const service = new DashboardService(
      {
        getUser: jest.fn().mockResolvedValue({
          id: 'u1',
          user_type_id: 'business',
          active_persona: 'business',
          business: { id: 'biz-1' },
        }),
      } as any,
      { executeQuery } as any,
      { isBusinessAdmin: jest.fn().mockResolvedValue(false) } as any,
      { hasAnyPermission: jest.fn().mockResolvedValue(false) } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    return { service, executeQuery, completedBeforeDecline: () => completedBeforeDecline };
  }

  it('returns the counts when the flag is on, from a single request', async () => {
    const { service, executeQuery } = build(async () => declineStat(true));
    const result = await service.getAggregates();
    expect(result.conditionDeclines90d).toBe(3);
    expect(result.pickupsReached90d).toBe(12);
    const declineCalls = executeQuery.mock.calls.filter(([q]) =>
      String(q).includes('rentals_pickup_decline_enabled')
    );
    expect(declineCalls).toHaveLength(1);
    expect(String(declineCalls[0][0])).toContain('rental_condition_decline_counts_90d');
  });

  it('hides the counts when the flag is off', async () => {
    const { service } = build(async () => declineStat(false));
    const result = await service.getAggregates();
    expect(result.conditionDeclines90d).toBeNull();
    expect(result.pickupsReached90d).toBeNull();
  });

  it('hides the counts when the request fails', async () => {
    const { service } = build(async () => {
      throw new Error('view missing');
    });
    const result = await service.getAggregates();
    expect(result.conditionDeclines90d).toBeNull();
    expect(result.pickupsReached90d).toBeNull();
  });

  it('hides the counts when no active flag row exists, even if the views have numbers', async () => {
    const { service } = build(async () => ({
      application_configurations: [],
      rental_condition_decline_counts_90d: [{ decline_count: 9 }],
      rental_business_pickup_reach_90d: [{ pickups_reached: 4 }],
    }));
    const result = await service.getAggregates();
    expect(result.conditionDeclines90d).toBeNull();
    expect(result.pickupsReached90d).toBeNull();
  });

  it('hides the counts unless boolean_value is strictly true', async () => {
    const { service } = build(async () => ({
      application_configurations: [{ boolean_value: 'true' }],
      rental_condition_decline_counts_90d: [{ decline_count: 9 }],
      rental_business_pickup_reach_90d: [{ pickups_reached: 4 }],
    }));
    const result = await service.getAggregates();
    expect(result.conditionDeclines90d).toBeNull();
    expect(result.pickupsReached90d).toBeNull();
  });

  it('shows the counts when any active flag row is true', async () => {
    const { service } = build(async () => ({
      application_configurations: [{ boolean_value: false }, { boolean_value: true }],
      rental_condition_decline_counts_90d: [{ decline_count: 2 }],
      rental_business_pickup_reach_90d: [{ pickups_reached: 8 }],
    }));
    const result = await service.getAggregates();
    expect(result.conditionDeclines90d).toBe(2);
    expect(result.pickupsReached90d).toBe(8);
  });

  it('returns zero when the flag is on and the business has no decline rows', async () => {
    const { service } = build(async () => ({
      application_configurations: [{ boolean_value: true }],
      rental_condition_decline_counts_90d: [],
      rental_business_pickup_reach_90d: [],
    }));
    const result = await service.getAggregates();
    expect(result.conditionDeclines90d).toBe(0);
    expect(result.pickupsReached90d).toBe(0);
  });

  it('starts the decline request alongside the other aggregate queries', async () => {
    const { service, completedBeforeDecline } = build(async () => declineStat(true));
    await service.getAggregates();
    // Before, it waited for every other query to finish (two extra round trips).
    expect(completedBeforeDecline()).toBe(0);
  });
});
