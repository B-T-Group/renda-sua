import { useCallback, useRef, useState, type RefObject } from 'react';
import { Platform, type View } from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Default ScrollView props that keep focused inputs visible when the keyboard opens. */
export const keyboardAwareScrollProps = {
  keyboardShouldPersistTaps: 'handled' as const,
  automaticallyAdjustKeyboardInsets: true,
  keyboardDismissMode: 'on-drag' as const,
};

/**
 * Offset for KeyboardAvoidingView — stack header + top safe area + optional extras
 * (floating dev menu, tab bar overlap, etc.).
 */
export function useKeyboardVerticalOffset(extra = 0): number {
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  if (Platform.OS === 'ios') {
    return headerHeight + insets.top + extra;
  }
  return extra;
}

type MeasuredKeyboardOffset = {
  offset: number;
  rootRef: RefObject<View | null>;
  onRootLayout: () => void;
};

/**
 * KeyboardAvoidingView offset from the view's real window Y.
 * Needed when chrome sits above the stack (e.g. agent status bar) and
 * SafeAreaInsetsContext zeros top — headerHeight alone under-avoids.
 */
export function useMeasuredKeyboardOffset(extra = 0): MeasuredKeyboardOffset {
  const headerHeight = useHeaderHeight();
  const rootRef = useRef<View>(null);
  const [measured, setMeasured] = useState<number | null>(null);

  const onRootLayout = useCallback(() => {
    rootRef.current?.measureInWindow((_x, y) => {
      if (typeof y === 'number' && y >= 0) setMeasured(Math.round(y));
    });
  }, []);

  const base = measured ?? headerHeight;
  const offset = Platform.OS === 'ios' ? base + extra : extra;
  return { offset, rootRef, onRootLayout };
}
