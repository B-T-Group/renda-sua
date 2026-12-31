import React from 'react';
import { LocationTypeChip } from './BusinessLocationSelector';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { StatusPill } from '../../common/StatusPill';
import type { BusinessLocation } from '../../../types/business/locations';
import {
  locationInitials,
  shortLocationAddress,
} from '../../../utils/locationHub';
import { spacing } from '../../../theme/spacing';

export function LocationListRow({
  location,
  selected = false,
  onPress,
}: {
  location: BusinessLocation;
  selected?: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors, borderRadius, shadows } = useTheme();
  const address = shortLocationAddress(location.address);
  const visible = location.is_active;
  return (
    <Pressable
      testID={`location-row-${location.id}`}
      accessibilityRole="button"
      accessibilityLabel={location.name}
      onPress={onPress}
      style={[
        styles.row,
        shadows.sm,
        {
          backgroundColor: selected ? colors.primary.hover : colors.surface,
          borderColor: selected ? colors.primary.main : colors.divider,
          borderRadius: borderRadius.md,
        },
      ]}
    >
      {location.logo_url ? (
        <Image source={{ uri: location.logo_url }} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, { backgroundColor: colors.primaryTint }]}>
          <Text style={{ fontWeight: '700', color: colors.primary.main }}>
            {locationInitials(location.name)}
          </Text>
        </View>
      )}
      <View style={styles.body}>
        <View style={styles.nameRow}>
          <Text variant="titleSmall" numberOfLines={1} style={{ flexShrink: 1, color: colors.text.primary }}>
            {location.name}
          </Text>
          <LocationTypeChip isRestaurant={location.is_restaurant} />
          {location.is_primary ? (
            <StatusPill
              compact
              label={t('business.locations.primary', 'Primary')}
              backgroundColor={colors.primaryTint}
              textColor={colors.primary.main}
            />
          ) : null}
        </View>
        {address ? (
          <Text variant="bodySmall" numberOfLines={1} style={{ color: colors.text.secondary }}>
            {address}
          </Text>
        ) : null}
        <Text
          variant="bodySmall"
          style={{ color: visible ? colors.success.dark : colors.text.secondary }}
        >
          {visible
            ? t('business.locations.hub.visible', 'Visible')
            : t('business.locations.hub.hidden', 'Hidden')}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.text.secondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    minHeight: 72,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, minWidth: 0, gap: 2 },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
});
