import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import { usePermissions } from '../../hooks/usePermissions';
import { useProfileMe } from '../../hooks/useProfileMe';
import { fetchAdminBusinesses } from '../../services/adminBusinessesApi';
import type { AdminBusinessListItem } from '../../types/adminBusinesses';
import type { BusinessRootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<BusinessRootStackParamList, 'AdminBoostBusinessPicker'>;

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 350;

/**
 * Superuser: pick the business to boost. One GET /admin/businesses page (20) on open, then one
 * per debounced search; a newer search cancels the older result. Tapping a business opens its boosts.
 */
export default function AdminBoostBusinessPickerScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const { me, loading: profileLoading } = useProfileMe();
  const { isSuperuser } = usePermissions(me);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<AdminBusinessListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (profileLoading || !isSuperuser) return;
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    fetchAdminBusinesses({ page: 1, limit: PAGE_SIZE, search: query || undefined })
      .then((res) => {
        if (mine === seq.current) setItems(res.items);
      })
      .catch((e: unknown) => {
        if (mine !== seq.current) return;
        setItems([]);
        setError(e instanceof Error && e.message ? e.message : t('business.boosts.error', 'Something went wrong. Please try again.'));
      })
      .finally(() => {
        if (mine === seq.current) setLoading(false);
      });
  }, [query, profileLoading, isSuperuser, t]);

  const open = useCallback(
    (b: AdminBusinessListItem) => navigation.navigate('BusinessBoosts', { businessId: b.id, businessName: b.name }),
    [navigation]
  );

  if (!profileLoading && !isSuperuser) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground, padding: spacing.lg }]}>
        <Text style={{ color: colors.text.primary, textAlign: 'center' }}>{t('admin.businesses.accessDenied', 'Access denied')}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <Text style={{ color: colors.text.secondary }}>
          {t('admin.boostBusiness.pickerHint', 'Choose the business you want to boost.')}
        </Text>
        <TextInput
          testID="boost-business-search"
          value={search}
          onChangeText={setSearch}
          placeholder={t('admin.boostBusiness.searchPlaceholder', 'Search businesses by name')}
          placeholderTextColor={colors.text.secondary}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel={t('admin.boostBusiness.searchPlaceholder', 'Search businesses by name')}
          style={[
            styles.input,
            { borderColor: colors.divider, borderRadius: borderRadius.md, color: colors.text.primary, backgroundColor: colors.surface, paddingHorizontal: spacing.md },
          ]}
        />
      </View>
      {loading || profileLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.lg }} />
      ) : (
        <FlatList
          testID="boost-business-list"
          data={items}
          keyExtractor={(b) => b.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm }}
          ListEmptyComponent={
            <Text style={{ color: colors.text.secondary, textAlign: 'center', marginTop: spacing.lg }}>
              {error || t('admin.boostBusiness.empty', 'No businesses found.')}
            </Text>
          }
          renderItem={({ item }) => {
            const owner = [item.user?.first_name, item.user?.last_name].filter(Boolean).join(' ');
            return (
              <Pressable
                testID={'boost-business-' + item.id}
                accessibilityRole="button"
                accessibilityLabel={item.name}
                onPress={() => open(item)}
                style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.divider, borderRadius: borderRadius.lg }]}
              >
                <View style={[styles.icon, { backgroundColor: colors.primaryTint, borderRadius: borderRadius.md }]}>
                  <MaterialCommunityIcons name="storefront-outline" size={22} color={colors.primary.main} />
                </View>
                <View style={styles.rowText}>
                  <Text style={{ color: colors.text.primary, fontFamily: fontFamily.semibold, fontSize: 15 }} numberOfLines={1}>
                    {item.name}
                  </Text>
                  {owner ? (
                    <Text style={{ color: colors.text.secondary, fontSize: 12 }} numberOfLines={1}>
                      {owner}
                    </Text>
                  ) : null}
                </View>
                <MaterialCommunityIcons name="chevron-right" size={24} color={colors.text.secondary} />
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  input: { borderWidth: 1, paddingVertical: 10, fontSize: 15 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, padding: 12 },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
});
