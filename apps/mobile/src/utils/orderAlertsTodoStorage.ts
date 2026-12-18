import AsyncStorage from '@react-native-async-storage/async-storage';

const ORDER_ALERTS_DONE_KEY = '@RendasuaAgent:actionsNeeded:orderAlertsDone';

export async function isOrderAlertsTodoCompleted(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(ORDER_ALERTS_DONE_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function markOrderAlertsTodoCompleted(): Promise<void> {
  try {
    await AsyncStorage.setItem(ORDER_ALERTS_DONE_KEY, '1');
  } catch {
    // Non-fatal: storage write failure should not block preferences screen.
  }
}

export async function clearOrderAlertsTodoCompleted(): Promise<void> {
  try {
    await AsyncStorage.removeItem(ORDER_ALERTS_DONE_KEY);
  } catch {
    // Ignore storage errors on clear.
  }
}
