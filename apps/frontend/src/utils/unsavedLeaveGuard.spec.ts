import { confirmUnsavedLeave, setUnsavedLeaveGuard } from './unsavedLeaveGuard';

describe('unsavedLeaveGuard', () => {
  afterEach(() => {
    setUnsavedLeaveGuard(null);
  });

  it('allows leave when no editor is dirty', () => {
    expect(confirmUnsavedLeave()).toBe(true);
  });

  it('asks the active editor and stays when the owner cancels', () => {
    setUnsavedLeaveGuard(() => false);
    expect(confirmUnsavedLeave()).toBe(false);
  });

  it('clears the guard so a later navigation is not blocked by a closed editor', () => {
    setUnsavedLeaveGuard(() => false);
    setUnsavedLeaveGuard(null);
    expect(confirmUnsavedLeave()).toBe(true);
  });
});
