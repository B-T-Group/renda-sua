import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Icon, Text } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';

type Tile = {
  icon: React.ComponentProps<typeof Icon>['source'];
  labelKey: string;
  labelDefault: string;
};

/** Empty photo step: three short visual cues, icon + 1–2 words, no paragraphs. */
const TILES: Tile[] = [
  {
    icon: 'image-outline',
    labelKey: 'business.onboarding.firstSale.upload.tiles.front',
    labelDefault: 'Front',
  },
  {
    icon: 'cube-outline',
    labelKey: 'business.onboarding.firstSale.upload.tiles.side',
    labelDefault: 'Side',
  },
  {
    icon: 'white-balance-sunny',
    labelKey: 'business.onboarding.firstSale.upload.tiles.light',
    labelDefault: 'Good light',
  },
];

type Props = {
  compact?: boolean;
};

export function PhotoAngleGuidelines({ compact = false }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();

  if (compact) {
    return (
      <View
        style={[
          styles.compact,
          {
            backgroundColor: colors.primaryTint,
            borderRadius: borderRadius.md,
            padding: spacing.sm,
            marginBottom: spacing.md,
          },
        ]}
      >
        <Icon source="lightbulb-on-outline" size={18} color={colors.primary.main} />
        <Text
          variant="bodySmall"
          style={{ color: colors.text.primary, flex: 1, minWidth: 0, marginLeft: spacing.sm }}
        >
          {t(
            'business.onboarding.firstSale.upload.tips.compact',
            'Tip: front, side, and back shots help buyers trust your listing.'
          )}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.tiles, { gap: spacing.sm, marginTop: spacing.sm, marginBottom: spacing.lg }]}>
      {TILES.map((tile) => {
        const label = t(tile.labelKey, tile.labelDefault);
        return (
          <View
            key={tile.labelKey}
            accessible
            accessibilityLabel={label}
            style={[
              styles.tile,
              shadows.sm,
              {
                backgroundColor: colors.surface,
                borderColor: colors.divider,
                borderRadius: borderRadius.card,
                paddingVertical: spacing.md,
                paddingHorizontal: spacing.xs,
              },
            ]}
          >
            <Icon source={tile.icon} size={32} color={colors.primary.main} />
            <Text
              variant="labelLarge"
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.tileLabel, { color: colors.text.primary }]}
            >
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row' },
  tile: {
    flex: 1,
    minWidth: 0,
    minHeight: 104,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  tileLabel: { fontWeight: '600', textAlign: 'center' },
  compact: { flexDirection: 'row', alignItems: 'center' },
});
