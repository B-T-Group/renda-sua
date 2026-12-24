import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import type { BusinessVerificationStatus } from '../../../services/businessVerificationApi';
import { resolveDashboardSetupState } from '../../../utils/businessDashboardSetup';
import { SkeletonBone } from '../../common/SkeletonBone';

export interface BusinessOperationalSetupCardProps {
  status: BusinessVerificationStatus | null | undefined;
  onSignContract: () => void;
  onSetupStripePayouts: () => void;
  onAddProducts?: () => void;
  /** @deprecated Kept for call-site compatibility; non-Stripe onboarding no longer asks for MoMo upfront. */
  onSetupMobileMoneyPayouts?: () => void;
  /**
   * True while the verification status is loading for the first time or is
   * being refreshed after the contract may have changed (e.g. returning from
   * signing). Shows a skeleton instead of possibly stale pending steps.
   */
  loading?: boolean;
}

/**
 * Prominent Business Home setup card:
 * - Non-Stripe (Mobile Money): 2 steps only — Sign your contract + Add your first products.
 * - Stripe-rail: Sign your contract + Set up Stripe payouts (unchanged).
 */
export function BusinessOperationalSetupCard({
  status,
  onSignContract,
  onSetupStripePayouts,
  onAddProducts,
  loading = false,
}: BusinessOperationalSetupCardProps) {
  const { t } = useTranslation();
  const { colors, typography, spacing, borderRadius } = useTheme();
  const state = resolveDashboardSetupState(status);

  if (loading) {
    // Known to be fully set up already: nothing to refresh into view.
    if (status && !state.visible) return null;
    return <BusinessOperationalSetupCardSkeleton />;
  }

  if (!state.visible) return null;

  const contractPrimary = !state.contract.done;
  const secondStepDone = state.payouts.applicable
    ? state.payouts.done
    : state.products.done;
  const secondStepPrimary = state.contract.done && !secondStepDone;

  const contractDescription = state.contract.hasError
    ? t(
        'business.dashboardSetup.contractErrorDesc',
        'Your previous contract could not be completed. Review and sign again to activate your store.'
      )
    : state.contract.inProgress
      ? t(
          'business.dashboardSetup.contractInProgressDesc',
          'Your contract has been sent. Open and finish signing to activate your store.'
        )
      : t(
          'business.dashboardSetup.contractDesc',
          'Review and sign the Rendasua agreement so your store can go live.'
        );

  const contractCta = state.contract.inProgress
    ? t('business.dashboardSetup.contractCtaContinue', 'Finish signing')
    : t('business.dashboardSetup.contractCta', 'Sign contract');

  const isStripe = state.payouts.applicable && state.payouts.rail === 'stripe';

  const progressText = t(
    'business.dashboardSetup.progress',
    '{{done}} of {{total}} done',
    { done: state.doneCount, total: state.totalCount }
  );

  return (
    <View
      testID="business-operational-setup-card"
      style={[
        styles.card,
        {
          backgroundColor: colors.background.paper,
          borderColor: colors.primary.light,
          borderRadius: borderRadius.lg,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text
            style={[
              typography.subtitle1,
              styles.title,
              { color: colors.text.primary },
            ]}
          >
            {t('business.dashboardSetup.title', 'Finish setting up your business')}
          </Text>
          <Text
            style={[
              typography.body2,
              styles.subtitle,
              { color: colors.text.secondary },
            ]}
          >
            {state.products.applicable
              ? t(
                  'business.dashboardSetup.subtitleTwoSteps',
                  'Just 2 steps to open your store.'
                )
              : t(
                  'business.dashboardSetup.subtitle',
                  'Complete these steps to activate your store and receive payouts.'
                )}
          </Text>
        </View>
        <View
          testID="business-setup-progress-chip"
          style={[
            styles.progressPill,
            {
              borderColor: colors.primary.main,
              backgroundColor: colors.background.default,
            },
          ]}
        >
          <Text style={[styles.progressText, { color: colors.primary.main }]}>
            {progressText}
          </Text>
        </View>
      </View>

      {state.cashOnlyMarket ? (
        <View
          testID="cash-only-market-status-banner"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            backgroundColor: colors.success.main + '18',
            borderColor: colors.success.main + '44',
            borderWidth: 1,
            borderRadius: borderRadius.md,
            paddingHorizontal: spacing.sm,
            paddingVertical: 8,
            marginBottom: spacing.sm,
          }}
        >
          <MaterialCommunityIcons name="cash" size={16} color={colors.success.main} />
          <Text style={[typography.body2, { color: colors.text.primary, flex: 1, fontWeight: '600' }]}>
            {t(
              'cashAtPickup.onboarding.cashOnlyStatus',
              'Cash at Pickup active · Mobile Money coming soon'
            )}
          </Text>
        </View>
      ) : null}

      <View style={styles.stepsStack}>
        {/* Step 1: Sign your contract */}
        <SetupStepCard
          testID="business-setup-step-contract"
          stepNumber={1}
          done={state.contract.done}
          primary={contractPrimary}
          hasError={state.contract.hasError}
          badgeLabel={
            state.contract.done
              ? t('business.dashboardSetup.done', 'Done')
              : t('business.dashboardSetup.required', 'Required')
          }
          badgeColor={
            state.contract.done ? colors.success.main : colors.warning.main
          }
          iconName="file-document-edit-outline"
          title={t('business.dashboardSetup.contractTitle', 'Sign your contract')}
          description={contractDescription}
          ctaLabel={!state.contract.done ? contractCta : undefined}
          ctaTestID="business-setup-contract-cta"
          onPress={!state.contract.done ? onSignContract : undefined}
        />

        {/* Step 2 (Non-Stripe): Add your first products */}
        {state.products.applicable ? (
          <SetupStepCard
            testID="business-setup-step-products"
            stepNumber={2}
            done={state.products.done}
            primary={secondStepPrimary}
            hasError={false}
            badgeLabel={
              state.products.done
                ? t('business.dashboardSetup.done', 'Done')
                : t('business.dashboardSetup.next', 'Next')
            }
            badgeColor={
              state.products.done ? colors.success.main : colors.text.secondary
            }
            iconName="package-variant-plus"
            title={t(
              'business.dashboardSetup.productsTitle',
              'Add your first products'
            )}
            description={t(
              'business.dashboardSetup.productsDesc',
              'Take a photo, check the name and price, then publish.'
            )}
            ctaLabel={
              !state.products.done
                ? t('business.dashboardSetup.productsCta', 'Add products')
                : undefined
            }
            ctaTestID="business-setup-products-cta"
            onPress={!state.products.done ? onAddProducts : undefined}
          />
        ) : null}

        {/* Step 2 (Stripe-rail): Set up Stripe payouts */}
        {isStripe ? (
          <SetupStepCard
            testID="business-setup-step-payouts"
            stepNumber={2}
            done={state.payouts.done}
            primary={secondStepPrimary}
            hasError={false}
            badgeLabel={
              state.payouts.done
                ? t('business.dashboardSetup.done', 'Done')
                : t('business.dashboardSetup.required', 'Required')
            }
            badgeColor={
              state.payouts.done ? colors.success.main : colors.warning.main
            }
            iconName="bank-outline"
            title={t('business.dashboardSetup.payoutsTitle', 'Payout account')}
            description={
              state.payouts.inProgress
                ? t(
                    'business.dashboardSetup.payoutsStripeInProgressDesc',
                    'Finish your Stripe verification details so we can send your earnings.'
                  )
                : t(
                    'business.dashboardSetup.payoutsStripeDesc',
                    'Connect your payout account with Stripe so we can transfer your earnings.'
                  )
            }
            ctaLabel={
              !state.payouts.done
                ? state.payouts.inProgress
                  ? t('business.dashboardSetup.payoutsCtaContinue', 'Continue setup')
                  : t('business.dashboardSetup.payoutsCta', 'Set up payouts')
                : undefined
            }
            ctaTestID="business-setup-payouts-cta"
            onPress={!state.payouts.done ? onSetupStripePayouts : undefined}
          />
        ) : null}
      </View>
    </View>
  );
}

/**
 * Loading placeholder matching the setup card frame: title + progress pill,
 * then two step rows (number circle, title/badge line, description, CTA).
 */
function BusinessOperationalSetupCardSkeleton() {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  return (
    <View
      testID="business-operational-setup-card-skeleton"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('common.loading', 'Loading')}
      accessibilityState={{ busy: true }}
      style={[
        styles.card,
        {
          backgroundColor: colors.background.paper,
          borderColor: colors.primary.light,
          borderRadius: borderRadius.lg,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <SkeletonBone height={18} width="70%" />
          <SkeletonBone height={13} width="50%" style={{ marginTop: 8 }} />
        </View>
        <SkeletonBone height={26} width={84} borderRadius={999} />
      </View>
      <View style={styles.stepsStack}>
        {[0, 1].map((i) => (
          <View
            key={i}
            testID="business-setup-step-skeleton"
            style={[
              styles.stepCard,
              {
                borderColor: colors.border,
                borderRadius: borderRadius.md,
                backgroundColor: colors.background.default,
              },
            ]}
          >
            <View style={styles.stepTopRow}>
              <SkeletonBone height={26} width={26} borderRadius={13} />
              <View style={styles.stepTextCol}>
                <View style={styles.stepTitleRow}>
                  <SkeletonBone height={14} width="55%" />
                  <SkeletonBone height={12} width={52} />
                </View>
                <SkeletonBone height={12} width="85%" style={{ marginTop: 8 }} />
                <SkeletonBone
                  height={32}
                  width={120}
                  borderRadius={8}
                  style={{ marginTop: 10 }}
                />
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

interface SetupStepCardProps {
  testID: string;
  stepNumber: number;
  done: boolean;
  primary: boolean;
  hasError: boolean;
  badgeLabel: string;
  badgeColor: string;
  iconName: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  title: string;
  description: string;
  ctaLabel?: string;
  ctaTestID: string;
  onPress?: () => void;
}

function SetupStepCard({
  testID,
  stepNumber,
  done,
  primary,
  hasError,
  badgeLabel,
  badgeColor,
  iconName,
  title,
  description,
  ctaLabel,
  ctaTestID,
  onPress,
}: SetupStepCardProps) {
  const { colors, typography, borderRadius } = useTheme();
  const borderColor = done
    ? colors.success.main
    : hasError
      ? colors.error.main
      : primary
        ? colors.primary.main
        : colors.border;

  return (
    <View
      testID={testID}
      style={[
        styles.stepCard,
        {
          borderColor,
          borderRadius: borderRadius.md,
          backgroundColor: colors.background.default,
          opacity: done ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.stepTopRow}>
        <View
          style={[
            styles.stepBadge,
            {
              backgroundColor: done
                ? colors.success.main
                : primary
                  ? colors.primary.main
                  : colors.border,
            },
          ]}
        >
          {done ? (
            <MaterialCommunityIcons
              name="check"
              size={16}
              color={colors.primary.contrast}
            />
          ) : (
            <Text
              style={[
                styles.stepBadgeText,
                {
                  color: primary ? colors.primary.contrast : colors.text.secondary,
                },
              ]}
            >
              {stepNumber}
            </Text>
          )}
        </View>
        <View style={styles.stepTextCol}>
          <View style={styles.stepTitleRow}>
            <View style={styles.stepTitleLeft}>
              <MaterialCommunityIcons
                name={iconName}
                size={16}
                color={done ? colors.success.main : colors.text.secondary}
              />
              <Text
                style={[
                  typography.body2,
                  styles.stepTitle,
                  { color: colors.text.primary },
                ]}
              >
                {title}
              </Text>
            </View>
            <Text style={[styles.doneTag, { color: badgeColor }]}>
              {badgeLabel}
            </Text>
          </View>
          {!done ? (
            <Text
              style={[
                typography.caption,
                styles.stepDesc,
                { color: colors.text.secondary },
              ]}
            >
              {description}
            </Text>
          ) : null}
        </View>
      </View>
      {ctaLabel && onPress ? (
        <TouchableOpacity
          testID={ctaTestID}
          accessibilityRole="button"
          activeOpacity={0.8}
          onPress={onPress}
          style={[
            styles.ctaButton,
            primary
              ? { backgroundColor: colors.primary.main }
              : {
                  backgroundColor: 'transparent',
                  borderWidth: 1,
                  borderColor: colors.primary.main,
                },
          ]}
        >
          <Text
            style={[
              styles.ctaText,
              {
                color: primary ? colors.primary.contrast : colors.primary.main,
              },
            ]}
          >
            {ctaLabel}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1.5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontWeight: '700',
  },
  subtitle: {
    marginTop: 2,
  },
  progressPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '600',
  },
  stepsStack: {
    gap: 10,
  },
  stepCard: {
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  stepTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stepTextCol: {
    flex: 1,
  },
  stepTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stepTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  stepTitle: {
    fontWeight: '700',
    flexShrink: 1,
  },
  doneTag: {
    fontSize: 12,
    fontWeight: '600',
  },
  stepDesc: {
    marginTop: 3,
    lineHeight: 17,
  },
  ctaButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  ctaText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
