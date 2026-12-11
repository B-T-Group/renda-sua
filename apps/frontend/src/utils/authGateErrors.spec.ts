import {
  mapPasswordLoginError,
  parseLockoutFromError,
} from './authGateErrors';

const t = (key: string, def: string, opts?: Record<string, unknown>) => {
  if (opts?.minutes) return def.replace('{{minutes}}', String(opts.minutes));
  return def;
};

describe('authGateErrors', () => {
  it('maps wrong password to neutral copy', () => {
    const msg = mapPasswordLoginError({ response: { status: 401 } }, t);
    expect(msg).toBe("That email or password isn't right.");
  });

  it('parses lockout from 429 with retry-after', () => {
    const lockout = parseLockoutFromError({
      response: { status: 429, headers: { 'retry-after': '120' } },
    });
    expect(lockout?.remainingMs).toBe(120_000);
  });
});

describe('mapKnownAuthMessage never shows raw server text', () => {
  const t = (_k: string, d: string) => d;
  const { mapKnownAuthMessage: map } = jest.requireActual('./authGateErrors');
  it.each([
    ['Unsupported country code for phone normalization: US', 'Please enter a valid phone number for the selected country.'],
    ['Invalid or expired code', 'That code did not work. Please try again.'],
    ['Some internal stack message', 'Something went wrong. Please try again.'],
  ])('%s', (error, expected) => {
    expect(map({ error }, t)).toBe(expected);
  });
});
