import React, { memo } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Pressable } from 'react-native';
import { Button, Chip, IconButton, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { CatalogBrowseHero } from './CatalogBrowseHero';
import { CatalogCategoryChips } from './CatalogCategoryChips';
import { CatalogTrustLine } from './CatalogTrustLine';
import type { CatalogCategoryTile } from '../../services/catalogExperienceApi';
import { ClientHomeOrdersStrip } from '../client/ClientHomeOrdersStrip';
import { CatalogBrowseActiveFilterChips } from './CatalogBrowseActiveFilterChips';
import type { Order } from '../../types/agent';
import type { CatalogFilterState } from '../../types/catalogFilter';
import type { Theme } from '../../theme';
import type { OrderPrimaryActionId } from '../../utils/orderPhase';
import type { HeroSlideId } from './HeroCarousel/heroSlideConfig';

/** Discovery sort control (#342, flag on only). Replaces the legacy sort chip. */
export interface DiscoverySortControlProps {
  control: 'enabled' | 'disabled' | 'hidden';
  /** Mode name chip; null when the current mode is the default. */
  chipLabel: string | null;
  a11yLabel: string;
  onPress: () => void;
}

export interface BrowseCatalogListHeaderProps {
  discoverySort?: DiscoverySortControlProps;
  /** "Showing results for X" banner (R1). */
  discoveryBanner?: React.ReactNode;
  scrollY: Animated.Value;
  theme: Theme;
  isWideHero: boolean;
  resultsLabel: string;
  total: number;
  homeOrders?: Order[];
  homeOrdersTotalActive?: number;
  onOpenHomeOrder?: (order: Order) => void;
  onHomeOrderCta?: (order: Order, primaryActionId: OrderPrimaryActionId) => void;
  homeOrderCtaBusyId?: string | null;
  onSeeAllHomeOrders?: () => void;
  nearbyAgentsCount?: number;
  onHeroSlidePress?: (slideId: HeroSlideId) => void;
  /** Optional contextual FTUE nudge rendered under the hero. */
  nudgeSlot?: React.ReactNode;
  /** Discovery modules such as the category rail. */
  discoverySlot?: React.ReactNode;
  catalogFilters: CatalogFilterState;
  onClearFilterField: (field: keyof CatalogFilterState) => void;
  onClearAllFilters: () => void;
  onOpenFilterSheet: () => void;
  activeFilterCount: number;
  sortSummaryLabel: string;
  error: string | null;
  itemsLength: number;
  onListRefresh: () => void;
  foodOnly?: boolean;
  /** Nearest restaurants, shown above the dish list. */
  restaurantsCarousel?: React.ReactNode;
  /** Hide dish filters when browsing every restaurant. */
  showDishTools?: boolean;
  restaurantsSlot?: React.ReactNode;
  /**
   * Exports lane: no marketplace hero (logo, kicker, promo carousel, trust strip, agents
   * pill, results chip). Only the active-orders strip and this slot (Sellers carousel) stay.
   */
  exportsLane?: boolean;
  exportsSlot?: React.ReactNode;
  /**
   * Home redesign (Shop lane): no big hero. Category chips, a one-line trust strip and the
   * "Available items" title with sort on its right; Filters moves into the search field.
   */
  compactHome?: boolean;
  compactCategories?: {
    items: CatalogCategoryTile[];
    loading: boolean;
    selected: string;
    onSelect: (name: string) => void;
    onMore?: () => void;
  };
}

export const BrowseCatalogListHeader = memo(function BrowseCatalogListHeader({
  discoverySort,
  discoveryBanner,
  scrollY,
  theme,
  isWideHero,
  resultsLabel,
  total,
  homeOrders,
  homeOrdersTotalActive = 0,
  onOpenHomeOrder,
  onHomeOrderCta,
  homeOrderCtaBusyId = null,
  onSeeAllHomeOrders,
  nearbyAgentsCount = 0,
  onHeroSlidePress,
  nudgeSlot,
  discoverySlot,
  catalogFilters,
  onClearFilterField,
  onClearAllFilters,
  onOpenFilterSheet,
  activeFilterCount,
  sortSummaryLabel,
  error,
  itemsLength,
  onListRefresh,
  foodOnly = false,
  restaurantsCarousel,
  showDishTools = true,
  restaurantsSlot,
  exportsLane = false,
  exportsSlot,
  compactHome = false,
  compactCategories,
}: BrowseCatalogListHeaderProps) {
  const { t } = useTranslation();
  const { colors, typography, spacing } = theme;
  const compact = compactHome && !foodOnly && !exportsLane;

  const openFilters = () => onOpenFilterSheet();
  const sortControl = discoverySort ? (
    discoverySort.control === 'hidden' ? null : (
      <Pressable
        onPress={discoverySort.onPress}
        disabled={discoverySort.control === 'disabled'}
        accessibilityRole="button"
        accessibilityLabel={discoverySort.a11yLabel}
        style={({ pressed }) => [
          styles.sortLink,
          { backgroundColor: colors.primaryTint, opacity: pressed ? 0.75 : 1 },
        ]}
        testID="catalog-compact-sort"
      >
        <MaterialCommunityIcons name="sort-variant" size={16} color={colors.primary.main} />
        <Text numberOfLines={1} style={[styles.sortLinkText, { color: colors.primary.main }]}>
          {discoverySort.chipLabel
            ? `${t('public.items.sortLabel', 'Sort')}: ${discoverySort.chipLabel}`
            : discoverySort.a11yLabel}
        </Text>
      </Pressable>
    )
  ) : (
    <Pressable
      onPress={openFilters}
      accessibilityRole="button"
      accessibilityLabel={sortSummaryLabel}
      style={({ pressed }) => [
        styles.sortLink,
        { backgroundColor: colors.primaryTint, opacity: pressed ? 0.75 : 1 },
      ]}
      testID="catalog-compact-sort"
    >
      <MaterialCommunityIcons name="sort-variant" size={16} color={colors.primary.main} />
      <Text numberOfLines={1} style={[styles.sortLinkText, { color: colors.primary.main }]}>
        {sortSummaryLabel}
      </Text>
    </Pressable>
  );

  return (
    <View style={{ paddingHorizontal: spacing.md, paddingTop: exportsLane ? 0 : spacing.md }}>
      {homeOrders && homeOrders.length > 0 && onOpenHomeOrder ? (
        <ClientHomeOrdersStrip
          orders={homeOrders}
          totalActive={homeOrdersTotalActive}
          onOpenOrder={onOpenHomeOrder}
          onPressCta={onHomeOrderCta}
          ctaBusyOrderId={homeOrderCtaBusyId}
          onSeeAll={onSeeAllHomeOrders}
          compact={compactHome}
        />
      ) : null}

      {compact ? (
        <>
          {compactCategories ? (
            <CatalogCategoryChips
              items={compactCategories.items}
              loading={compactCategories.loading}
              selected={compactCategories.selected}
              onSelect={compactCategories.onSelect}
              onMore={compactCategories.onMore}
            />
          ) : null}
          <CatalogTrustLine nearbyAgentsCount={nearbyAgentsCount} />
        </>
      ) : foodOnly ? (
        // Food: the restaurants feed (restaurantsSlot) carries its own title and count.
        restaurantsCarousel ?? null
      ) : exportsLane ? (
        <View testID="exports-compact-header">{exportsSlot}</View>
      ) : (
        <CatalogBrowseHero
          scrollY={scrollY}
          theme={theme}
          isWideHero={isWideHero}
          resultsLabel={resultsLabel}
          total={total}
          nearbyAgentsCount={nearbyAgentsCount}
          onHeroSlidePress={onHeroSlidePress}
        />
      )}

      {nudgeSlot && !exportsLane && !compact ? (
        <View style={{ marginTop: spacing.md }}>{nudgeSlot}</View>
      ) : null}

      {compact ? null : discoverySlot}

      {showDishTools && compact ? (
        <>
          {discoveryBanner}
          <CatalogBrowseActiveFilterChips
            values={catalogFilters}
            onClearField={onClearFilterField}
            onClearAll={onClearAllFilters}
          />
          <View style={[styles.availRow, { marginTop: spacing.md, marginBottom: spacing.sm }]}>
            <Text
              style={[typography.subtitle1, styles.availTitle, { color: colors.text.primary }]}
              accessibilityRole="header"
            >
              {t('public.items.catalogTitle', 'Available items')}
            </Text>
            {sortControl}
          </View>
          {error && itemsLength === 0 ? (
            <View style={[styles.errorBox, { borderColor: colors.error.light }]}>
              <Text style={[typography.body2, { color: colors.error.main }]}>{error}</Text>
              <Chip icon="refresh" onPress={onListRefresh} style={{ marginTop: spacing.sm }}>
                {t('common.retry', 'Retry')}
              </Chip>
            </View>
          ) : null}
        </>
      ) : showDishTools ? (
        <>
          <View style={[styles.toolbar, { marginTop: spacing.md }]}>
            <Button
              mode={activeFilterCount > 0 ? 'contained' : 'outlined'}
              icon="tune-variant"
              onPress={onOpenFilterSheet}
              buttonColor={activeFilterCount > 0 ? colors.primary.main : undefined}
              textColor={activeFilterCount > 0 ? colors.primary.contrast : undefined}
              contentStyle={styles.filterBtnContent}
              labelStyle={styles.filterBtnLabel}
            >
              {activeFilterCount > 0
                ? `${t('public.items.filters.heading', 'Filters')} (${activeFilterCount})`
                : t('public.items.filters.heading', 'Filters')}
            </Button>
            {discoverySort ? (
              discoverySort.control === 'hidden' ? null : (
                <>
                  <IconButton
                    icon="sort-variant"
                    mode="outlined"
                    size={20}
                    disabled={discoverySort.control === 'disabled'}
                    onPress={discoverySort.onPress}
                    accessibilityLabel={discoverySort.a11yLabel}
                  />
                  {discoverySort.chipLabel ? (
                    <Chip mode="outlined" onPress={discoverySort.onPress} style={styles.sortChip}>
                      {discoverySort.chipLabel}
                    </Chip>
                  ) : null}
                </>
              )
            ) : (
              <Chip
                icon="sort-variant"
                mode="outlined"
                onPress={onOpenFilterSheet}
                style={styles.sortChip}
                elevated
              >
                {sortSummaryLabel}
              </Chip>
            )}
          </View>

          {discoveryBanner}

          <CatalogBrowseActiveFilterChips
            values={catalogFilters}
            onClearField={onClearFilterField}
            onClearAll={onClearAllFilters}
          />

          <Text
            style={[
              typography.subtitle1,
              { color: colors.text.primary, marginTop: spacing.md, marginBottom: spacing.sm },
            ]}
          >
            {foodOnly
              ? t('foods.catalogTitle', 'Available dishes')
              : t('public.items.catalogTitle', 'Available items')}
          </Text>

          {error && itemsLength === 0 ? (
            <View style={[styles.errorBox, { borderColor: colors.error.light }]}>
              <Text style={[typography.body2, { color: colors.error.main }]}>{error}</Text>
              <Chip icon="refresh" onPress={onListRefresh} style={{ marginTop: spacing.sm }}>
                {t('common.retry', 'Retry')}
              </Chip>
            </View>
          ) : null}
        </>
      ) : (
        restaurantsSlot
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  availRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  availTitle: { flexShrink: 1, fontWeight: '700' },
  sortLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderTopLeftRadius: 10,
    borderBottomRightRadius: 10,
    borderTopRightRadius: 4,
    borderBottomLeftRadius: 4,
    maxWidth: '60%',
  },
  sortLinkText: { fontSize: 13, fontWeight: '700' },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  filterBtnContent: {
    height: 36,
    alignItems: 'center',
  },
  filterBtnLabel: {
    marginVertical: 0,
    lineHeight: 20,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  sortChip: {
    alignSelf: 'center',
  },
  errorBox: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 8,
  },
});
