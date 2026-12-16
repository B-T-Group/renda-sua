import {
  excludeActorFromOrderStatusRecipients,
  keepClientWhenActor,
} from './order-status-recipients.util';

describe('excludeActorFromOrderStatusRecipients', () => {
  const recipients = [
    { email: 'a@x.com', type: 'client', userId: 'user-client' },
    { email: 'b@x.com', type: 'business', userId: 'user-biz' },
    { email: 'c@x.com', type: 'agent', userId: 'user-agent' },
  ];

  it('returns all recipients when actorUserId is absent', () => {
    expect(excludeActorFromOrderStatusRecipients(recipients, undefined)).toEqual(
      recipients
    );
    expect(excludeActorFromOrderStatusRecipients(recipients, null)).toEqual(
      recipients
    );
    expect(excludeActorFromOrderStatusRecipients(recipients, '')).toEqual(
      recipients
    );
    expect(excludeActorFromOrderStatusRecipients(recipients, '   ')).toEqual(
      recipients
    );
  });

  it('removes the recipient whose userId matches actorUserId', () => {
    expect(
      excludeActorFromOrderStatusRecipients(recipients, 'user-agent')
    ).toEqual([
      { email: 'a@x.com', type: 'client', userId: 'user-client' },
      { email: 'b@x.com', type: 'business', userId: 'user-biz' },
    ]);
  });

  it('keeps recipients without userId when actor is set', () => {
    const mixed = [
      { email: 'a@x.com', type: 'client', userId: 'u1' },
      { email: 'orphan@x.com', type: 'business' },
    ];
    expect(excludeActorFromOrderStatusRecipients(mixed, 'u1')).toEqual([
      { email: 'orphan@x.com', type: 'business' },
    ]);
  });
});

describe('excludeActorFromOrderStatusRecipients keepClient', () => {
  const same = [
    { email: 'a@x.com', type: 'client', userId: 'u-same' },
    { email: 'a@x.com', type: 'business', userId: 'u-same' },
  ];

  it('drops the client when the client user is the actor by default', () => {
    expect(excludeActorFromOrderStatusRecipients(same, 'u-same')).toEqual([]);
  });

  it('keeps the client (only) when keepClient is set', () => {
    expect(
      excludeActorFromOrderStatusRecipients(same, 'u-same', { keepClient: true })
    ).toEqual([{ email: 'a@x.com', type: 'client', userId: 'u-same' }]);
  });

  it('keepClientWhenActor is on for ready_for_pickup and confirmed', () => {
    expect(keepClientWhenActor('ready_for_pickup')).toEqual({ keepClient: true });
    expect(keepClientWhenActor('confirmed')).toEqual({ keepClient: true });
  });

  it('keepClientWhenActor stays off for other statuses', () => {
    for (const status of [
      'pending',
      'preparing',
      'assigned_to_agent',
      'picked_up',
      'delivered',
      'complete',
      'cancelled',
    ]) {
      expect(keepClientWhenActor(status)).toEqual({ keepClient: false });
    }
  });
});
