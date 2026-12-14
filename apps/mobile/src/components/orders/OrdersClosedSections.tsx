import React from 'react';
import { Pressable, View } from 'react-native';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import type { ClosedOrdersSection } from '../../stores/ClosedOrdersSection';
import type { BusinessOrder, OrdersSummary } from '../../types/business/orders';
import { CLOSED_ORDER_GROUPS, type ClosedOrderGroup } from '../../utils/orderListGrouping';
import { ExpandableSection } from '../common/ExpandableSection';

export interface OrdersClosedSectionsProps {
  sections: Record<ClosedOrderGroup, ClosedOrdersSection>;
  summary: OrdersSummary | null;
  renderOrder: (order: BusinessOrder) => React.ReactNode;
}

/** Load-more button and its failure state, shared by the sections and the Issues list. */
export const ClosedOrdersMore = observer(function ClosedOrdersMore({
  section,
  testID,
}: {
  section: ClosedOrdersSection;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  if (section.loadingMore) {
    return <ActivityIndicator style={{ marginVertical: spacing.sm }} />;
  }
  if (section.error && section.loaded) {
    return (
      <Pressable
        testID={testID ? `${testID}-retry` : undefined}
        accessibilityRole="button"
        onPress={() => void section.loadMore()}
        style={{ paddingVertical: spacing.sm, alignItems: 'center' }}
      >
        <Text style={{ color: colors.error.main }}>
          {t('orders.sections.loadError', 'Could not load more orders. Tap to retry.')}
        </Text>
      </Pressable>
    );
  }
  if (!section.hasMore) return null;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={() => void section.loadMore()}
      style={{ paddingVertical: spacing.sm, alignItems: 'center', minHeight: 44, justifyContent: 'center' }}
    >
      <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '700' }}>
        {t('orders.sections.loadMore', 'Load more')}
      </Text>
    </Pressable>
  );
});

const TITLE_KEYS: Record<ClosedOrderGroup, [string, string]> = {
  completed: ['orders.sections.completedOrders', 'Completed orders'],
  cancelled: ['orders.sections.cancelledOrders', 'Cancelled orders'],
  failed: ['orders.sections.failedOrders', 'Failed orders'],
};

const ClosedSection = observer(function ClosedSection({
  group,
  section,
  count,
  renderOrder,
}: {
  group: ClosedOrderGroup;
  section: ClosedOrdersSection;
  count: number;
  renderOrder: (order: BusinessOrder) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const [titleKey, titleDefault] = TITLE_KEYS[group];
  return (
    <ExpandableSection
      testID={`orders-section-${group}`}
      title={t(titleKey, titleDefault)}
      count={count}
      expanded={section.isOpen}
      onToggle={section.toggle}
    >
      <View style={{ gap: spacing.sm }}>
        {section.loading && section.items.length === 0 ? (
          <ActivityIndicator style={{ marginVertical: spacing.md }} />
        ) : null}
        {section.error && !section.loaded ? (
          <Pressable
            accessibilityRole="button"
            onPress={section.retry}
            style={{ paddingVertical: spacing.sm, alignItems: 'center' }}
          >
            <Text style={{ color: colors.error.main }}>
              {t('orders.sections.loadError', 'Could not load more orders. Tap to retry.')}
            </Text>
          </Pressable>
        ) : null}
        {section.items.map((order) => (
          <View key={order.id}>{renderOrder(order)}</View>
        ))}
        <ClosedOrdersMore section={section} testID={`orders-section-${group}-more`} />
      </View>
    </ExpandableSection>
  );
});

/**
 * Collapsed Completed / Cancelled / Failed blocks under the active orders. The
 * header count comes from the summary; the rows load only when a block opens.
 */
export const OrdersClosedSections = observer(function OrdersClosedSections({
  sections,
  summary,
  renderOrder,
}: OrdersClosedSectionsProps) {
  const { spacing } = useTheme();
  if (!summary) return null;
  const visible = CLOSED_ORDER_GROUPS.filter((group) => summary[group] > 0);
  if (visible.length === 0) return null;
  return (
    <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
      {visible.map((group) => (
        <ClosedSection
          key={group}
          group={group}
          section={sections[group]}
          count={summary[group]}
          renderOrder={renderOrder}
        />
      ))}
    </View>
  );
});
