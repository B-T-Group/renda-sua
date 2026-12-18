const ORDER_ALERTS_DONE_KEY = 'rendasua:actionsNeeded:orderAlertsDone';

export function isOrderAlertsTodoCompleted(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(ORDER_ALERTS_DONE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOrderAlertsTodoCompleted(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ORDER_ALERTS_DONE_KEY, '1');
    }
  } catch {
    // Non-fatal: storage write failure should not block preferences page.
  }
}

export function clearOrderAlertsTodoCompleted(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(ORDER_ALERTS_DONE_KEY);
    }
  } catch {
    // Ignore storage errors on clear.
  }
}
