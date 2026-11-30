import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { ActivityIndicator, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { useTheme } from '../../contexts/ThemeContext';
import { ExportOrderProgress } from '../../components/exportOrders/ExportOrderProgress';
import { ExportOrderHero } from '../../components/exportOrders/ExportOrderSummaryCards';
import {
  ExportOrderManagePanel,
  ExportOrderManageSummary,
} from '../../components/exportOrders/ExportOrderManagePanel';
import {
  fetchBusinessExportOrder,
  postBusinessExportAction,
  type BusinessExportAction,
  type ExportOrderDetail,
} from '../../services/exportOrdersApi';
import type { BusinessRootStackParamList } from '../../navigation/types';

type Params = { BusinessExportOrderDetail: BusinessRootStackParamList['BusinessExportOrderDetail'] };

export default function BusinessExportOrderDetailScreen() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { orderId } = useRoute<RouteProp<Params, 'BusinessExportOrderDetail'>>().params;
  const [order, setOrder] = useState<ExportOrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setOrder(await fetchBusinessExportOrder(orderId));
      setError(null);
    } catch {
      setError(t('exportOrders.loadError', 'Could not load your export orders'));
    } finally {
      setLoading(false);
    }
  }, [orderId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = useCallback(
    (action: BusinessExportAction, body?: Record<string, unknown>) =>
      postBusinessExportAction(orderId, action, body),
    [orderId]
  );

  if (loading) {
    return <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary.main} />;
  }
  if (!order) {
    return <Text style={{ padding: spacing.md, color: colors.text.secondary }}>{error}</Text>;
  }

  return (
    <ScrollView
      contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}
    >
      <ExportOrderHero order={order} sellerView />
      <ExportOrderManagePanel key={order.status} order={order} act={act} onChanged={load} />
      <ExportOrderManageSummary order={order} />
      <ExportOrderProgress status={order.status} />
    </ScrollView>
  );
}
