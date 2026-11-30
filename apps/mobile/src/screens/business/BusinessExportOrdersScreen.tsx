import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../../contexts/ThemeContext';
import { ExportOrderListCard } from '../../components/exportOrders/ExportOrderListCard';
import { ExportOrderIllustration } from '../../components/illustrations/ExportOrderIllustration';
import { fetchBusinessExportOrders, type ExportOrderRow } from '../../services/exportOrdersApi';
import type { BusinessRootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

export default function BusinessExportOrdersScreen() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const navigation = useNavigation<Nav>();
  const [rows, setRows] = useState<ExportOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows((await fetchBusinessExportOrders(1, 50))?.items ?? []);
    } catch {
      setError(t('exportOrders.loadError', 'Could not load your export orders'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  if (loading && rows.length === 0) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <FlatList
      contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}
      data={rows}
      keyExtractor={(row) => row.id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      ListHeaderComponent={
        <View style={{ marginBottom: spacing.sm, gap: spacing.xxs }}>
          <Text variant="headlineSmall">{t('exportOrders.manage.sellerTitle')}</Text>
          <Text style={{ color: colors.text.secondary }}>{t('exportOrders.manage.sellerHint')}</Text>
        </View>
      }
      ListEmptyComponent={
        <View style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl }}>
          <ExportOrderIllustration label={t('exportOrders.manage.sellerTitle')} />
          <Text style={{ color: colors.text.secondary, textAlign: 'center' }}>
            {error || t('exportOrders.empty', 'No export orders yet.')}
          </Text>
          {error ? (
            <Button mode="outlined" onPress={() => void load()}>
              {t('common.retry', 'Retry')}
            </Button>
          ) : null}
        </View>
      }
      renderItem={({ item }) => (
        <ExportOrderListCard
          order={item}
          sellerView
          onPress={() => navigation.navigate('BusinessExportOrderDetail', { orderId: item.id })}
        />
      )}
    />
  );
}
