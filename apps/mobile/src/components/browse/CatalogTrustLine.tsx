import { memo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';

/**
 * Compact client Home: the hero trust chips and agents pill become one quiet line
 * under the category chips. The agents count is hidden on phones 400 pt wide or less, where it would wrap onto its own line.
 */
export const CatalogTrustLine = memo(function CatalogTrustLine({
  nearbyAgentsCount = 0,
}: {
  nearbyAgentsCount?: number;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const small = width <= 400;
  const muted = colors.text.secondary;
  const sep = <Text style={[styles.sep, { color: colors.divider }]}>·</Text>;
  return (
    <View style={[styles.line, { marginTop: small ? 10 : 14 }]} testID="catalog-trust-line">
      <View style={styles.item}>
        <MaterialCommunityIcons name="check-circle-outline" size={14} color={colors.primary.main} />
        <Text style={[styles.text, { color: muted }]}>
          {t('public.items.trustStrip.verifiedStores', 'Verified stores')}
        </Text>
      </View>
      {sep}
      <View style={styles.item}>
        <MaterialCommunityIcons name="shield-check-outline" size={14} color={colors.success.main} />
        <Text style={[styles.text, { color: muted }]}>
          {t('public.items.trustStrip.securePayment', 'Secure payment')}
        </Text>
      </View>
      {sep}
      <View style={styles.item}>
        <MaterialCommunityIcons name="lightning-bolt-outline" size={14} color={colors.accent.text} />
        <Text style={[styles.text, { color: muted }]}>
          {t('public.items.trustStrip.localDelivery', 'Local delivery')}
        </Text>
      </View>
      {nearbyAgentsCount > 0 && !small ? (
        <>
          {sep}
          <View style={styles.item}>
            <View style={styles.liveDot} />
            <Text style={[styles.text, { color: muted }]}>
              {t('public.items.agentsNearby', '{{count}} delivery agents near you', {
                count: nearbyAgentsCount,
              })}
            </Text>
          </View>
        </>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 7, rowGap: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  text: { fontSize: 12, fontWeight: '600' },
  sep: { fontSize: 12 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#16A34A' },
});
