import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Button, Checkbox, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../contexts/ThemeContext';
import { useSellerCommissionRate } from '../../../hooks/business/useSellerCommissionRate';
import { fontFamily } from '../../../theme/fonts';
import type {
  UrlImportCandidate,
  UrlImportSession,
} from '../../../types/business/urlImport';
import { earnMoney } from '../../../utils/agentHomeMode';
import {
  computePriceEntryBreakdown,
  normalizeCommissionPricingMode,
  type CommissionPricingMode,
} from '../../../utils/buyerPrice';
import {
  extractHostname,
  getSelectableCandidateIds,
  isCandidateSelectable,
} from '../../../utils/urlImport';
import { UrlImportPreviewImage } from './UrlImportPreviewImage';

export interface UrlImportSelectStepProps {
  session: UrlImportSession;
  selectedIds: string[];
  pricingMode: CommissionPricingMode;
  authHeaders: Record<string, string> | null;
  submitting: boolean;
  enriching?: boolean;
  onToggleCandidate: (candidateId: string) => void;
  onToggleSelectAll: () => void;
  onChangeLink: () => void;
  onContinue: () => void;
}

export function UrlImportSelectStep({
  session,
  selectedIds,
  pricingMode,
  authHeaders,
  submitting,
  enriching = false,
  onToggleCandidate,
  onToggleSelectAll,
  onChangeLink,
  onContinue,
}: UrlImportSelectStepProps) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const commissionRate = useSellerCommissionRate();
  const mode = normalizeCommissionPricingMode(pricingMode);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectableIds = useMemo(
    () => getSelectableCandidateIds(session.candidates),
    [session.candidates]
  );
  const allSelectableChecked =
    selectableIds.length > 0 && selectableIds.every((id) => selectedSet.has(id));
  const someSelectableChecked =
    !allSelectableChecked && selectableIds.some((id) => selectedSet.has(id));

  const hostname = extractHostname(session.finalUrl || session.sourceUrl);
  const fmt = (amount: number, currency: string) =>
    earnMoney(amount, currency, i18n.language);

  const countLine = useMemo(() => {
    const found = t(
      'business.urlImport.select.productsFound',
      '{{count}} products found',
      { count: session.candidates.length }
    );
    if (session.removedIntraPageDuplicates > 0) {
      const removed = t(
        'business.urlImport.select.repeatedRemoved',
        '{{count}} repeated entries removed',
        { count: session.removedIntraPageDuplicates }
      );
      return `${found} · ${removed}`;
    }
    return found;
  }, [session.candidates.length, session.removedIntraPageDuplicates, t]);

  const renderCandidate = ({ item }: { item: UrlImportCandidate }) => {
    const isExact = item.duplicateStatus === 'exact';
    const isSimilar = item.duplicateStatus === 'similar';
    const selectable = isCandidateSelectable(item);
    const checked = selectable && selectedSet.has(item.candidateId);

    const breakdown =
      item.currencyMatch && item.prefillPrice != null && item.prefillPrice > 0
        ? computePriceEntryBreakdown(
            item.prefillPrice,
            commissionRate,
            item.businessCurrency,
            mode
          )
        : null;

    return (
      <Pressable
        disabled={!selectable || submitting}
        onPress={() => onToggleCandidate(item.candidateId)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked, disabled: !selectable }}
        testID={`url-import-candidate-${item.candidateId}`}
        style={[
          styles.candidateCard,
          {
            backgroundColor: isExact ? colors.pageBackground : colors.surface,
            borderColor: checked
              ? colors.primary.main
              : colors.divider,
            borderRadius: borderRadius.md,
            padding: spacing.sm,
          },
        ]}
      >
        <View style={styles.checkboxWrap}>
          <Checkbox
            status={checked ? 'checked' : 'unchecked'}
            disabled={!selectable || submitting}
            onPress={() => onToggleCandidate(item.candidateId)}
            color={colors.primary.main}
          />
        </View>

        <UrlImportPreviewImage
          previewPath={item.previewPath}
          authHeaders={authHeaders}
          size={64}
          dimmed={isExact}
          testID={`url-import-thumb-${item.candidateId}`}
        />

        <View style={styles.candidateBody}>
          <Text
            variant="titleSmall"
            numberOfLines={2}
            style={{
              color: isExact ? colors.text.secondary : colors.text.primary,
              fontFamily: fontFamily.semibold,
            }}
          >
            {item.name}
          </Text>

          {item.brand ? (
            <Text
              variant="bodySmall"
              numberOfLines={1}
              style={{ color: colors.text.secondary, marginTop: 1 }}
            >
              {item.brand}
            </Text>
          ) : null}

          {item.description ? (
            <Text
              variant="bodySmall"
              numberOfLines={2}
              style={{ color: colors.text.secondary, marginTop: 2 }}
            >
              {item.description}
            </Text>
          ) : null}

          {/* Exact duplicate badge */}
          {isExact ? (
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: colors.divider,
                  borderRadius: borderRadius.sm,
                  marginTop: 6,
                },
              ]}
              testID={`url-import-exact-badge-${item.candidateId}`}
            >
              <Text
                variant="labelSmall"
                style={{ color: colors.text.secondary, fontFamily: fontFamily.semibold }}
              >
                {t('business.urlImport.select.alreadyInCatalog', 'Already in your catalog')}
              </Text>
            </View>
          ) : null}

          {/* Similar match warning */}
          {isSimilar ? (
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: colors.warning?.light ?? colors.primarySubtle,
                  borderRadius: borderRadius.sm,
                  marginTop: 6,
                },
              ]}
              testID={`url-import-similar-badge-${item.candidateId}`}
            >
              <MaterialCommunityIcons
                name="alert-outline"
                size={13}
                color={colors.warning?.main ?? colors.primary.main}
              />
              <Text
                variant="labelSmall"
                style={{
                  color: colors.warning?.main ?? colors.primary.main,
                  fontFamily: fontFamily.semibold,
                  marginLeft: 4,
                  flexShrink: 1,
                }}
                numberOfLines={1}
              >
                {item.existingItemName
                  ? t(
                      'business.urlImport.select.similarInCatalogNamed',
                      'Similar to “{{name}}”',
                      { name: item.existingItemName }
                    )
                  : t(
                      'business.urlImport.select.similarInCatalog',
                      'Similar item in your catalog'
                    )}
              </Text>
            </View>
          ) : null}

          {/* Pricing & currency preview (only for selectable items) */}
          {!isExact ? (
            <View style={{ marginTop: 6 }}>
              {item.currencyMatch && item.prefillPrice != null && item.prefillPrice > 0 ? (
                mode === 'included_in_price' ? (
                  <>
                    <Text
                      variant="bodySmall"
                      style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}
                    >
                      {t('business.urlImport.select.buyerPriceLine', 'Buyer price {{price}}', {
                        price: fmt(item.prefillPrice, item.businessCurrency),
                      })}
                    </Text>
                    {breakdown != null && commissionRate != null ? (
                      <Text
                        variant="bodySmall"
                        style={{ color: colors.primary.main, fontFamily: fontFamily.semibold }}
                        testID={`url-import-payout-${item.candidateId}`}
                      >
                        {t('business.urlImport.select.youReceiveLine', 'You receive {{price}}', {
                          price: fmt(breakdown.merchantNet, item.businessCurrency),
                        })}
                      </Text>
                    ) : null}
                  </>
                ) : (
                  <>
                    <Text
                      variant="bodySmall"
                      style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}
                    >
                      {t('business.urlImport.select.yourPriceLine', 'Your price {{price}}', {
                        price: fmt(item.prefillPrice, item.businessCurrency),
                      })}
                    </Text>
                    {breakdown != null && commissionRate != null ? (
                      <Text
                        variant="bodySmall"
                        style={{ color: colors.primary.main, fontFamily: fontFamily.semibold }}
                        testID={`url-import-buyer-price-${item.candidateId}`}
                      >
                        {t(
                          'business.urlImport.select.buyersWillSeeLine',
                          'Buyers will see {{price}}',
                          {
                            price: fmt(breakdown.buyerPrice, item.businessCurrency),
                          }
                        )}
                      </Text>
                    ) : null}
                  </>
                )
              ) : !item.currencyMatch && item.extractedPrice != null && item.extractedPrice > 0 ? (
                <Text
                  variant="bodySmall"
                  style={{ color: colors.text.secondary }}
                  testID={`url-import-currency-mismatch-${item.candidateId}`}
                >
                  {t(
                    'business.urlImport.select.currencyMismatchNote',
                    'Listed as {{extracted}} — enter your price in {{currency}} next',
                    {
                      extracted: fmt(
                        item.extractedPrice,
                        item.extractedCurrency || item.businessCurrency
                      ),
                      currency: item.businessCurrency,
                    }
                  )}
                </Text>
              ) : (
                <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                  {t(
                    'business.urlImport.select.noPriceFound',
                    'No price found — enter your price next'
                  )}
                </Text>
              )}
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  };

  const listHeader = (
    <View style={{ gap: spacing.sm, marginBottom: spacing.sm }}>
      <Text
        variant="headlineSmall"
        style={{ color: colors.text.primary, fontFamily: fontFamily.bold }}
      >
        {t('business.urlImport.select.title', 'Choose products to add')}
      </Text>

      <View style={styles.domainRow}>
        <View style={styles.domainLeft}>
          <MaterialCommunityIcons
            name="web"
            size={16}
            color={colors.text.secondary}
          />
          <Text
            variant="bodySmall"
            numberOfLines={1}
            style={{ color: colors.text.secondary, flexShrink: 1 }}
          >
            {hostname}
          </Text>
        </View>
        <Pressable
          onPress={onChangeLink}
          disabled={submitting}
          accessibilityRole="button"
          testID="url-import-change-link"
        >
          <Text
            variant="labelMedium"
            style={{ color: colors.primary.main, fontFamily: fontFamily.semibold }}
          >
            {t('business.urlImport.select.changeLink', 'Change link')}
          </Text>
        </Pressable>
      </View>

      <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
        {countLine}
      </Text>

      {session.truncatedByCap ? (
        <View
          style={[
            styles.capNotice,
            {
              backgroundColor: colors.primarySubtle,
              borderRadius: borderRadius.sm,
              padding: spacing.sm,
            },
          ]}
          testID="url-import-cap-notice"
        >
          <MaterialCommunityIcons
            name="information-outline"
            size={16}
            color={colors.primary.main}
            style={{ marginTop: 1 }}
          />
          <Text
            variant="bodySmall"
            style={{ color: colors.text.primary, flex: 1 }}
          >
            {t(
              'business.urlImport.select.truncatedNotice',
              'Showing the first {{max}} unique products (found {{total}}). For more, paste a narrower collection or product link.',
              {
                max: session.maxProducts,
                total: session.totalFoundBeforeCap,
              }
            )}
          </Text>
        </View>
      ) : null}

      {/* Select all new products bar */}
      <Pressable
        onPress={onToggleSelectAll}
        disabled={selectableIds.length === 0 || submitting}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: allSelectableChecked }}
        testID="url-import-select-all"
        style={[
          styles.selectAllBar,
          {
            backgroundColor: colors.surface,
            borderColor: colors.divider,
            borderRadius: borderRadius.md,
            paddingHorizontal: spacing.sm,
            paddingVertical: 6,
          },
        ]}
      >
        <Checkbox
          status={
            allSelectableChecked
              ? 'checked'
              : someSelectableChecked
                ? 'indeterminate'
                : 'unchecked'
          }
          disabled={selectableIds.length === 0 || submitting}
          onPress={onToggleSelectAll}
          color={colors.primary.main}
        />
        <Text
          variant="titleSmall"
          style={{
            color: colors.text.primary,
            fontFamily: fontFamily.semibold,
            flex: 1,
          }}
        >
          {t('business.urlImport.select.selectAllNew', 'Select all new products')}
        </Text>
        <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
          {t('business.urlImport.select.selectedCount', '{{count}} selected', {
            count: selectedIds.length,
          })}
        </Text>
      </Pressable>
    </View>
  );

  return (
    <View style={styles.flex}>
      <FlatList
        data={session.candidates}
        keyExtractor={(item) => item.candidateId}
        renderItem={renderCandidate}
        ListHeaderComponent={listHeader}
        contentContainerStyle={{
          padding: spacing.md,
          paddingBottom: spacing.xl,
          gap: spacing.sm,
        }}
      />

      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.divider,
            paddingHorizontal: spacing.md,
            paddingTop: spacing.sm,
            paddingBottom: Math.max(insets.bottom, spacing.md),
            gap: spacing.xs,
          },
        ]}
      >
        {commissionRate != null ? (
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {mode === 'included_in_price'
              ? t(
                  'business.urlImport.select.commissionIncludedFooter',
                  'Entered prices include Rendasua’s {{rate}}% commission.',
                  { rate: commissionRate }
                )
              : t(
                  'business.urlImport.select.commissionAddedFooter',
                  'Your prices are before Rendasua’s {{rate}}% commission.',
                  { rate: commissionRate }
                )}
          </Text>
        ) : null}

        <View style={styles.cleanupNoteRow} testID="url-import-no-ai-cleanup-note">
          <MaterialCommunityIcons
            name="information-outline"
            size={15}
            color={colors.text.secondary}
          />
          <Text
            variant="bodySmall"
            style={{ color: colors.text.secondary, flex: 1 }}
          >
            {t(
              'business.urlImport.aiCleanupUnavailable',
              'Original product photos are kept as-is — AI cleanup isn’t available for URL imports'
            )}
          </Text>
        </View>

        {enriching ? (
          <View
            accessibilityLiveRegion="polite"
            accessibilityRole="progressbar"
            testID="url-import-enriching"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.sm,
              marginBottom: spacing.sm,
            }}
          >
            <ActivityIndicator size="small" />
            <Text
              variant="bodyMedium"
              style={{ color: colors.text.primary, flex: 1 }}
            >
              {t(
                'business.urlImport.autofill.loading',
                'Filling in details for your selected products…'
              )}
            </Text>
          </View>
        ) : null}

        <Button
          mode="contained"
          disabled={selectedIds.length === 0 || submitting}
          loading={submitting}
          onPress={onContinue}
          contentStyle={{ height: 48 }}
          style={{ borderRadius: borderRadius.md, marginTop: 4 }}
          testID="url-import-continue-cta"
        >
          {t(
            'business.urlImport.select.continueCta',
            'Continue with {{count}} selected',
            { count: selectedIds.length }
          )}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  domainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  domainLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  capNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  selectAllBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    gap: 4,
  },
  candidateCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    gap: 8,
  },
  checkboxWrap: {
    marginTop: -4,
    marginLeft: -4,
  },
  candidateBody: {
    flex: 1,
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  cleanupNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
