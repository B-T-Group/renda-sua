import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTheme } from '../contexts/ThemeContext';
import { useOpenOrders } from './useOpenOrders';
import { useAgentVerificationStatus } from './useAgentVerificationStatus';
import { useStripeConnect } from './useStripeConnect';
import type { Order } from '../types/agent';
import { compareOpenOrdersForAgent } from '../utils/agentOpenOrderCard';
import { NoticeBanner } from '../components/common/NoticeBanner';
import { SimpleMessageDialog } from '../components/dialogs/SimpleMessageDialog';
import { useOpenOrderClaim } from './useOpenOrderClaim';
import { useDedicatedStoreLocationIds } from './useDedicatedStoreLocationIds';
import {
  agentClaimEnabled,
  agentIdVerificationPending,
  agentNeedsContract,
  agentNeedsIdUpload,
  agentNeedsMomoSetup,
} from '../utils/agentClaimSetupGate';
import { useAgentContractStatus } from './useAgentContractStatus';

/**
 * Available (claimable) orders for the unified agent Orders screen: the list,
 * the claim flow, the setup banners and their dialogs. Moved from the old
 * Available tab so its claim gating stays identical.
 */
export function useAvailableOrdersPanel() {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const navigation = useNavigation<any>();
  const { openOrders, loading, error, refetch, claimOrder, claimOrderWithTopup, canClaim: ordersCanClaim } = useOpenOrders();
  const {
    agentStatus,
    isVerified,
    idDocumentStatus,
    loading: verificationLoading,
    refetch: refetchVerification,
  } = useAgentVerificationStatus();
  const { status: connectStatus, actionLoading: stripeActionLoading, startOnboarding } =
    useStripeConnect();
  const isStripeRail = connectStatus?.paymentRail === 'stripe';
  const stripeReady =
    !!connectStatus?.connected &&
    (connectStatus?.status === 'active' ||
      (!!connectStatus?.chargesEnabled && !!connectStatus?.payoutsEnabled));
  const contractStatus = useAgentContractStatus();
  const needsContract = Boolean(
    contractStatus && agentNeedsContract(contractStatus)
  );
  const effectiveCanClaim = agentClaimEnabled({
    ordersCanClaim,
    stripeBypass: isStripeRail && stripeReady,
    contract: contractStatus,
  });

  useEffect(() => {
    if (stripeReady && !isVerified) {
      void refetchVerification();
    }
  }, [stripeReady, isVerified, refetchVerification]);

  const prevVerifiedRef = useRef(isVerified);
  useEffect(() => {
    const wasVerified = prevVerifiedRef.current === true;
    prevVerifiedRef.current = isVerified;
    if (isVerified && !wasVerified) {
      void refetch();
    }
  }, [isVerified, refetch]);

  const prevStripeReadyRef = useRef(stripeReady);
  useEffect(() => {
    const wasReady = prevStripeReadyRef.current === true;
    prevStripeReadyRef.current = stripeReady;
    if (stripeReady && !wasReady) {
      void refetch();
    }
  }, [stripeReady, refetch]);

  const [infoDialog, setInfoDialog] = useState<{ title: string; message: string } | null>(null);
  const dedicatedLocationIds = useDedicatedStoreLocationIds();
  const claim = useOpenOrderClaim({
    orders: openOrders,
    refetch,
    claimOrder,
    claimOrderWithTopup,
    isStripeRail,
  });

  useFocusEffect(
    useCallback(() => {
      void refetchVerification();
      void refetch();
    }, [refetchVerification, refetch])
  );

  const idVerificationPending = agentIdVerificationPending({
    isStripeRail,
    isVerified,
    idDocumentStatus,
  });
  const needsIdUpload = agentNeedsIdUpload({
    isStripeRail,
    isVerified,
    idDocumentStatus,
  });
  const needsMomoSetup = agentNeedsMomoSetup({
    isStripeRail,
    isVerified,
    idDocumentStatus,
  });
  const idRejected = !isStripeRail && !isVerified && idDocumentStatus === 'rejected';

  const claimBlockedLabel = useMemo(() => {
    if (needsContract) {
      return t('agentContract.review', 'Review agreement');
    }
    if (isStripeRail) {
      return t('agent.openOrders.completeSetupToClaim', 'Complete setup to claim');
    }
    if (idVerificationPending) {
      return t('agent.openOrders.idPendingCta', 'Pending ID approval');
    }
    if (idRejected) {
      return t('agent.openOrders.idRejectedCta', 'Re-upload ID');
    }
    if (needsMomoSetup) {
      return t('agent.openOrders.completeSetupToClaim', 'Complete setup to claim');
    }
    return t('agent.openOrders.uploadIdToClaim', 'Upload ID to claim');
  }, [idRejected, idVerificationPending, isStripeRail, needsContract, needsMomoSetup, t]);

  const goToMomoSetup = useCallback(() => {
    navigation.navigate('MobilePaymentPhones');
  }, [navigation]);

  const handleSetupRequired = useCallback(() => {
    if (needsContract) {
      navigation.navigate('AgentAgreement');
      return;
    }
    if (isStripeRail) {
      if (!stripeActionLoading) void startOnboarding();
      return;
    }
    if (idVerificationPending) {
      setInfoDialog({
        title: t('agent.openOrders.idPendingTitle', 'ID under review'),
        message: t(
          'agent.openOrders.idPendingBody',
          'We received your identification document. A reviewer will approve it soon. You can claim deliveries once your account is verified.'
        ),
      });
      return;
    }
    if (needsMomoSetup) {
      goToMomoSetup();
      return;
    }
    navigation.navigate('Documents');
  }, [
    goToMomoSetup,
    idVerificationPending,
    isStripeRail,
    navigation,
    needsContract,
    needsMomoSetup,
    startOnboarding,
    stripeActionLoading,
    t,
  ]);

  const handleAccept = useCallback(
    (order: Order) => {
      if (!effectiveCanClaim) {
        handleSetupRequired();
        return;
      }
      void claim.startClaim(order);
    },
    [claim, effectiveCanClaim, handleSetupRequired]
  );


  /** Ready-for-pickup orders, dedicated stores and express first. */
  const sortedOrders = useMemo(
    () =>
      openOrders
        .filter((o) => o.current_status === 'ready_for_pickup')
        .sort((a, b) => compareOpenOrdersForAgent(a, b, dedicatedLocationIds)),
    [dedicatedLocationIds, openOrders]
  );

  const banners: ReactNode = (
    <>
      {agentStatus === 'suspended' ? (
        <NoticeBanner
          style={[styles.banner, { marginHorizontal: spacing.md }]}
          tone="error"
          icon="account-cancel-outline"
          message={t('agent.suspendedBanner', 'Your account is suspended. Contact support.')}
        />
      ) : null}

      {effectiveCanClaim && !claim.locationCanClaim && agentStatus !== 'suspended' ? (
        <NoticeBanner
          style={[styles.banner, { marginHorizontal: spacing.md }]}
          tone="warning"
          icon="map-marker-off-outline"
          message={t('agent.locationTracking.claimRestrictedNotice', 'Enable location to claim orders.')}
          actionLabel={t('agent.locationTracking.openSettings', 'Enable location')}
          onAction={claim.onLocationBlocked}
        />
      ) : null}

      {!verificationLoading &&
      agentStatus !== 'suspended' &&
      !effectiveCanClaim &&
      isStripeRail &&
      !stripeReady ? (
        <NoticeBanner
          style={[styles.banner, { marginHorizontal: spacing.md }]}
          tone="info"
          icon={sortedOrders.length > 0 ? 'eye-outline' : 'information-outline'}
          message={
            connectStatus?.connected
              ? t(
                  'agent.openOrders.stripeUnderReview',
                  'Your Stripe account is being reviewed. Complete setup to claim deliveries.'
                )
              : sortedOrders.length > 0
                ? t(
                    'agent.openOrders.previewBanner',
                    'These deliveries are available in your country. Complete verification to claim them.'
                  )
                : t(
                    'agent.openOrders.connectStripeToGetVerified',
                    'Connect your Stripe account to get verified and start claiming deliveries.'
                  )
          }
          actionLabel={
            connectStatus?.connected
              ? t('agent.continueStripeSetup', 'Continue setup')
              : t('agent.openOrders.completeSetupToClaim', 'Complete setup to claim')
          }
          actionLoading={stripeActionLoading}
          onAction={() => void startOnboarding()}
        />
      ) : null}

      {!verificationLoading && agentStatus !== 'suspended' && !effectiveCanClaim && needsIdUpload ? (
        <NoticeBanner
          style={[styles.banner, { marginHorizontal: spacing.md }]}
          tone="warning"
          icon={sortedOrders.length > 0 ? 'eye-outline' : 'card-account-details-outline'}
          message={
            idRejected
              ? t(
                  'agent.openOrders.idRejectedBanner',
                  'Your identification document was rejected. Please upload a new valid government ID (driver’s license, passport, or national ID) to continue.'
                )
              : sortedOrders.length > 0
                ? t(
                    'agent.openOrders.previewUploadId',
                    'These deliveries are available in your country. Upload a valid government ID (driver’s license, passport, or national ID) to get verified and claim them.'
                  )
                : t(
                    'agent.openOrders.uploadIdToGetVerified',
                    'Upload a valid government ID (driver’s license, passport, or national ID) to get verified and start claiming deliveries.'
                  )
          }
          actionLabel={
            idRejected
              ? t('agent.openOrders.idRejectedCta', 'Re-upload ID')
              : t('agent.openOrders.goToDocuments', 'Go to Documents')
          }
          onAction={() => navigation.navigate('Documents')}
        />
      ) : null}

      {!verificationLoading &&
      agentStatus !== 'suspended' &&
      !effectiveCanClaim &&
      needsMomoSetup ? (
        <NoticeBanner
          style={[styles.banner, { marginHorizontal: spacing.md }]}
          tone="warning"
          icon="cellphone-check"
          message={t(
            'agent.openOrders.momoSetupBanner',
            'Your ID is approved. Verify your mobile money number to finish setup and claim deliveries.'
          )}
          actionLabel={t(
            'agent.openOrders.verifyMobileMoneyToFinish',
            'Verify mobile money to finish'
          )}
          onAction={goToMomoSetup}
        />
      ) : null}

      {!verificationLoading &&
      agentStatus !== 'suspended' &&
      !effectiveCanClaim &&
      idVerificationPending ? (
        <NoticeBanner
          style={[styles.banner, { marginHorizontal: spacing.md }]}
          tone="info"
          icon="clock-outline"
          message={t(
            'agent.openOrders.accountUnderReview',
            'We received your identification document and it is pending approval. You can claim deliveries once a reviewer verifies your account.'
          )}
          actionLabel={t('agent.openOrders.viewDocuments', 'View documents')}
          onAction={() => navigation.navigate('Documents')}
        />
      ) : null}
    </>
  );

  const dialogs: ReactNode = (
    <>
      {claim.dialogs}
      <SimpleMessageDialog
        visible={!!infoDialog}
        title={infoDialog?.title ?? ''}
        message={infoDialog?.message ?? ''}
        dismissLabel={t('common.ok', { defaultValue: 'OK' })}
        onDismiss={() => setInfoDialog(null)}
      />
    </>
  );

  return {
    orders: sortedOrders,
    loading,
    error,
    refetch,
    refetchVerification,
    handleAccept,
    claimingId: claim.claimingId,
    effectiveCanClaim,
    claimBlockedLabel,
    dedicatedLocationIds,
    banners,
    dialogs,
  };
}

const styles = StyleSheet.create({
  banner: { marginBottom: 8 },
});
