import { markRoleIntroSeen, pendingRoleIntro, queueRoleIntro, subscribeRoleIntro } from './roleIntroStorage';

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

  it('notifies subscribers when a new role is queued, including while already signed in', () => {
    const heard: string[] = [];
    const stop = subscribeRoleIntro(() => heard.push(pendingRoleIntro() ?? 'none'));
    queueRoleIntro('agent');
    expect(heard).toEqual(['agent']);
    markRoleIntroSeen('agent');
    expect(heard[heard.length - 1]).toBe('none');
    stop();
    queueRoleIntro('client');
    expect(heard.filter((h) => h === 'client')).toEqual([]);
  });

  it('survives bad stored data', () => {
    localStorage.setItem('rendasua.roleIntro.v1', '{not json');
    expect(pendingRoleIntro()).toBeNull();
    queueRoleIntro('client');
    expect(pendingRoleIntro()).toBe('client');
  });
});
