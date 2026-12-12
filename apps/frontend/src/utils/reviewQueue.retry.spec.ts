import { pickRetryableFailure } from './reviewQueue';

describe('pickRetryableFailure', () => {
  const rembg = { id: 'r', kind: 'rembg' as const };
  const ai = { id: 'a', kind: 'ai' as const };
  const unknown = { id: 'u' };

  it('retries the first failed photo when background removal is on', () => {
    expect(pickRetryableFailure([rembg, ai], true)?.id).toBe('r');
  });

  it('skips a failed background-removal photo while the option is off', () => {
    expect(pickRetryableFailure([rembg, ai], false)?.id).toBe('a');
    expect(pickRetryableFailure([rembg, unknown], false)?.id).toBe('u');
  });

  it('has nothing to retry when only background removal failed and it is off', () => {
    expect(pickRetryableFailure([rembg], false)).toBeUndefined();
    expect(pickRetryableFailure([], false)).toBeUndefined();
  });
});
