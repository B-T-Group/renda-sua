import { HttpException } from '@nestjs/common';
import { FailedDeliveryReturnsController } from './failed-delivery-returns.controller';

const ctx = {} as never;

function user(
  active: string,
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  return { id: 'u1', active_persona: active, ...extra };
}

describe('FailedDeliveryReturnsController actor', () => {
  const returns = {
    getForOrder: jest.fn(async () => ({ return: null })),
    accept: jest.fn(async () => ({ state: 'accepted' })),
    handover: jest.fn(async () => ({ state: 'handed_over' })),
  };
  const hasura = { getUser: jest.fn() };
  const controller = new FailedDeliveryReturnsController(
    returns as never,
    hasura as never
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not let a client session accept, even when the user also has seller and agent profiles', async () => {
    hasura.getUser.mockResolvedValue(
      user('client', { business: { id: 'b1' }, agent: { id: 'a1' } })
    );
    const error = await controller.accept(ctx, 'o1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(403);
    expect((error as HttpException).message).toBe(
      'Only the agent or the seller can use this'
    );
    expect(returns.accept).not.toHaveBeenCalled();
  });

  it('keeps an agent session as the agent when that user also owns a business', async () => {
    hasura.getUser.mockResolvedValue(
      user('agent', { agent: { id: 'a1' }, business: { id: 'b9' } })
    );
    await controller.accept(ctx, 'o1');
    expect(returns.accept).toHaveBeenCalledWith('o1', {
      kind: 'agent',
      userId: 'u1',
    });
  });

  it('uses the business profile only while the seller persona is active', async () => {
    hasura.getUser.mockResolvedValue(
      user('business', { business: { id: 'b9' }, agent: { id: 'a1' } })
    );
    await controller.handover(ctx, 'o1', { destination: 'store' });
    expect(returns.handover).toHaveBeenCalledWith(
      'o1',
      { kind: 'business', userId: 'u1', businessId: 'b9' },
      { destination: 'store' }
    );
  });

  it('rejects an agent persona that has no agent profile', async () => {
    hasura.getUser.mockResolvedValue(user('agent', { business: { id: 'b9' } }));
    const error = await controller
      .get(ctx, 'o1')
      .catch((e: unknown) => e);
    expect((error as HttpException).getStatus()).toBe(403);
    expect(returns.getForOrder).not.toHaveBeenCalled();
  });
});
