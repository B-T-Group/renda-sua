import { Pressable, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';

export function CatalogShortcutButton({
  label,
  icon,
  onPress,
  testID,
  badge,
  badgeTestID,
  accessibilityLabel,
}: {
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  onPress: () => void;
  testID: string;
  /** Small count shown on the icon, e.g. things to do. */
  badge?: string | null;
  badgeTestID?: string;
  /** Defaults to the visible label. */
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      testID={testID}
      style={styles.hit}
    >
      <View>
        <MaterialCommunityIcons name={icon} size={22} color={colors.primary.main} />
        {badge ? (
          <View
            testID={badgeTestID}
            style={[styles.badge, { backgroundColor: colors.primary.main, borderColor: colors.pageBackground }]}
          >
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : null}
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.65}
        style={[styles.caption, { color: colors.primary.main }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { minWidth: 44, minHeight: 44, maxWidth: 88, alignItems: 'center', justifyContent: 'center' },
  caption: { fontSize: 10, fontWeight: '600', lineHeight: 12, maxWidth: 84, textAlign: 'center' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#ffffff', fontSize: 9, fontWeight: '800', lineHeight: 11 },
});
