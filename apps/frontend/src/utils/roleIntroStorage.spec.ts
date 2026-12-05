import { markRoleIntroSeen, pendingRoleIntro, queueRoleIntro } from './roleIntroStorage';

describe('roleIntroStorage', () => {
  beforeEach(() => localStorage.clear());

  it('shows nothing until a new account queues its role', () => {
    expect(pendingRoleIntro()).toBeNull();
    queueRoleIntro('agent');
    expect(pendingRoleIntro()).toBe('agent');
  });

  it('shows each role once', () => {
    queueRoleIntro('business');
    markRoleIntroSeen('business');
    expect(pendingRoleIntro()).toBeNull();
    queueRoleIntro('business');
    expect(pendingRoleIntro()).toBeNull();
    queueRoleIntro('client');
    expect(pendingRoleIntro()).toBe('client');
  });

  it('survives bad stored data', () => {
    localStorage.setItem('rendasua.roleIntro.v1', '{not json');
    expect(pendingRoleIntro()).toBeNull();
    queueRoleIntro('client');
    expect(pendingRoleIntro()).toBe('client');
  });
});
