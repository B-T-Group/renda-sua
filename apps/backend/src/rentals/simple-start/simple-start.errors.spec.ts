import { START_WINDOW_CODE } from './simple-start.policy';
import { UNIT_IN_USE_CODE, startWindowClosed, unitStillInUse } from './simple-start.errors';

const opens = new Date('2030-03-10T00:00:00Z');

describe('simple start errors', () => {
  it('names the pickup window when a frozen deadline closed the start', () => {
    const body = startWindowClosed(opens, 'after', '2030-03-10T12:00:00Z').getResponse() as Record<string, unknown>;
    expect(body).toMatchObject({
      code: START_WINDOW_CODE,
      message: 'The pickup window for this rental has closed.',
      pickup_deadline_at: '2030-03-10T12:00:00Z',
    });
  });

  it('keeps the legacy copy without a deadline', () => {
    const after = startWindowClosed(opens, 'after').getResponse() as Record<string, unknown>;
    expect(after.message).toBe('This rental has ended.');
    expect(after.pickup_deadline_at).toBeNull();
    const before = startWindowClosed(opens, 'before', '2030-03-10T12:00:00Z').getResponse() as Record<string, unknown>;
    expect(before.message).toBe('You can start this rental from the pickup day.');
  });

  it('reports a unit still out on an earlier rental as a 409', () => {
    const error = unitStillInUse();
    expect(error.getStatus()).toBe(409);
    expect(error.getResponse()).toMatchObject({ code: UNIT_IN_USE_CODE });
  });
});
