import { describe, expect, it, vi } from 'vitest';
import {
  isRoleIntroPersona,
  navigateAfterPersonaEnrolled,
} from './navigateAfterPersonaEnrolled';

describe('navigateAfterPersonaEnrolled', () => {
  it('recognises the three roles that have intro slides', () => {
    expect(isRoleIntroPersona('agent')).toBe(true);
    expect(isRoleIntroPersona('business')).toBe(true);
    expect(isRoleIntroPersona('client')).toBe(true);
  });

  it('opens the intro when this role has not been seen on the device', () => {
    const replace = vi.fn();
    navigateAfterPersonaEnrolled({ replace }, 'agent', () => true);
    expect(replace).toHaveBeenCalledWith('EnrollPersonaRoleIntro', { targetPersona: 'agent' });
  });

  it('skips the intro when this role was already seen, and still reaches success', () => {
    const replace = vi.fn();
    navigateAfterPersonaEnrolled({ replace }, 'business', () => false);
    expect(replace).toHaveBeenCalledWith('EnrollPersonaSuccess', { targetPersona: 'business' });
  });
});
