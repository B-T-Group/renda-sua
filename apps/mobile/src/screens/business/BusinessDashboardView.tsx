import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { useAgentXafWallet } from '../../hooks/useAgentXafWallet';
import { resolveDisplayCurrency, useUserCurrency } from '../../hooks/useUserCurrency';
import { useReferralProjectedPayout } from '../../hooks/useReferralProjectedPayout';
import { ReferralPayoutSnapshot } from '../../components/common/ReferralPayoutSnapshot';
import { StoreCreditsSnapshot } from '../../components/credits/StoreCreditsSnapshot';
import { usePurchaseCredits } from '../../hooks/usePurchaseCredits';
import { usePostSignupCreditShopNavigation } from '../../hooks/usePostSignupCreditShopNavigation';
import { purchaseCreditShopTarget } from '../../utils/purchaseCredits';
import { BusinessModuleCard } from '../../components/business/BusinessModuleCard';
import { BusinessStoreReachCard } from '../../components/business/BusinessStoreReachCard';
import { BusinessCatalogHealthCard } from '../../components/business/BusinessCatalogHealthCard';
import { BusinessQuietHomeNextActionCard } from '../../components/business/BusinessQuietHomeNextActionCard';
import { BusinessMerchantTipCard } from '../../components/business/BusinessMerchantTipCard';
import { BusinessFirstReelCta } from '../../components/business/BusinessFirstReelCta';
import { BusinessReelsPerformanceCta } from '../../components/business/BusinessReelsPerformanceCta';
import { BusinessPreviewStoreCta } from '../../components/business/BusinessPreviewStoreCta';
import { BusinessGoLiveCelebration } from '../../components/business/BusinessGoLiveCelebration';
import { BusinessSetupChecklist } from '../../components/business/BusinessSetupChecklist';
import { BusinessStoreReadinessCard } from '../../components/business/BusinessStoreReadinessCard';
import { BusinessVerificationBanner } from '../../components/business/BusinessVerificationBanner';
import { BusinessReferralCodeCard } from '../../components/business/BusinessReferralCodeCard';
import { LaunchPromoBanner } from '../../components/business/LaunchPromoBanner';
import { MerchantStatusChip } from '../../components/business/MerchantStatusChip';
import { NotificationBellButton } from '../../components/common/NotificationBellButton';
import { AssistantIconButton } from '../../components/common/AssistantIconButton';
import { buildAssistantContextFromRoute } from '../../utils/buildAssistantContext';
import { TintedHeaderBlock } from '../../components/common/TintedHeaderBlock';
import { DashboardSkeleton } from '../../components/common/DashboardSkeleton';
import { ActionsNeededSection } from '../../components/common/ActionsNeededSection';
import { ActiveOrdersCarousel } from '../../components/business/ActiveOrdersCarousel';
import { AiReadyCardsSection } from '../../components/business/AiReadyCardsSection';
import type { AiReadyCard } from '../../utils/aiReady/aiReadyCards';
import { DashboardRentalRequests } from '../../components/business/DashboardRentalRequests';
import { ActiveOrderCtaHost } from '../../components/business/ActiveOrderCtaHost';
import { MobilePaymentPhoneChooserSheet } from '../../components/dialogs/MobilePaymentPhoneChooserSheet';
import { MobilePaymentPhoneVerifyModal } from '../../components/dialogs/MobilePaymentPhoneVerifyModal';
import type { useBusinessDashboardScreen } from '../../hooks/business/useBusinessDashboardScreen';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { useMainTabContentBottomPadding } from '../../hooks/useMainTabContentBottomPadding';

type Props = ReturnType<typeof useBusinessDashboardScreen> & {
  onOpenNotifications?: () => void;
  notificationsUnreadCount?: number;
  onDismissAllActions?: () => void;
};

const hasNeedsYouItems = (items: Props['actionsNeededItems']) =>
  (items ?? []).some((item) => (item.count ?? 1) > 0);

export function BusinessDashboardView({
  loading,
  initialLoading,
  refreshing,
  error,
  deliveryModules,
  catalogModules,
  quietCatalogModules,
  exceptionModules,
  adminModules,
  setupMode,
  quietHomeMode,
  fulfillmentMode,
  mainInterest,
  hasAnyItem,
  showSetupPreviewStore,
  showPreviewStoreCta,
  totalProductViews,
  catalogHealth,
  quietNextAction,
  onCatalogHealthPrimary,
  onQuietNextAction,
  onQuietNextDismiss,
  showFirstReelCta,
  showReelsPerformanceCta,
  reelViewCount = 0,
  reelLikeCount = 0,
  onCreateFirstReel,
  onDismissFirstReelCta,
  onOpenMyReels,
  onShareStorefront,
  onSetupSignAgreement,
  onSetupPayouts,
  onSetupUploadId,
  onSetupAddProduct,
  onSetupManageLocations,
  onSetupViewItems,
  onSetupRefresh,
  onOpenInsights,
  onPreviewStore,
  onRefresh,
  retry,
  verificationStatus,
  verificationLoading,
  onRefreshVerification,
  actionsNeededItems,
  actionsNeededDismissableCount,
  onOpenNotifications,
  notificationsUnreadCount = 0,
  onDismissAllActions,
  mobilePaymentPhoneCtaVariant,
  chooserOpen,
  phones,
  verificationMethod,
  onDismissPhoneChooser,
  onSelectDashboardPhone,
  onVerifyChooserPhone,
  onAddDashboardPhone,
  phoneModalOpen,
  phoneModalMode,
  phoneModalInitial,
  onDismissMobilePaymentPhoneVerify,
  onMobilePaymentPhoneVerified,
  goLiveOpen,
  onDismissGoLive,
  onGoLivePreviewStore,
  onGoLiveAddProduct,
  readinessSteps,
  merchantTip,
  onReadinessStepPress,
  onMerchantTipAction,
  onMerchantTipDismiss,
  activeOrders,
  onOpenActiveOrder,
  onActiveOrderCta,
  activeOrderCtaOrder,
  activeOrderCtaRequestId,
  onActiveOrderCtaSuccess,
  aiReady,
}: Props) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBottomPadding = useMainTabContentBottomPadding(16);
  const navigation =
    useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const { summary: creditSummary, usable: usableCredits } = usePurchaseCredits(true);
  usePostSignupCreditShopNavigation(true);

  const onShopCredits = useCallback(() => {
    const grant = creditSummary.primaryGrant;
    if (!grant) {
      navigation.navigate('StoresList');
      return;
    }
    const target = purchaseCreditShopTarget(grant);
    if (target.kind === 'store') {
      navigation.navigate('StoreDetail', { businessId: target.businessId });
      return;
    }
    if (target.kind === 'partners') {
      navigation.navigate('StoresList', { partnersOnly: true });
      return;
    }
    navigation.navigate('StoresList');
  }, [creditSummary.primaryGrant, navigation]);
  const { auth } = useStore();
  const { currency: meCurrency } = useUserCurrency(!!auth.isAuthenticated);
  const {
    availableBalance: walletAvailable,
    currency: walletCurrency,
    refetch: refetchWallet,
  } = useAgentXafWallet(!!auth.isAuthenticated, meCurrency);
  const { projection: referralPayout, refresh: refetchReferralPayout } =
    useReferralProjectedPayout('business', !!auth.isAuthenticated);
  const displayCurrency = resolveDisplayCurrency(
    walletCurrency,
    meCurrency,
    referralPayout?.currency
  );

  const [payoutRefreshing, setPayoutRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setPayoutRefreshing(true);
    try {
      await Promise.all([
        onRefresh(),
        refetchWallet(),
        refetchReferralPayout(),
      ]);
    } finally {
      setPayoutRefreshing(false);
    }
  }, [onRefresh, refetchWallet, refetchReferralPayout]);

  const showSkeleton =
    !error &&
    ((setupMode && !verificationStatus) || (!setupMode && initialLoading));

  const showWalletSnapshot =
    !showSkeleton &&
    ((walletAvailable ?? 0) > 0 ||
      (referralPayout?.projectedAmount ?? 0) > 0);

  const showQuietNextCard =
    quietHomeMode &&
    quietNextAction &&
    quietNextAction.id !== 'actions_needed';

  const showAiReady = !showSkeleton && !setupMode && aiReady.cards.length > 0;

  // The "photos ready" row repeats the cards above it, so drop it while they cover it.
  const needsYouItems = (actionsNeededItems ?? []).filter(
    (item) =>
      !(aiReady.coversCleanupRow && item.kind === 'ai_image_cleanup_ready')
  );

  const showNeedsYou =
    !showSkeleton && !setupMode && hasNeedsYouItems(needsYouItems);

  const openAiReadyCard = useCallback(
    (card: AiReadyCard) => {
      if (card.type === 'cleanup') {
        navigation.navigate('BusinessAiImageCleanupReview', { jobId: card.jobId });
        return;
      }
      aiReady.markReelSeen(card.id);
      navigation.navigate('BusinessMyReels', { playReelId: card.id });
    },
    [aiReady, navigation]
  );
  const onAiReadyPrimary = useCallback(
    (card: AiReadyCard) =>
      void (card.type === 'cleanup'
        ? aiReady.acceptCleanup(card.id)
        : aiReady.keepReel(card.id)),
    [aiReady]
  );
  const onAiReadySecondary = useCallback(
    (card: AiReadyCard) =>
      void (card.type === 'cleanup'
        ? aiReady.rejectCleanup(card.id)
        : aiReady.hideReel(card.id)),
    [aiReady]
  );

  const openAssistant = useCallback(() => {
    const context = buildAssistantContextFromRoute();
    navigation.navigate('AssistantChat', context ? { context } : undefined);
  }, [navigation]);

  return (
    <>
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.pageBackground }}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + 16,
            paddingBottom: tabBottomPadding,
            paddingHorizontal: 16,
          },
        ]}
        alwaysBounceVertical
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing || payoutRefreshing}
            onRefresh={() => void handleRefresh()}
            colors={[colors.primary.main]}
            tintColor={colors.primary.main}
          />
        }
      >
        <TintedHeaderBlock style={{ marginHorizontal: -16 }} contentStyle={{ paddingHorizontal: 16 }}>
          <View style={styles.titleRow}>
            <Text
              variant="headlineSmall"
              style={{ color: colors.text.primary, flex: 1, minWidth: 0, marginRight: 8 }}
            >
              {t('business.tabs.dashboard', 'Dashboard')}
            </Text>
            <View style={styles.headerActions}>
              {verificationStatus ? (
                <MerchantStatusChip
                  lifecycle_status={verificationStatus.lifecycle_status}
                  can_accept_orders={verificationStatus.can_accept_orders}
                  is_storefront_visible={verificationStatus.is_storefront_visible}
                  is_verified={verificationStatus.is_verified}
                  style={styles.statusChip}
                />
              ) : null}
              <AssistantIconButton
                onPress={openAssistant}
                character
                accessibilityLabel={t(
                  'assistant.businessOpenA11y',
                  'Ask about your store.'
                )}
              />
              {onOpenNotifications ? (
                <NotificationBellButton
                  unreadCount={notificationsUnreadCount}
                  onPress={onOpenNotifications}
                />
              ) : null}
            </View>
          </View>
        </TintedHeaderBlock>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={{ color: colors.error.main, marginBottom: 12 }}>
              {error}
            </Text>
            <Button mode="contained" onPress={() => void retry()}>
              Retry
            </Button>
          </View>
        ) : null}

        {showSkeleton ? <DashboardSkeleton variant="business" rows={4} /> : null}

        {!showSkeleton ? <DashboardRentalRequests /> : null}

        {/* —— Setup mode —— */}
        {!showSkeleton && setupMode && verificationStatus ? (
          <BusinessSetupChecklist
            status={verificationStatus}
            mainInterest={mainInterest}
            hasAnyItem={hasAnyItem}
            onSignAgreement={onSetupSignAgreement}
            onSetupPayouts={onSetupPayouts}
            onUploadId={onSetupUploadId}
            onAddProduct={onSetupAddProduct}
            onManageLocations={onSetupManageLocations}
            onViewItems={onSetupViewItems}
            onRefresh={onSetupRefresh}
          />
        ) : null}
        {setupMode ? (
          <BusinessPreviewStoreCta
            visible={showSetupPreviewStore && !error}
            onPress={onPreviewStore}
          />
        ) : null}

        {/* —— Live queue + AI results ready + one needs-you list —— */}
        {!showSkeleton && fulfillmentMode ? (
          <ActiveOrdersCarousel
            orders={activeOrders}
            onOpenOrder={onOpenActiveOrder}
            onPressCta={onActiveOrderCta}
          />
        ) : null}
        {showAiReady ? (
          <AiReadyCardsSection
            cards={aiReady.cards}
            busyId={aiReady.busyId}
            failedId={aiReady.failedId}
            done={aiReady.done}
            onOpen={openAiReadyCard}
            onPrimary={onAiReadyPrimary}
            onSecondary={onAiReadySecondary}
          />
        ) : null}
        {showNeedsYou ? (
          <ActionsNeededSection
            items={needsYouItems}
            dismissableCount={actionsNeededDismissableCount}
            onMarkAllRead={onDismissAllActions}
          />
        ) : null}
        {!showSkeleton && showQuietNextCard && quietNextAction ? (
          <BusinessQuietHomeNextActionCard
            action={quietNextAction}
            onAction={onQuietNextAction}
            onDismiss={onQuietNextDismiss}
          />
        ) : null}

        {/* Suspension / Stripe setup — also in quiet home (not only fulfillment). */}
        {!showSkeleton && !setupMode && verificationStatus ? (
          <BusinessVerificationBanner
            statusOverride={verificationStatus}
            loadingOverride={verificationLoading}
            onRefreshStatus={onRefreshVerification}
            mainInterest={mainInterest}
          />
        ) : null}

        {!showSkeleton && fulfillmentMode && readinessSteps.length > 0 ? (
          <BusinessStoreReadinessCard
            steps={readinessSteps}
            onStepPress={onReadinessStepPress}
          />
        ) : null}

        {/* —— Quiet: exceptions —— */}
        {!showSkeleton && !setupMode && exceptionModules.length > 0 ? (
          <>
            <Text
              style={[
                typography.overline,
                styles.sectionLabel,
                { color: colors.text.secondary, marginTop: 8 },
              ]}
            >
              {t(
                'business.dashboard.sections.exceptions',
                'Cash & delivery exceptions'
              )}
            </Text>
            {exceptionModules.map((m) => (
              <BusinessModuleCard key={m.id} module={m} loading={loading} />
            ))}
          </>
        ) : null}

        {/* —— Quiet: compact catalog shortcuts —— */}
        {!showSkeleton && quietHomeMode ? (
          <>
            <Text
              style={[
                typography.overline,
                styles.sectionLabel,
                { color: colors.text.secondary, marginTop: 8 },
              ]}
            >
              {t('business.dashboard.sections.catalog', 'Catalog & locations')}
            </Text>
            {quietCatalogModules.map((m) => (
              <BusinessModuleCard key={m.id} module={m} loading={loading} />
            ))}
          </>
        ) : null}

        {/* —— Fulfillment: full modules —— */}
        {!showSkeleton && fulfillmentMode ? (
          <>
            {deliveryModules.length > 0 ? (
              <>
                <Text
                  style={[
                    typography.overline,
                    styles.sectionLabel,
                    { color: colors.text.secondary },
                  ]}
                >
                  {t(
                    'business.dashboard.sections.ordersAndDelivery',
                    'Orders & delivery'
                  )}
                </Text>
                {deliveryModules.map((m) => (
                  <BusinessModuleCard key={m.id} module={m} loading={loading} />
                ))}
              </>
            ) : null}
            <Text
              style={[
                typography.overline,
                styles.sectionLabel,
                { color: colors.text.secondary, marginTop: 8 },
              ]}
            >
              {t('business.dashboard.sections.catalog', 'Catalog & locations')}
            </Text>
            {catalogModules.map((m) => (
              <BusinessModuleCard key={m.id} module={m} loading={loading} />
            ))}
            <BusinessPreviewStoreCta
              visible={showPreviewStoreCta}
              onPress={onPreviewStore}
            />
          </>
        ) : null}

        {/* —— Below the fold: growth, tips, wallet, promo, referral —— */}
        {!showSkeleton && !setupMode ? (
          <>
            <BusinessFirstReelCta
              visible={!!showFirstReelCta}
              onPress={onCreateFirstReel}
              onDismiss={onDismissFirstReelCta}
            />
            <BusinessReelsPerformanceCta
              visible={!!showReelsPerformanceCta}
              views={reelViewCount}
              likes={reelLikeCount}
              onPress={onOpenMyReels}
            />
            <BusinessStoreReachCard
              productViews={totalProductViews}
              metricsLoading={
                initialLoading ||
                (loading && totalProductViews == null)
              }
              compact={fulfillmentMode}
              onShare={() => void onShareStorefront()}
              onPreview={onPreviewStore}
              onOpenInsights={onOpenInsights}
            />
            <BusinessCatalogHealthCard
              health={catalogHealth}
              compact={fulfillmentMode}
              onPrimary={onCatalogHealthPrimary}
            />
            {fulfillmentMode && merchantTip ? (
              <BusinessMerchantTipCard
                tip={merchantTip}
                onAction={onMerchantTipAction}
                onDismiss={onMerchantTipDismiss}
              />
            ) : null}
          </>
        ) : null}

        {creditSummary.totalRemaining > 0 ? (
          <StoreCreditsSnapshot
            grants={usableCredits}
            totalRemaining={creditSummary.totalRemaining}
            currency={creditSummary.currency}
            nearestExpiry={creditSummary.nearestExpiry}
            primaryGrant={creditSummary.primaryGrant}
            onShop={onShopCredits}
            onViewDetails={() => navigation.navigate('UserPurchaseCredits')}
          />
        ) : null}

        {showWalletSnapshot ? (
          <ReferralPayoutSnapshot
            availableBalance={walletAvailable}
            balanceCurrency={displayCurrency}
            projectedAmount={referralPayout?.projectedAmount ?? 0}
            projectedCurrency={referralPayout?.currency ?? displayCurrency}
            onOpenWallet={() => navigation.navigate('BusinessAccounts')}
          />
        ) : null}

        {!showSkeleton ? <LaunchPromoBanner /> : null}

        {!showSkeleton && adminModules.length > 0 ? (
          <>
            <Text
              style={[
                typography.overline,
                styles.sectionLabel,
                { color: colors.text.secondary, marginTop: 8 },
              ]}
            >
              {t('business.dashboard.sections.admin', 'Admin')}
            </Text>
            {adminModules.map((m) => (
              <BusinessModuleCard key={m.id} module={m} loading={loading} />
            ))}
          </>
        ) : null}

        {!showSkeleton ? <BusinessReferralCodeCard /> : null}
      </ScrollView>
      <MobilePaymentPhoneChooserSheet
        visible={chooserOpen}
        phones={phones}
        verificationMethod={verificationMethod}
        verifyFirst={mobilePaymentPhoneCtaVariant === 'confirm'}
        explain={
          mobilePaymentPhoneCtaVariant === 'confirm'
            ? verificationMethod !== 'transaction'
              ? t(
                  'mobilePaymentPhone.chooseExplainQuestion',
                  'Confirm the number that receives your Mobile Money payouts, or add a new one.'
                )
              : t(
                  'mobilePaymentPhone.dashboardChooseExplain',
                  'We need to verify that this phone number can receive Mobile Money payments. Verify an existing number, or add a new one.'
                )
            : t(
                'mobilePaymentPhone.chooseExplain',
                'Choose a verified mobile money number to link, or add a new one.'
              )
        }
        onDismiss={onDismissPhoneChooser}
        onSelect={onSelectDashboardPhone}
        onVerify={onVerifyChooserPhone}
        onAddNew={onAddDashboardPhone}
      />
      <MobilePaymentPhoneVerifyModal
        visible={phoneModalOpen}
        mode={phoneModalMode}
        initialPhone={phoneModalInitial}
        onDismiss={onDismissMobilePaymentPhoneVerify}
        onCompleted={onMobilePaymentPhoneVerified}
      />
      <BusinessGoLiveCelebration
        visible={goLiveOpen}
        mainInterest={mainInterest}
        onPreviewStore={onGoLivePreviewStore}
        onAddProduct={onGoLiveAddProduct}
        onDismiss={onDismissGoLive}
      />
      <ActiveOrderCtaHost
        order={activeOrderCtaOrder}
        requestId={activeOrderCtaRequestId}
        onSuccess={onActiveOrderCtaSuccess}
      />
    </>
  );
}

const styles = StyleSheet.create({
  scrollContent: { flexGrow: 1 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
    paddingRight: 4,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusChip: { alignSelf: 'center' },
  sectionLabel: { marginBottom: 12, letterSpacing: 1 },
  errorBox: { marginBottom: 16 },
});
