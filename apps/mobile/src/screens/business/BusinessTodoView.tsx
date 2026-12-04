import React, { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../../contexts/ThemeContext';
import { usePostSignupCreditShopNavigation } from '../../hooks/usePostSignupCreditShopNavigation';
import { useBusinessTodoChecklist } from '../../hooks/business/useBusinessTodoChecklist';
import { BusinessPreviewStoreCta } from '../../components/business/BusinessPreviewStoreCta';
import { BusinessSetupChecklist } from '../../components/business/BusinessSetupChecklist';
import { BusinessVerificationBanner } from '../../components/business/BusinessVerificationBanner';
import { AiReadyCardsSection } from '../../components/business/AiReadyCardsSection';
import {
  TodoEmptyState,
  TodoProgressHeader,
  TodoRow,
  TodoSectionLabel,
  TodoTip,
} from '../../components/business/todo/BusinessTodoParts';
import { DashboardSkeleton } from '../../components/common/DashboardSkeleton';
import type { AiReadyCard } from '../../utils/aiReady/aiReadyCards';
import { isStoreSuspended, showTodoProgress } from '../../utils/businessTodoChecklist';
import { MobilePaymentPhoneChooserSheet } from '../../components/dialogs/MobilePaymentPhoneChooserSheet';
import { MobilePaymentPhoneVerifyModal } from '../../components/dialogs/MobilePaymentPhoneVerifyModal';
import type { useBusinessDashboardScreen } from '../../hooks/business/useBusinessDashboardScreen';
import type { BusinessRootStackParamList } from '../../navigation/types';

type Props = ReturnType<typeof useBusinessDashboardScreen> & {
  onOpenNotifications?: () => void;
  notificationsUnreadCount?: number;
  onDismissAllActions?: () => void;
};

/**
 * To-do: a short checklist of what only the merchant can do, with progress, plus
 * a few dismissible tips. Items disappear as they are done. What is happening
 * now (orders, today, store status) lives on Home; settings live in Menu.
 */
function BusinessTodoViewBase(props: Props) {
  const {
    initialLoading,
    refreshing,
    error,
    setupMode,
    mainInterest,
    hasAnyItem,
    showSetupPreviewStore,
    onSetupSignAgreement,
    onSetupPayouts,
    onSetupUploadId,
    onSetupAddProduct,
    onSetupManageLocations,
    onSetupViewItems,
    onSetupRefresh,
    onPreviewStore,
    onRefresh,
    retry,
    verificationStatus,
    verificationLoading,
    onRefreshVerification,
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
    aiReady,
  } = props;
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  usePostSignupCreditShopNavigation(true);

  const checklist = useBusinessTodoChecklist(props, { withCredits: true });

  const showSkeleton =
    !error && ((setupMode && !verificationStatus) || (!setupMode && initialLoading));
  const ready = !showSkeleton && !error && !setupMode;
  const suspended = isStoreSuspended(verificationStatus);
  const hasNeedsYou = checklist.rows.length > 0 || checklist.aiReadyOpen;
  const goHome = useCallback(() => navigation.goBack(), [navigation]);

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
      void (card.type === 'cleanup' ? aiReady.acceptCleanup(card.id) : aiReady.keepReel(card.id)),
    [aiReady]
  );
  const onAiReadySecondary = useCallback(
    (card: AiReadyCard) =>
      void (card.type === 'cleanup' ? aiReady.rejectCleanup(card.id) : aiReady.hideReel(card.id)),
    [aiReady]
  );

  return (
    <>
      <ScrollView
        testID="business-todo"
        style={{ flex: 1, backgroundColor: colors.pageBackground }}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: 16, paddingBottom: insets.bottom + 24, paddingHorizontal: 16 },
        ]}
        alwaysBounceVertical
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            colors={[colors.primary.main]}
            tintColor={colors.primary.main}
          />
        }
      >
        {error ? (
          <View style={styles.errorBox}>
            <Text style={{ color: colors.error.main, marginBottom: 12 }}>{error}</Text>
            <Button mode="contained" onPress={() => void retry()}>
              {t('common.retry', 'Retry')}
            </Button>
          </View>
        ) : null}

        {showSkeleton ? <DashboardSkeleton variant="business" rows={4} /> : null}

        {/* —— Setup mode: the go-live checklist —— */}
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
          <BusinessPreviewStoreCta visible={showSetupPreviewStore && !error} onPress={onPreviewStore} />
        ) : null}

        {/* —— Live store: suspension is a status, not a task —— */}
        {ready && suspended && verificationStatus ? (
          <BusinessVerificationBanner
            statusOverride={verificationStatus}
            loadingOverride={verificationLoading}
            onRefreshStatus={onRefreshVerification}
            mainInterest={mainInterest}
          />
        ) : null}

        {ready ? (
          <>
            {showTodoProgress(checklist.progress, checklist.tips.length) ? (
            <TodoProgressHeader progress={checklist.progress} tipCount={checklist.tips.length} />
          ) : null}

            {hasNeedsYou ? (
              <>
                <TodoSectionLabel
                  label={t('business.todo.section.needsYou', 'Needs you')}
                  trailing={
                    checklist.dismissableCount > 0 && onDismissAllActions ? (
                      <Pressable onPress={onDismissAllActions} accessibilityRole="button" hitSlop={8}>
                        <Text variant="bodySmall" style={{ color: colors.primary.main, fontWeight: '600' }}>
                          {t('actionsNeeded.markAllDone', 'Dismiss all')}
                        </Text>
                      </Pressable>
                    ) : null
                  }
                />
                {checklist.aiReadyOpen ? (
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
                {checklist.rows.map((row) => (
                  <TodoRow key={row.kind} {...row} />
                ))}
              </>
            ) : null}

            {checklist.tips.length > 0 ? (
              <>
                <TodoSectionLabel label={t('business.todo.section.tips', 'Tips')} />
                {checklist.tips.map((tip) => (
                  <TodoTip key={tip.id} tip={tip} />
                ))}
              </>
            ) : null}

            {checklist.allDone && props.aggregates ? <TodoEmptyState onGoHome={goHome} /> : null}
          </>
        ) : null}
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
    </>
  );
}

export const BusinessTodoView = observer(BusinessTodoViewBase);

const styles = StyleSheet.create({
  scrollContent: { flexGrow: 1 },
  errorBox: { marginBottom: 16 },
});
