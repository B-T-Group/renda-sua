import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import { shadows } from '../../theme/shadows';

export interface MenuQuickTile {
  key: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  onPress: () => void;
}

/** Row of shortcut tiles under the profile card on persona menus. */
export function MenuQuickTiles({ tiles }: { tiles: MenuQuickTile[] }) {
  const { colors, spacing, swiftRadius } = useTheme();
  if (tiles.length === 0) return null;
  return (
    <View style={[styles.row, { gap: spacing.sm, marginBottom: spacing.md }]}>
      {tiles.map((tile) => (
        <Pressable
          key={tile.key}
          onPress={tile.onPress}
          accessibilityRole="button"
          accessibilityLabel={tile.label}
          testID={`menu-quick-tile-${tile.key}`}
          style={({ pressed }) => [
            styles.tile,
            shadows.sm,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              ...swiftRadius.card,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.iconWrap,
              { backgroundColor: colors.primaryTint, borderRadius: 20 },
            ]}
          >
            <MaterialCommunityIcons name={tile.icon} size={22} color={colors.primary.main} />
          </View>
          <Text
            variant="labelMedium"
            numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}
            style={[styles.label, { color: colors.text.primary }]}
          >
            {tile.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch' },
  tile: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingVertical: 12,
    paddingHorizontal: 2,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  iconWrap: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontWeight: '600', textAlign: 'center', fontSize: 12 },
});
