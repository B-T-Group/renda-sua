import { BadRequestException } from '@nestjs/common';
import { AdminBusinessBoostsController, adminBoostQueueStatuses } from './admin-business-boosts.controller';

describe('admin boost queue statuses', () => {
  it('defaults to the ops queue including paused, without completed', () => {
    expect(adminBoostQueueStatuses()).toEqual(['paid', 'in_review', 'submitted', 'in_meta_review', 'active', 'paused']);
  });

  it('includeCompleted=true adds completed boosts', () => {
    expect(adminBoostQueueStatuses(undefined, 'true')).toContain('completed');
    expect(adminBoostQueueStatuses(undefined, 'false')).not.toContain('completed');
  });

  it('status filters (comma-separated or repeated) replace the default list', () => {
    expect(adminBoostQueueStatuses('paused')).toEqual(['paused']);
    expect(adminBoostQueueStatuses('paused,completed')).toEqual(['paused', 'completed']);
    expect(adminBoostQueueStatuses(['paused', 'active'])).toEqual(['paused', 'active']);
    expect(adminBoostQueueStatuses('completed', 'true')).toEqual(['completed']);
  });

  it('rejects unknown statuses', () => {
    expect(() => adminBoostQueueStatuses('bogus')).toThrow(BadRequestException);
  });
});

describe('AdminBusinessBoostsController pause / resume / queue', () => {
  const hasura = { executeQuery: jest.fn().mockResolvedValue({ business_boosts: [{ id: 'b1' }] }) };
  const boostMeta = { clientKind: 'stub', pause: jest.fn() };
  const lifecycle = { adminPause: jest.fn().mockResolvedValue({ status: 'paused' }), resume: jest.fn().mockResolvedValue({ status: 'active' }) };
  const controller = new AdminBusinessBoostsController(
    hasura as never, boostMeta as never, {} as never, {} as never, {} as never, lifecycle as never
  );

  beforeEach(() => jest.clearAllMocks());

  it('queue passes the requested statuses to the query', async () => {
    await expect(controller.queue('completed')).resolves.toMatchObject({ success: true, data: [{ id: 'b1' }] });
    expect(hasura.executeQuery.mock.calls[0][1]).toEqual({ statuses: ['completed'], limit: 100 });
    await controller.queue(undefined, 'true');
    expect(hasura.executeQuery.mock.calls[1][1].statuses).toContain('paused');
    expect(hasura.executeQuery.mock.calls[1][1].statuses).toContain('completed');
  });

  it('pause moves the boost to paused through the lifecycle service', async () => {
    await expect(controller.pause('b1')).resolves.toEqual({ success: true, data: { status: 'paused' } });
    expect(lifecycle.adminPause).toHaveBeenCalledWith('b1');
  });

  it('resume uses the shared resume logic without a business scope', async () => {
    await expect(controller.resume('b1')).resolves.toEqual({ success: true, data: { status: 'active' } });
    expect(lifecycle.resume).toHaveBeenCalledWith({ boostId: 'b1' });
  });
});
