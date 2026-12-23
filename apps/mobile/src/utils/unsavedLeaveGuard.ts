import { Alert } from 'react-native';

let dirty = false;

export function setUnsavedEditorDirty(next: boolean): void {
  dirty = next;
}

export function confirmUnsavedLeave(
  message: string,
  cancelLabel: string,
  leaveLabel: string
): Promise<boolean> {
  if (!dirty) return Promise.resolve(true);
  return new Promise((resolve) => {
    Alert.alert(message, undefined, [
      { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
      { text: leaveLabel, style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}
