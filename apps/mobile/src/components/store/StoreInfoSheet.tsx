import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import { BottomSheet } from '../common/BottomSheet';
import type { CatalogStore } from '../../types/stores';
import { safeWebsiteHref, websiteDisplayDomain } from '../../utils/businessWebsite';
import { openPickupDirections } from '../../utils/rentals/openPickupDirections';
import {
  formatStoreTime,
  storeAddressText,
  storeDirectionsTarget,
  storeHoursRows,
  storeTelUrl,
  storeTodayDay,
  storeWhatsAppUrl,
} from '../../utils/storeHeader';
import { MerchantPresenceLine, useMerchantPresence } from './MerchantPresenceLine';

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>{title.toUpperCase()}</Text>
      {children}
    </View>
  );
}

function ActionPill({
  icon,
  label,
  onPress,
  filled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  filled?: boolean;
}) {
  const { colors, borderRadius } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        {
          borderRadius: borderRadius.full ?? 999,
          backgroundColor: filled ? colors.primary.main : colors.surface,
          borderColor: filled ? colors.primary.main : colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={16} color={filled ? '#fff' : colors.primary.main} />
      <Text style={[styles.pillLabel, { color: filled ? '#fff' : colors.text.primary }]}>{label}</Text>
    </Pressable>
  );
}

/** Store info sheet: address + directions, contact, weekly hours, ways to get the order. Uses the header payload only. */
export function StoreInfoSheet({
  visible,
  onClose,
  store,
}: {
  visible: boolean;
  onClose: () => void;
  store: CatalogStore | null;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const lang = i18n.language ?? 'en';
  const presence = useMerchantPresence(store?.presence);
  const addressText = storeAddressText(store?.address);
  const directionsTarget = storeDirectionsTarget(store?.address);
  const websiteHref = safeWebsiteHref(store?.website_url);
  const websiteDomain = websiteHref ? websiteDisplayDomain(websiteHref) : null;
  const tel = storeTelUrl(store?.phone);
  const wa = storeWhatsAppUrl(store?.phone);
  const hours = store ? storeHoursRows(store.operating_hours, storeTodayDay(store)) : [];
  const f = store?.fulfillment;
  const ways: Array<{ icon: IconName; label: string }> = [];
  if (f?.delivery) ways.push({ icon: 'moped-outline', label: t('stores.infoSheet.waysDelivery', 'Delivery to your address') });
  if (f?.pickup) ways.push({ icon: 'shopping-outline', label: t('stores.infoSheet.waysPickup', 'Pick it up at the store') });
  if (f?.eat_in) ways.push({ icon: 'silverware-fork-knife', label: t('stores.infoSheet.waysEatIn', 'Eat in: choose a table at checkout') });

  return (
    <BottomSheet visible={visible} onClose={onClose} title={t('stores.infoSheet.title', 'Store info')} snapPoints={['80%']}>
      <View testID="store-info-sheet">
        {addressText ? (
          <Section title={t('stores.infoSheet.address', 'Address')}>
            <View style={styles.row}>
              <MaterialCommunityIcons name="map-marker-outline" size={18} color={colors.primary.main} />
              <Text style={[styles.body, { color: colors.text.primary, flex: 1 }]}>{addressText}</Text>
            </View>
            {directionsTarget ? (
              <View style={styles.actions}>
                <ActionPill
                  icon="navigation-variant-outline"
                  label={t('stores.infoSheet.directions', 'Directions')}
                  filled
                  onPress={() => void openPickupDirections(directionsTarget)}
                />
              </View>
            ) : null}
          </Section>
        ) : null}

        {websiteHref ? (
          <Section title={t('stores.infoSheet.website', 'Website')}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={websiteDomain ?? undefined}
              onPress={() => void Linking.openURL(websiteHref).catch(() => undefined)}
              style={styles.row}
              testID="store-info-website"
            >
              <MaterialCommunityIcons name="web" size={18} color={colors.primary.main} />
              <Text style={[styles.body, styles.websiteLink, { color: colors.primary.main, flex: 1 }]}>{websiteDomain}</Text>
              <MaterialCommunityIcons name="open-in-new" size={16} color={colors.primary.main} />
            </Pressable>
          </Section>
        ) : null}

        {tel || wa ? (
          <Section title={t('stores.infoSheet.contact', 'Contact')}>
            <View style={styles.actions}>
              {tel ? (
                <ActionPill icon="phone-outline" label={t('stores.infoSheet.call', 'Call')} onPress={() => void Linking.openURL(tel).catch(() => undefined)} />
              ) : null}
              {wa ? (
                <ActionPill icon="whatsapp" label={t('stores.infoSheet.whatsapp', 'WhatsApp')} onPress={() => void Linking.openURL(wa).catch(() => undefined)} />
              ) : null}
            </View>
          </Section>
        ) : null}

        {hours.length > 0 ? (
          <Section title={t('stores.infoSheet.hours', 'Opening hours')}>
            {hours.map((row) => {
              const dayLabel = t(`stores.days.${row.day}`, row.day);
              const label = row.isToday ? `${dayLabel} · ${t('stores.infoSheet.today', 'Today')}` : dayLabel;
              const value = row.closed
                ? t('stores.infoSheet.closed', 'Closed')
                : `${formatStoreTime(row.open, lang)} – ${formatStoreTime(row.close, lang)}`;
              const color = row.isToday ? colors.primary.main : colors.text.primary;
              const face = row.isToday ? fontFamily.bold : fontFamily.regular;
              return (
                <View key={row.day} style={styles.hoursRow}>
                  <Text style={[styles.body, { color, fontFamily: face, textTransform: 'capitalize' }]}>{label}</Text>
                  <Text style={[styles.body, { color, fontFamily: face }]}>{value}</Text>
                </View>
              );
            })}
          </Section>
        ) : null}

        {presence ? (
          <Section title={t('merchantPresence.section', 'Seller activity')}>
            <MerchantPresenceLine presence={store?.presence} />
          </Section>
        ) : null}

        {ways.length > 0 ? (
          <Section title={t('stores.infoSheet.waysTitle', 'Ways to get your order')}>
            {ways.map((w) => (
              <View key={w.icon} style={[styles.row, { marginBottom: 6 }]}>
                <MaterialCommunityIcons name={w.icon} size={18} color={colors.primary.main} />
                <Text style={[styles.body, { color: colors.text.primary, flex: 1 }]}>{w.label}</Text>
              </View>
            ))}
          </Section>
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 18 },
  sectionTitle: { fontFamily: fontFamily.bold, fontSize: 11, letterSpacing: 0.5, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  body: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  pill: {
    flex: 1,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
  },
  pillLabel: { fontFamily: fontFamily.semibold, fontSize: 13 },
  websiteLink: { textDecorationLine: 'underline' },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
});
