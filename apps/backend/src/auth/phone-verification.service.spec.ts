import { HttpException } from '@nestjs/common';
import { PhoneVerificationService } from './phone-verification.service';

const PHONE = '+237677001122';
const USER = 'user-1';

function setup(opts: {
  user?: { phone_number: string | null; phone_number_verified: boolean | null };
  taken?: boolean;
  locked?: boolean;
  verifyFails?: boolean;
  pending?: { userId: string; phone: string } | null;
  missingUser?: boolean;
  testUsersEnabled?: boolean;
  testPhone?: boolean;
} = {}) {
  const user = { id: USER, phone_number: null, phone_number_verified: false, ...opts.user };
  const hasura = {
    executeQuery: jest.fn(async (q: string) =>
      q.includes('PhoneVerifyTaken')
        ? { users: opts.taken ? [{ id: 'other' }] : [] }
        : { users_by_pk: opts.missingUser ? null : user }
    ),
    executeMutation: jest.fn(async (q: string) =>
      String(q).includes('PhoneVerifyMark')
        ? { update_users: { affected_rows: 1 } }
        : { update_users_by_pk: { id: USER, phone_number: PHONE } }
    ),
  };
  const auth0 = {
    startSmsOtp: jest.fn(async () => undefined),
    verifySmsOtp: jest.fn(async () => {
      if (opts.verifyFails) throw new Error('bad code');
      return {};
    }),
    verifyTestUserPhone: jest.fn(),
    isTestUsersEnabled: jest.fn(() => !!opts.testUsersEnabled),
    isTestPhone: jest.fn(() => !!opts.testPhone),
  };
  let failures = 0;
  const lockout = {
    isLockedOut: jest.fn(async () => !!opts.locked || failures >= 5),
    getRemainingLockoutMs: jest.fn(async () => 15 * 60000),
    recordFailure: jest.fn(async () => {
      failures += 0.5; // two keys per failure
    }),
    recordSuccess: jest.fn(async () => undefined),
  };
  const sendLimiter = {
    assertCanSend: jest.fn(async () => undefined),
    recordSend: jest.fn(async () => ({
      codeExpiresAt: '2026-12-11T17:10:00.000Z',
      resendAvailableAt: '2026-12-11T17:01:30.000Z',
    })),
  };
  const pendingStore = new Map<string, any>();
  if (opts.pending !== undefined && opts.pending !== null) {
    pendingStore.set(`add-phone:${USER}`, { channel: 'sms', email: '', ...opts.pending });
  }
  if (opts.pending === undefined) {
    pendingStore.set(`add-phone:${USER}`, { userId: USER, channel: 'sms', email: '', phone: PHONE });
  }
  const pending = {
    save: jest.fn(async (k: string, v: any) => void pendingStore.set(k, v)),
    get: jest.fn(async (k: string) => pendingStore.get(k) ?? null),
    delete: jest.fn(async (k: string) => void pendingStore.delete(k)),
  };
  const service = new PhoneVerificationService(
    hasura as any,
    auth0 as any,
    lockout as any,
    sendLimiter as any,
    pending as any
  );
  return { service, hasura, auth0, lockout, sendLimiter, pending, pendingStore };
}

async function statusOf(p: Promise<unknown>) {
  try {
    await p;
    return 200;
  } catch (e) {
    return e instanceof HttpException ? e.getStatus() : 500;
  }
}

describe('PhoneVerificationService', () => {
  it('start texts a code, records the send and binds it to the user + number', async () => {
    const t = setup({ pending: null });
    const res = await t.service.start(USER, PHONE, '1.2.3.4');
    expect(t.auth0.startSmsOtp).toHaveBeenCalledWith(PHONE);
    expect(t.sendLimiter.assertCanSend).toHaveBeenCalled();
    expect(t.sendLimiter.recordSend).toHaveBeenCalled();
    expect(t.pendingStore.get(`add-phone:${USER}`)).toMatchObject({ userId: USER, phone: PHONE });
    expect(res).toMatchObject({ success: true, alreadyVerified: false });
    expect(res.maskedPhone).not.toContain('677001122');
    expect(t.hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('start never saves the number', async () => {
    const t = setup({ pending: null });
    await t.service.start(USER, PHONE);
    expect(t.hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('start rejects an invalid number without sending', async () => {
    const t = setup();
    expect(await statusOf(t.service.start(USER, '12'))).toBe(400);
    expect(t.auth0.startSmsOtp).not.toHaveBeenCalled();
  });

  it('start refuses a number another account uses (409) without sending', async () => {
    const t = setup({ taken: true });
    expect(await statusOf(t.service.start(USER, PHONE))).toBe(409);
    expect(t.auth0.startSmsOtp).not.toHaveBeenCalled();
  });

  it('start refuses to swap a verified number', async () => {
    const t = setup({ user: { phone_number: '+237699887766', phone_number_verified: true } });
    expect(await statusOf(t.service.start(USER, PHONE))).toBe(400);
    expect(t.auth0.startSmsOtp).not.toHaveBeenCalled();
  });

  it('start is a no-op for the already verified number', async () => {
    const t = setup({ user: { phone_number: PHONE, phone_number_verified: true } });
    const res = await t.service.start(USER, PHONE);
    expect(res.alreadyVerified).toBe(true);
    expect(t.auth0.startSmsOtp).not.toHaveBeenCalled();
  });

  it('start respects the send limiter (cooldown / caps)', async () => {
    const t = setup();
    t.sendLimiter.assertCanSend.mockRejectedValueOnce(new HttpException('slow down', 429));
    expect(await statusOf(t.service.start(USER, PHONE))).toBe(429);
    expect(t.auth0.startSmsOtp).not.toHaveBeenCalled();
  });

  it('start is blocked while locked out', async () => {
    const t = setup({ locked: true });
    expect(await statusOf(t.service.start(USER, PHONE))).toBe(429);
    expect(t.auth0.startSmsOtp).not.toHaveBeenCalled();
  });

  it('confirm with the right code saves the number, then marks it verified', async () => {
    const t = setup();
    const res = await t.service.confirm(USER, PHONE, '1234');
    expect(t.auth0.verifySmsOtp).toHaveBeenCalledWith(PHONE, '1234');
    const writes = t.hasura.executeMutation.mock.calls.map((c) => String(c[0]));
    expect(writes[0]).toContain('phone_number: $phone');
    expect(writes[0]).not.toContain('phone_number_verified');
    expect(writes[1]).toContain('phone_number_verified: true');
    expect(t.hasura.executeMutation).toHaveBeenNthCalledWith(1, expect.any(String), {
      id: USER,
      phone: PHONE,
    });
    expect(t.hasura.executeMutation).toHaveBeenNthCalledWith(2, expect.any(String), {
      id: USER,
      phone: PHONE,
    });
    expect(res.success).toBe(true);
    expect(t.pendingStore.has(`add-phone:${USER}`)).toBe(false);
  });

  it('confirm cannot be replayed once used', async () => {
    const t = setup();
    await t.service.confirm(USER, PHONE, '1234');
    expect(await statusOf(t.service.confirm(USER, PHONE, '1234'))).toBe(400);
    expect(t.hasura.executeMutation).toHaveBeenCalledTimes(2);
  });

  it('confirm without a pending code for that number is refused', async () => {
    const t = setup({ pending: { userId: USER, phone: '+237699887766' } });
    expect(await statusOf(t.service.confirm(USER, PHONE, '1234'))).toBe(400);
    expect(t.auth0.verifySmsOtp).not.toHaveBeenCalled();
  });

  it('a wrong code records a lockout failure and saves nothing', async () => {
    const t = setup({ verifyFails: true });
    expect(await statusOf(t.service.confirm(USER, PHONE, '0000'))).toBe(400);
    expect(t.lockout.recordFailure).toHaveBeenCalled();
    expect(t.hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('the 5th wrong code locks (429) and further tries stay locked', async () => {
    const t = setup({ verifyFails: true });
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) statuses.push(await statusOf(t.service.confirm(USER, PHONE, '0000')));
    expect(statuses.slice(0, 4)).toEqual([400, 400, 400, 400]);
    expect(statuses[4]).toBe(429);
    expect(statuses[5]).toBe(429);
    expect(t.hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('confirm re-checks ownership: a number claimed meanwhile is refused', async () => {
    const t = setup({ taken: true });
    expect(await statusOf(t.service.confirm(USER, PHONE, '1234'))).toBe(409);
    expect(t.hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('a code that is not 4 to 8 digits does not call Auth0 or burn a lockout try', async () => {
    const t = setup();
    for (const code of ['12', '123', '123456789', '12ab', '', '   ', undefined]) {
      expect(await statusOf(t.service.confirm(USER, PHONE, code))).toBe(400);
    }
    expect(t.auth0.verifySmsOtp).not.toHaveBeenCalled();
    expect(t.auth0.verifyTestUserPhone).not.toHaveBeenCalled();
    expect(t.lockout.recordFailure).not.toHaveBeenCalled();
    expect(t.pendingStore.has(`add-phone:${USER}`)).toBe(true);
    expect(t.hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('confirm with no pending code, or a code bound to someone else, does not verify', async () => {
    const missing = setup({ pending: null });
    expect(await statusOf(missing.service.confirm(USER, PHONE, '1234'))).toBe(400);
    expect(missing.auth0.verifySmsOtp).not.toHaveBeenCalled();

    const swapped = setup({ pending: { userId: 'other-user', phone: PHONE } });
    expect(await statusOf(swapped.service.confirm(USER, PHONE, '1234'))).toBe(400);
    expect(swapped.auth0.verifySmsOtp).not.toHaveBeenCalled();
    expect(swapped.hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('trims a padded code and still verifies that code', async () => {
    const t = setup();
    await t.service.confirm(USER, ` ${PHONE} `, ' 1234 ');
    expect(t.auth0.verifySmsOtp).toHaveBeenCalledWith(PHONE, '1234');
  });

  it('accepts an 8-digit code and saves the number', async () => {
    const t = setup();
    await t.service.confirm(USER, PHONE, '12345678');
    expect(t.auth0.verifySmsOtp).toHaveBeenCalledWith(PHONE, '12345678');
    expect(t.hasura.executeMutation).toHaveBeenCalled();
  });

  it('does not save when the account verified a different number before confirm', async () => {
    const t = setup({
      user: { phone_number: '+237699887766', phone_number_verified: true },
    });
    const err = await t.service.confirm(USER, PHONE, '1234').catch((e) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect(err.getStatus()).toBe(400);
    expect(err.getResponse()).toMatchObject({ code: 'PHONE_LOCKED' });
    expect(t.auth0.verifySmsOtp).toHaveBeenCalled();
    expect(t.hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('start returns 401 for an unknown user and does not text', async () => {
    const t = setup({ missingUser: true, pending: null });
    const err = await t.service.start(USER, PHONE).catch((e) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect(err.getStatus()).toBe(401);
    expect(err.getResponse()).toMatchObject({ code: 'USER_NOT_FOUND' });
    expect(t.auth0.startSmsOtp).not.toHaveBeenCalled();
    expect(t.pending.save).not.toHaveBeenCalled();
  });

  it('a blank phone is invalid and is not texted', async () => {
    const t = setup({ pending: null });
    expect(await statusOf(t.service.start(USER, '   '))).toBe(400);
    expect(t.auth0.startSmsOtp).not.toHaveBeenCalled();
  });

  it('a padded copy of the already verified number does not send another code', async () => {
    const t = setup({
      user: { phone_number: ` ${PHONE} `, phone_number_verified: true },
    });
    const res = await t.service.start(USER, PHONE);
    expect(res.alreadyVerified).toBe(true);
    expect(t.auth0.startSmsOtp).not.toHaveBeenCalled();
  });

  it('uses the test-phone bypass only when test users are enabled', async () => {
    const test = setup({ pending: null, testUsersEnabled: true, testPhone: true });
    await test.service.start(USER, PHONE);
    expect(test.auth0.startSmsOtp).not.toHaveBeenCalled();
    expect(test.pendingStore.get(`add-phone:${USER}`)).toMatchObject({ phone: PHONE });
    await test.service.confirm(USER, PHONE, '0000');
    expect(test.auth0.verifyTestUserPhone).toHaveBeenCalledWith(PHONE, '0000');
    expect(test.auth0.verifySmsOtp).not.toHaveBeenCalled();
    expect(test.hasura.executeMutation).toHaveBeenCalled();

    const live = setup({ pending: null, testUsersEnabled: false, testPhone: true });
    await live.service.start(USER, PHONE);
    expect(live.auth0.startSmsOtp).toHaveBeenCalledWith(PHONE);
  });
});
