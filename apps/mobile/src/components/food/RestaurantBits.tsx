import { useState } from 'react';
import { Image, StyleSheet, Text as RNText, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import { formatStoreTime } from '../../utils/storeHeader';
import { restaurantInitials } from '../../utils/restaurants';
import type { RestaurantOrderMode, RestaurantRow } from '../../types/restaurants';

const LOGO_TONES = ['#B45309', '#0A4FB5', '#0F766E', '#7A5200', '#B91C1C', '#1E3A8A'];

function toneFor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return LOGO_TONES[h % LOGO_TONES.length];
}

/** Restaurant logo, or its initials on a warm tile when there is no logo. */
export function RestaurantLogo({
  name,
  logoUrl,
  size = 48,
}: {
  name: string;
  logoUrl: string | null;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const radius = Math.round(size * 0.24);
  const frame = {
    width: size,
    height: size,
    borderRadius: radius,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  };
  if (logoUrl && !failed) {
    return (
      <View style={[frame, styles.logoFrame]}>
        <Image
          source={{ uri: logoUrl }}
          style={{ width: '100%', height: '100%', borderRadius: radius - 3 }}
          resizeMode="cover"
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      </View>
    );
  }
  return (
    <View style={[frame, styles.logoFrame, { backgroundColor: toneFor(name) }]}>
      <RNText
        style={{ color: '#FFFFFF', fontFamily: fontFamily.displayBold, fontSize: size * 0.36 }}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {restaurantInitials(name)}
      </RNText>
    </View>
  );
}

/** "Open · Closes 10 PM" / "Closed · Opens 11 AM" for a restaurant, or null when hours are unknown. */
export function useRestaurantOpenLine(
  row: Pick<RestaurantRow, 'is_open_now' | 'next_change'> | null
): { open: boolean; label: string; detail: string } | null {
  const { t, i18n } = useTranslation();
  if (!row || row.is_open_now == null) return null;
  const lang = i18n.language ?? 'en';
  const change = row.next_change;
  const time = change ? formatStoreTime(change.local_time, lang) : '';
  if (row.is_open_now) {
    return {
      open: true,
      label: t('restaurants.open', 'Open'),
      detail: change ? t('restaurants.closesAt', 'Closes {{time}}', { time }) : '',
    };
  }
  let detail = '';
  if (change) {
    detail = change.is_today
      ? t('restaurants.opensAt', 'Opens {{time}}', { time })
      : t('restaurants.opensDayAt', 'Opens {{day}} {{time}}', {
          day: t(`stores.days.${change.day}`, change.day),
          time,
        });
  }
  return { open: false, label: t('restaurants.closed', 'Closed'), detail };
}

/** White pill with a green or grey dot: "● Open · Closes 10 PM". */
export function OpenStatusPill({ row }: { row: Pick<RestaurantRow, 'is_open_now' | 'next_change'> }) {
  const { colors } = useTheme();
  const line = useRestaurantOpenLine(row);
  if (!line) return null;
  const text = [line.label, line.detail].filter(Boolean).join(' · ');
  return (
    <View style={[styles.pill, { backgroundColor: '#FFFFFF' }]} testID="restaurant-open-pill">
      <View
        style={[
          styles.dot,
          { backgroundColor: line.open ? colors.cta.light : colors.text.muted },
        ]}
      />
      <Text style={[styles.pillText, { color: colors.text.primary }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

export function modeLabel(t: (k: string, d: string) => string, mode: RestaurantOrderMode): string {
  if (mode === 'pickup') return t('restaurants.modes.pickup', 'Pickup');
  if (mode === 'eat_in') return t('restaurants.modes.eatIn', 'Eat in');
  return t('restaurants.modes.delivery', 'Delivery');
}

const MODE_ICON: Record<RestaurantOrderMode, keyof typeof MaterialCommunityIcons.glyphMap> = {
  delivery: 'moped-outline',
  pickup: 'shopping-outline',
  eat_in: 'silverware-fork-knife',
};

/** Small blue chips: Delivery · Pickup · Eat in (only what the restaurant offers). */
export function ModeChips({ modes }: { modes: RestaurantOrderMode[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (modes.length === 0) return null;
  return (
    <View style={styles.chips} testID="restaurant-mode-chips">
      {modes.map((m) => (
        <View key={m} style={[styles.chip, { backgroundColor: colors.primaryTint }]}>
          <MaterialCommunityIcons name={MODE_ICON[m]} size={13} color={colors.primary.main} />
          <Text style={[styles.chipText, { color: colors.primary.main }]}>{modeLabel(t, m)}</Text>
        </View>
      ))}
    </View>
  );
}

export function modeIcon(mode: RestaurantOrderMode) {
  return MODE_ICON[mode];
}

const styles = StyleSheet.create({
  logoFrame: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    maxWidth: 260,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  pillText: { fontFamily: fontFamily.semibold, fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  chipText: { fontFamily: fontFamily.semibold, fontSize: 12 },
});
