import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTheme } from '@/contexts/ThemeContext';

/** Width of each side slot. Equal on both sides so the title is truly centered. */
export const LANE_TITLE_SIDE_WIDTH = 88;

type Props = {
  title: string;
  /** Left slot, e.g. the cart or a back button. Always reserves the same width as the right slot. */
  left?: ReactNode;
  /** Right slot, e.g. the lane shortcut (CatalogShortcutButton). */
  shortcut?: ReactNode;
  /** Space below the row, before the search field. */
  bottomGap?: number;
  testID?: string;
};

/**
 * Header row shared by the four Home lanes (Rentals, Exports, Shop, Food): the lane title
 * centered, an optional control on each side, and the lane search directly below it.
 * Both side slots have the same width and the row has a fixed minimum height, so the title
 * stays centered and nothing moves when switching lanes.
 */
export function LaneTitleRow({ title, left, shortcut, bottomGap = 8, testID = 'lane-title-row' }: Props) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { marginBottom: bottomGap }]} testID={testID}>
      <View style={styles.side} testID={`${testID}-left`}>
        {left}
      </View>
      <Text
        variant="titleLarge"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        accessibilityRole="header"
        style={[styles.title, { color: colors.text.primary }]}
        testID={`${testID}-title`}
      >
        {title}
      </Text>
      <View style={[styles.side, styles.sideEnd]} testID={`${testID}-shortcut-slot`}>
        {shortcut}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  side: { width: LANE_TITLE_SIDE_WIDTH, minHeight: 44, justifyContent: 'center', alignItems: 'flex-start' },
  sideEnd: { alignItems: 'flex-end' },
  title: { flex: 1, textAlign: 'center', fontWeight: '700' },
});
