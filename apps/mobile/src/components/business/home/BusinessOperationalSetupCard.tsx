import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { shadows } from '../../../theme';
import type { BusinessVerificationStatus } from '../../../services/businessVerificationApi';
import { resolveDashboardSetupState } from '../../../utils/businessDashboardSetup';

export interface BusinessOperationalSetupCardProps {
  status: BusinessVerificationStatus | null | undefined;
  onSignContract: () => void;
  onSetupStripePayouts: () => void;
  onSetupMobileMoneyPayouts: () => void;
}

/**
 * Prominent Business Dashboard card for the two essential operational setup steps:
 * signing the merchant contract and setting up payouts (Stripe Connect or Mobile Money).
 * Automatically hides once all applicable steps are complete.
 */
export function BusinessOperationalSetupCard({
  status,
  onSignContract,
  onSetupStripePayouts,
  onSetupMobileMoneyPayouts,
}: BusinessOperationalSetupCardProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, isDark } = useTheme();
  const state = resolveDashboardSetupState(status);

  if (!state.visible) return null;

  const contractPrimary = !state.contract.done;
  const payoutsPrimary = state.contract.done && !state.payouts.done;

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
          'Review and sign the Rendasua agreement so your store can accept orders.'
        );

  const contractCta = state.contract.inProgress
    ? t('business.dashboardSetup.contractCtaContinue', 'Finish signing')
    : t('business.dashboardSetup.contractCta', 'Sign contract');

  const isStripe = state.payouts.rail === 'stripe';
  const payoutTitle = isStripe
    ? t('business.dashboardSetup.payoutsTitle', 'Payout account')
    : t('business.dashboardSetup.payoutsMmTitle', 'Mobile Money payouts');

  const payoutDescription = isStripe
    ? state.payouts.inProgress
      ? t(
          'business.dashboardSetup.payoutsStripeInProgressDesc',
          'Finish your Stripe verification details so we can send your earnings.'
        )
      : t(
          'business.dashboardSetup.payoutsStripeDesc',
          'Connect your payout account with Stripe so we can transfer your earnings.'
        )
    : t(
        'business.dashboardSetup.payoutsMmDesc',
        'Confirm your Mobile Money number so we can send your earnings.'
      );

  const payoutCta = isStripe
    ? state.payouts.inProgress
      ? t('business.dashboardSetup.payoutsCtaFinish', 'Finish payout setup')
      : t('business.dashboardSetup.payoutsCta', 'Set up payouts')
    : t('business.dashboardSetup.payoutsMmCta', 'Verify payout number');

  const onSetupPayouts = isStripe ? onSetupStripePayouts : onSetupMobileMoneyPayouts;

  const badgeBg = isDark ? 'rgba(59, 130, 246, 0.2)' : 'rgba(10, 79, 181, 0.1)';
  const doneRowBg = isDark ? 'rgba(34, 197, 94, 0.1)' : 'rgba(22, 163, 74, 0.06)';
  const activeRowBg = isDark ? 'rgba(59, 130, 246, 0.08)' : 'rgba(10, 79, 181, 0.04)';

  return (
    <View
      testID="dashboard-operational-setup-card"
      style={[
        styles.card,
        shadows.sm,
        {
          backgroundColor: colors.surface,
          borderColor: colors.primary.main,
          borderRadius: borderRadius.lg,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerTextWrap}>
          <Text
            variant="titleMedium"
            style={[styles.title, { color: colors.text.primary }]}
          >
            {t(
              'business.dashboardSetup.title',
              'Finish setting up your business'
            )}
          </Text>
          <Text
            variant="bodySmall"
            style={{ color: colors.text.secondary, marginTop: 2 }}
          >
            {state.totalCount === 2
              ? t(
                  'business.dashboardSetup.subtitle',
                  'Complete these 2 steps to accept orders and get paid.'
                )
              : t(
                  'business.dashboardSetup.subtitleSingle',
                  'Complete this step to activate your store.'
                )}
          </Text>
        </View>
        <View
          testID="dashboard-setup-progress-badge"
          style={[
            styles.progressBadge,
            { backgroundColor: badgeBg, borderRadius: borderRadius.full ?? 999 },
          ]}
        >
          <Text
            variant="labelSmall"
            style={[styles.progressText, { color: colors.primary.main }]}
          >
            {t('business.dashboardSetup.progress', '{{done}} of {{total}} done', {
              done: state.doneCount,
              total: state.totalCount,
            })}
          </Text>
        </View>
      </View>

      <View style={[styles.stepsList, { gap: spacing.sm, marginTop: spacing.md }]}>
        <SetupStepRow
          testID="dashboard-setup-step-contract"
          ctaTestID="dashboard-setup-cta-contract"
          title={t('business.dashboardSetup.contractTitle', 'Merchant contract')}
          description={contractDescription}
          done={state.contract.done}
          statusLabel={
            state.contract.done
              ? t('business.dashboardSetup.statusDone', 'Completed')
              : state.contract.hasError
                ? t('business.dashboardSetup.statusActionNeeded', 'Action needed')
                : state.contract.inProgress
                  ? t('business.dashboardSetup.statusInProgress', 'In progress')
                  : t('business.dashboardSetup.statusRequired', 'Required')
          }
          ctaLabel={contractCta}
          primary={contractPrimary}
          isError={state.contract.hasError}
          icon="file-sign"
          onPress={onSignContract}
          doneRowBg={doneRowBg}
          activeRowBg={activeRowBg}
        />

        {state.payouts.applicable ? (
          <SetupStepRow
            testID="dashboard-setup-step-payouts"
            ctaTestID="dashboard-setup-cta-payouts"
            title={payoutTitle}
            description={payoutDescription}
            done={state.payouts.done}
            statusLabel={
              state.payouts.done
                ? t('business.dashboardSetup.statusDone', 'Completed')
                : state.payouts.inProgress
                  ? t('business.dashboardSetup.statusInProgress', 'In progress')
                  : t('business.dashboardSetup.statusRequired', 'Required')
            }
            ctaLabel={payoutCta}
            primary={payoutsPrimary}
            icon={isStripe ? 'bank-outline' : 'cellphone-check'}
            onPress={onSetupPayouts}
            doneRowBg={doneRowBg}
            activeRowBg={activeRowBg}
          />
        ) : null}
      </View>
    </View>
  );
}

interface SetupStepRowProps {
  testID: string;
  ctaTestID: string;
  title: string;
  description: string;
  done: boolean;
  statusLabel: string;
  ctaLabel: string;
  primary: boolean;
  isError?: boolean;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  onPress: () => void;
  doneRowBg: string;
  activeRowBg: string;
}

function SetupStepRow({
  testID,
  ctaTestID,
  title,
  description,
  done,
  statusLabel,
  ctaLabel,
  primary,
  isError = false,
  icon,
  onPress,
  doneRowBg,
  activeRowBg,
}: SetupStepRowProps) {
  const { colors, borderRadius } = useTheme();
  const statusColor = done
    ? colors.success.main
    : isError
      ? colors.error.main
      : colors.warning.main;

  if (done) {
    return (
      <View
        testID={testID}
        style={[
          styles.stepRowCompact,
          {
            backgroundColor: doneRowBg,
            borderColor: colors.success.main,
            borderRadius: borderRadius.md,
          },
        ]}
      >
        <MaterialCommunityIcons
          name="check-circle"
          size={20}
          color={colors.success.main}
        />
        <Text
          variant="titleSmall"
          style={[
            styles.stepTitleDone,
            { color: colors.text.secondary },
          ]}
        >
          {title}
        </Text>
        <Text
          variant="labelSmall"
          style={{ color: colors.success.main, fontWeight: '700' }}
        >
          {statusLabel}
        </Text>
      </View>
    );
  }

  return (
    <View
      testID={testID}
      style={[
        styles.stepRow,
        {
          backgroundColor: activeRowBg,
          borderColor: isError
            ? colors.error.main
            : primary
              ? colors.primary.main
              : colors.divider,
          borderRadius: borderRadius.md,
        },
      ]}
    >
      <View style={styles.stepTop}>
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: isError
                ? colors.error.main
                : colors.primary.main,
            },
          ]}
        >
          <MaterialCommunityIcons
            name={icon}
            size={18}
            color={colors.primary.contrast}
          />
        </View>
        <View style={styles.stepContent}>
          <View style={styles.stepTitleLine}>
            <Text
              variant="titleSmall"
              style={[styles.stepTitle, { color: colors.text.primary }]}
            >
              {title}
            </Text>
            <Text
              variant="labelSmall"
              style={{ color: statusColor, fontWeight: '700' }}
            >
              {statusLabel}
            </Text>
          </View>
          <Text
            variant="bodySmall"
            style={{ color: colors.text.secondary, marginTop: 3 }}
          >
            {description}
          </Text>
        </View>
      </View>
      <Button
        testID={ctaTestID}
        mode={primary ? 'contained' : 'outlined'}
        onPress={onPress}
        compact={false}
        style={styles.ctaButton}
      >
        {ctaLabel}
      </Button>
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
    gap: 10,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontWeight: '700',
  },
  progressBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 0,
  },
  progressText: {
    fontWeight: '700',
  },
  stepsList: {
    flexDirection: 'column',
  },
  stepRow: {
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  stepRowCompact: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  stepContent: {
    flex: 1,
    minWidth: 0,
  },
  stepTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stepTitle: {
    fontWeight: '700',
    flex: 1,
    minWidth: 0,
  },
  stepTitleDone: {
    flex: 1,
    fontWeight: '600',
    textDecorationLine: 'line-through',
  },
  ctaButton: {
    alignSelf: 'flex-start',
  },
});
