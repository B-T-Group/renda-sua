import { describe, expect, it } from 'vitest';
import { isInlineHomeCtaAction } from './clientHomeCta';

describe('isInlineHomeCtaAction', () => {
  it('finishes confirm receipt from the Home card', () => {
    expect(isInlineHomeCtaAction('confirm_receipt')).toBe(true);
  });

  it('opens the order for Complete order, so the slide is never skipped', () => {
    expect(isInlineHomeCtaAction('complete')).toBe(false);
  });

  it('opens the order for every other action', () => {
    for (const id of ['pay', 'send_pin', 'rate', 'none'] as const) {
      expect(isInlineHomeCtaAction(id)).toBe(false);
    }
  });
});
