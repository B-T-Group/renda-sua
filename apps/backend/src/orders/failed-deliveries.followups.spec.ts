jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
import { FailedDeliveriesService } from './failed-deliveries.service';

describe('FailedDeliveriesService seller follow-ups (admin queue)', () => {
  const make = () => {
    const executeQuery = jest.fn().mockResolvedValue({ failed_deliveries: [{ id: 'fd-1' }] });
    const executeMutation = jest.fn().mockResolvedValue({ update_failed_deliveries: { affected_rows: 1 } });
    const service = new FailedDeliveriesService(
      {} as never,
      { executeQuery, executeMutation } as never,
      {} as never,
      {} as never
    );
    return { service, executeQuery, executeMutation };
  };

  it('lists open follow-ups oldest first, capped at 200', async () => {
    const { service, executeQuery } = make();
    const res = await service.listSellerFollowups('open', 5000);
    expect(res.followups).toHaveLength(1);
    const [query, vars] = executeQuery.mock.calls[0];
    expect(String(query)).toMatch(/seller_followup_state: \{ _eq: \$state \}/);
    expect(String(query)).toMatch(/order_by: \{ platform_refund_at: asc \}/);
    expect(vars).toEqual({ state: 'open', limit: 200 });
  });

  it('closing is a CAS on open and idempotent', async () => {
    const { service, executeMutation } = make();
    await expect(service.closeSellerFollowup('o1', ' settled by hand ')).resolves.toEqual({ closed: true });
    expect(String(executeMutation.mock.calls[0][0])).toMatch(/seller_followup_state: \{ _eq: "open" \}/);
    expect(executeMutation.mock.calls[0][1]).toEqual({ orderId: 'o1', note: 'settled by hand' });
    executeMutation.mockResolvedValueOnce({ update_failed_deliveries: { affected_rows: 0 } });
    await expect(service.closeSellerFollowup('o1', 'again')).resolves.toEqual({ closed: false });
  });
});
