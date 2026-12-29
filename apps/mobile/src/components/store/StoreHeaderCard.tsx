import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import { StatusPill } from '../common/StatusPill';
import { StoreDefaultAvatar } from '../illustrations/StoreDefaultAvatar';
import type { CatalogStore } from '../../types/stores';
import { formatStoreTime } from '../../utils/storeHeader';
import { MerchantDelayNote, MerchantPresenceLine } from './MerchantPresenceLine';

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

export interface StoreHeaderCardProps {
  store: CatalogStore | null;
  name: string;
  subtitle: string;
  distanceLabel: string | null;
  openingSoon: boolean;
  /** Extra badges (owner preview). */
  extraBadges?: React.ReactNode;
  favorite?: { saved: boolean; onPress: () => void } | null;
  onShare?: (() => void) | null;
  onInfo?: (() => void) | null;
  /** Owner preview action (Manage items). */
  trailingAction?: React.ReactNode;
}

/** Open-now line: "Open now · Closes 9 PM" / "Closed · Opens Mon 8 AM". Null when hours are unknown. */
export function useStoreOpenLine(store: CatalogStore | null): { open: boolean; text: string; detail: string } | null {
  const { t, i18n } = useTranslation();
  if (!store || store.is_open_now == null) return null;
  const lang = i18n.language ?? 'en';
  const change = store.next_change;
  const time = change ? formatStoreTime(change.local_time, lang) : '';
  if (store.is_open_now) {
    return {
      open: true,
      text: t('stores.header.openNow', 'Open now'),
      detail: change ? t('stores.header.closesAt', 'Closes {{time}}', { time }) : '',
    };
  }
  let detail = '';
  if (change) {
    detail = change.is_today
      ? t('stores.header.opensAt', 'Opens {{time}}', { time })
      : t('stores.header.opensDayAt', 'Opens {{day}} {{time}}', {
          day: t(`stores.days.${change.day}`, change.day),
          time,
        });
  }
  return { open: false, text: t('stores.header.closedNow', 'Closed'), detail };
}

function HeaderButton({
  icon,
  label,
  onPress,
  tone,
  accessibilityLabel,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone: 'neutral' | 'primary' | 'saved';
  accessibilityLabel?: string;
  testID?: string;
}) {
  const { colors, borderRadius } = useTheme();
  const palette =
    tone === 'primary'
      ? { bg: colors.primarySubtle, fg: colors.primary.main, border: colors.primarySubtle }
      : tone === 'saved'
        ? { bg: colors.accent.tint, fg: colors.accent.text, border: colors.accent.main }
        : { bg: colors.surface, fg: colors.text.primary, border: colors.border };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.headerButton,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: borderRadius.full ?? 999,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={17} color={palette.fg} />
      <Text style={[styles.headerButtonLabel, { color: palette.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function FulfillmentChips({ store }: { store: CatalogStore | null }) {
  const { t } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const f = store?.fulfillment;
  if (!f) return null;
  const chips: Array<{ key: string; icon: IconName; label: string }> = [];
  if (f.delivery) chips.push({ key: 'delivery', icon: 'moped-outline', label: t('stores.fulfillment.delivery', 'Delivery') });
  if (f.pickup) chips.push({ key: 'pickup', icon: 'shopping-outline', label: t('stores.fulfillment.pickup', 'Pickup') });
  if (f.eat_in) chips.push({ key: 'eatIn', icon: 'silverware-fork-knife', label: t('stores.fulfillment.eatIn', 'Eat in') });
  if (chips.length === 0) return null;
  return (
    <View style={styles.chipsRow} testID="store-fulfillment-chips">
      {chips.map((c) => (
        <View
          key={c.key}
          style={[
            styles.chip,
            { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: borderRadius.full ?? 999 },
          ]}
        >
          <MaterialCommunityIcons name={c.icon} size={14} color={colors.primary.main} />
          <Text style={[styles.chipLabel, { color: colors.text.primary }]}>{c.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Direction B compact store header: identity, open-now line, Favorite / Share / Info. */
export function StoreHeaderCard({
  store,
  name,
  subtitle,
  distanceLabel,
  openingSoon,
  extraBadges,
  favorite,
  onShare,
  onInfo,
  trailingAction,
}: StoreHeaderCardProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const openLine = useStoreOpenLine(store);
  return (
    <View
      style={[
        shadows.sm,
        styles.card,
        { borderRadius: borderRadius.lg, borderColor: colors.border, backgroundColor: colors.surface, padding: spacing.md },
      ]}
      testID="store-header-card"
    >
      <View style={styles.identityRow}>
        {store?.logo_url ? (
          <Image
            source={{ uri: store.logo_url }}
            style={[styles.logo, { borderColor: colors.border }]}
            resizeMode="contain"
          />
        ) : (
          <StoreDefaultAvatar name={name} size={56} />
        )}
        <View style={styles.identityBody}>
          <Text style={[styles.name, { color: colors.text.primary }]} numberOfLines={2}>
            {name}
          </Text>
          <Text style={[styles.meta, { color: colors.text.secondary }]} numberOfLines={1}>
            {subtitle}
          </Text>
          <View style={styles.badges}>
            {store?.is_verified ? (
              <StatusPill
                compact
                icon="check-decagram"
                label={t('stores.verified', 'Verified')}
                backgroundColor={colors.success.main + '22'}
                textColor={colors.success.main}
              />
            ) : null}
            {openingSoon ? (
              <StatusPill
                compact
                label={t('business.lifecycle.openingSoonBadge', 'Opening Soon')}
                backgroundColor={colors.warning.main + '22'}
                textColor={colors.warning.main}
              />
            ) : null}
            {extraBadges}
          </View>
        </View>
      </View>

      {openLine || distanceLabel ? (
        <View style={[styles.openRow, { marginTop: spacing.sm }]} testID="store-open-line">
          {openLine ? (
            <>
              <MaterialCommunityIcons name="clock-outline" size={14} color={colors.text.secondary} />
              <Text style={[styles.openText, { color: openLine.open ? colors.success.main : colors.error.main }]}>
                {openLine.text}
              </Text>
              {openLine.detail ? (
                <Text style={[styles.meta, { color: colors.text.secondary }]}>{` · ${openLine.detail}`}</Text>
              ) : null}
            </>
          ) : null}
          {distanceLabel ? (
            <Text style={[styles.meta, { color: colors.text.secondary }]}>
              {openLine ? ` · ${distanceLabel}` : distanceLabel}
            </Text>
          ) : null}
        </View>
      ) : null}

      <MerchantPresenceLine presence={store?.presence} style={{ marginTop: spacing.xs }} />
      <MerchantDelayNote source={store} style={{ marginTop: spacing.xs }} />

      {favorite || onShare || onInfo || trailingAction ? (
        <View style={[styles.actions, { marginTop: spacing.md }]}>
          {favorite ? (
            <HeaderButton
              icon={favorite.saved ? 'heart' : 'heart-outline'}
              label={favorite.saved ? t('stores.header.saved', 'Saved') : t('stores.header.favorite', 'Favorite')}
              accessibilityLabel={
                favorite.saved
                  ? t('stores.header.savedA11y', 'Remove this store from your favorites')
                  : t('stores.header.favoriteA11y', 'Add this store to your favorites')
              }
              tone={favorite.saved ? 'saved' : 'neutral'}
              onPress={favorite.onPress}
              testID="store-favorite-button"
            />
          ) : null}
          {onShare ? (
            <HeaderButton icon="share-variant-outline" label={t('stores.header.share', 'Share')} tone="neutral" onPress={onShare} />
          ) : null}
          {onInfo ? (
            <HeaderButton
              icon="information-outline"
              label={t('stores.header.info', 'Info')}
              tone="primary"
              onPress={onInfo}
              testID="store-info-button"
            />
          ) : null}
          {trailingAction}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1 },
  identityRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  identityBody: { flex: 1, minWidth: 0 },
  logo: { width: 56, height: 56, borderRadius: 14, borderWidth: 1, backgroundColor: '#fff' },
  name: { fontFamily: fontFamily.displayBold, fontSize: 18, lineHeight: 23 },
  meta: { fontFamily: fontFamily.regular, fontSize: 12.5 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  openRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  openText: { fontFamily: fontFamily.bold, fontSize: 12.5 },
  actions: { flexDirection: 'row', gap: 8 },
  // Size to content first, share leftover width; keeps FR "Enregistré" fully visible.
  headerButton: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 6,
  },
  headerButtonLabel: { fontFamily: fontFamily.semibold, fontSize: 13 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipLabel: { fontFamily: fontFamily.semibold, fontSize: 12 },
});
