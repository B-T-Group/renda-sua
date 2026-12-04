import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useStore } from '../../stores/RootStore';
import { useProfileMe } from '../useProfileMe';
import { usePurchaseCredits } from '../usePurchaseCredits';
import type { ActionNeededItemProps } from '../../components/common/ActionNeededItem';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { purchaseCreditShopTarget } from '../../utils/purchaseCredits';
import {
  daysUntil,
  promoIdentificationDays,
  resolveTodoTips,
  resolveTodoVerificationStep,
  todoActionItems,
  todoProgress,
  todoTipNudgeKey,
  type ResolvedTodoTip,
  type TodoProgress,
  type TodoTipId,
} from '../../utils/businessTodoChecklist';
import type { useBusinessDashboardScreen } from './useBusinessDashboardScreen';

type DashboardProps = ReturnType<typeof useBusinessDashboardScreen>;
type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

export type TodoTipCard = {
  id: TodoTipId;
  icon: string;
  title: string;
  body: string;
  cta: string;
  /** catalog_goal only. */
  progress?: { current: number; target: number };
  onAction: () => void;
  onDismiss: () => void;
};

export type BusinessTodoChecklist = {
  /** Checklist rows, most urgent first. */
  rows: ActionNeededItemProps[];
  tips: TodoTipCard[];
  progress: TodoProgress;
  /** AI cleanup / reel results waiting (rendered by AiReadyCardsSection). */
  aiReadyOpen: boolean;
  /** Nothing left and no tips. */
  allDone: boolean;
  /** Already-translated names of what is left, for Home's summary card. */
  headlines: string[];
  /** Rows left plus tips, for Home's summary card. */
  summaryCount: number;
  dismissableCount: number;
};

/**
 * One source for the To-do page and Home's summary: the checklist (steps plus
 * open work), progress, and a few dismissible tips. Callers must be observers
 * because eligibility reads the MobX FTUE store.
 */
export function useBusinessTodoChecklist(
  props: DashboardProps,
  opts: { withCredits?: boolean } = {}
): BusinessTodoChecklist {
  const { t } = useTranslation();
  const navigation = useNavigation<Nav>();
  const { ftue } = useStore();
  const { me } = useProfileMe();
  const credits = usePurchaseCredits(!!opts.withCredits);
  const {
    setupMode,
    aggregates,
    mainInterest,
    hasAnyItem,
    verificationStatus,
    actionsNeededItems,
    aiReady,
    showIdReviewCard,
    showMobilePaymentPhoneCta,
    onSetupUploadId,
    onSetupPayouts,
    onSetupSignAgreement,
    onSetupAddProduct,
    onSetupViewItems,
    onSetupRefresh,
    onShareStorefront,
    onOpenMobilePaymentPhoneVerify,
    actionsNeededDismissableCount,
  } = props;

  const aiReadyOpen = !setupMode && aiReady.cards.length > 0;
  const kindWord = mainInterest === 'rent_items' ? 'Rent' : mainInterest === 'both' ? 'Both' : 'Sell';

  const verificationStep = setupMode
    ? null
    : resolveTodoVerificationStep({
        status: verificationStatus,
        showIdReview: showIdReviewCard,
        showMmPhoneConfirm: showMobilePaymentPhoneCta,
      });
  const promoDays = setupMode ? null : promoIdentificationDays(verificationStatus);

  const events = todoActionItems(actionsNeededItems, { aiCoversCleanup: aiReady.coversCleanupRow });
  const alerts = events.filter((item) => item.kind === 'order_alerts');
  const work = events.filter((item) => item.kind !== 'order_alerts');

  const verificationRow = ((): ActionNeededItemProps | null => {
    if (!verificationStep) return null;
    const next = verificationStatus?.nextAction;
    switch (verificationStep) {
      case 'cannot_accept_orders':
        return {
          kind: 'todo_verification',
          icon: 'shield-alert-outline',
          priority: 'critical',
          title: t('business.todo.verify.blockedTitle', 'Finish verification'),
          subtitle:
            next === 'upload_id'
              ? t('business.todo.verify.uploadId', 'Upload your ID so your store can take orders.')
              : next === 'verify_mobile_payment_phone'
                ? t('business.todo.verify.confirmPhone', 'Confirm your Mobile Money number.')
                : next === 'setup_stripe_connect'
                  ? t('business.todo.verify.payouts', 'Set up payouts to start taking orders.')
                  : next === 'sign_agreement'
                    ? t('business.todo.verify.agreement', 'Sign the merchant agreement.')
                    : t('business.todo.verify.generic', 'Check what is missing to start selling.'),
          onPress: () => {
            if (next === 'upload_id') onSetupUploadId();
            else if (next === 'verify_mobile_payment_phone') onOpenMobilePaymentPhoneVerify();
            else if (next === 'setup_stripe_connect') onSetupPayouts();
            else if (next === 'sign_agreement') onSetupSignAgreement();
            else void onSetupRefresh();
          },
        };
      case 'setup_stripe_connect':
        return {
          kind: 'todo_verification',
          icon: 'bank-outline',
          priority: 'high',
          title: t('business.todo.verify.payoutsTitle', 'Set up payouts'),
          subtitle: t('business.todo.verify.payoutsBody', 'Add your payout details to get paid.'),
          onPress: onSetupPayouts,
        };
      case 'id_review':
        return {
          kind: 'todo_verification',
          icon: 'card-account-details-outline',
          priority: 'high',
          title: t('business.todo.verify.idTitle', 'Check your ID'),
          subtitle: t('business.todo.verify.idBody', 'Your ID is under review or needs another look.'),
          onPress: onSetupUploadId,
        };
      case 'confirm_mm_phone':
      default:
        return {
          kind: 'todo_verification',
          icon: 'cellphone-check',
          priority: 'high',
          title: t('business.todo.verify.phoneTitle', 'Confirm your Mobile Money number'),
          subtitle: t('business.todo.verify.phoneBody', 'We use it to pay you out.'),
          onPress: onOpenMobilePaymentPhoneVerify,
        };
    }
  })();

  const promoRow: ActionNeededItemProps | null =
    promoDays == null
      ? null
      : {
          kind: 'todo_promo_identification',
          icon: 'tag-check-outline',
          priority: 'high',
          title: t('business.todo.promoId.title', 'Complete identification'),
          subtitle: t(
            'business.launchPromo.identifyReminder',
            'Complete identification within {{days}} days to keep this promo.',
            { days: promoDays }
          ),
          onPress: onSetupUploadId,
        };

  const firstListingRow: ActionNeededItemProps | null =
    setupMode || hasAnyItem
      ? null
      : {
          kind: 'todo_first_listing',
          icon: 'plus-box-outline',
          priority: 'high',
          title: t(`business.todo.firstListing.title${kindWord}`, 'Add your first product'),
          subtitle: t('business.todo.firstListing.body', 'Your store needs one live listing to be found.'),
          onPress: onSetupAddProduct,
        };

  const rows: ActionNeededItemProps[] = [
    ...alerts,
    ...(verificationRow ? [verificationRow] : []),
    ...(promoRow ? [promoRow] : []),
    ...(firstListingRow ? [firstListingRow] : []),
    ...work,
  ];

  const progress = todoProgress(
    [alerts.length === 0, verificationRow == null, setupMode || hasAnyItem],
    (promoRow ? 1 : 0) + work.length + (aiReadyOpen ? 1 : 0)
  );

  // —— Tips ——
  const creditsExpireInDays = opts.withCredits ? daysUntil(credits.summary.nearestExpiry) : null;
  const resolved: ResolvedTodoTip[] = setupMode
    ? []
    : resolveTodoTips({
        aggregates,
        mainInterest,
        aiTokens: me?.business?.ai_tokens ?? 0,
        tipsRemindersEnabled: aggregates?.tipsRemindersEnabled !== false,
        creditsExpireInDays,
        isNudgeEligible: (key) => ftue.isNudgeEligible(key),
      });

  const shown = useRef<Set<string>>(new Set());
  const resolvedKey = resolved.map((tip) => tip.id).join('|');
  useEffect(() => {
    for (const id of resolvedKey ? resolvedKey.split('|') : []) {
      if (shown.current.has(id)) continue;
      shown.current.add(id);
      void ftue.markNudgeShown(todoTipNudgeKey(id as TodoTipId));
    }
  }, [ftue, resolvedKey]);

  const onShopCredits = useCallback(() => {
    const grant = credits.summary.primaryGrant;
    const target = grant ? purchaseCreditShopTarget(grant) : { kind: 'browse' as const };
    if (target.kind === 'store') {
      navigation.navigate('StoreDetail', { businessId: target.businessId });
    } else if (target.kind === 'partners') {
      navigation.navigate('StoresList', { partnersOnly: true });
    } else {
      navigation.navigate('StoresList');
    }
  }, [credits.summary.primaryGrant, navigation]);

  const tips = resolved.map((tip): TodoTipCard => {
    const key = todoTipNudgeKey(tip.id);
    const base = { id: tip.id, onDismiss: () => void ftue.dismissNudge(key) };
    const act = (go: () => void) => () => {
      void ftue.convertNudge(key);
      go();
    };
    switch (tip.id) {
      case 'restock_top_viewed':
        return {
          ...base,
          icon: 'package-variant-closed-remove',
          title: t('business.todo.tips.restock.title', 'Restock a popular item'),
          body: t('business.todo.tips.restock.body', 'Buyers are viewing something that is out of stock.'),
          cta: t('business.todo.tips.restock.cta', 'Manage inventory'),
          onAction: act(onSetupViewItems),
        };
      case 'catalog_goal':
        return {
          ...base,
          icon: 'package-variant',
          title: t(`business.todo.tips.catalog.title${kindWord}`, 'Add products'),
          body: t('business.todo.tips.catalog.body', '{{approved}} of {{target}} live. Fuller catalogs get more discovery.', {
            approved: tip.approved ?? 0,
            target: tip.target ?? 10,
          }),
          cta: t(`business.todo.tips.catalog.cta${kindWord}`, 'Add a product'),
          progress: { current: tip.approved ?? 0, target: tip.target ?? 10 },
          onAction: act(onSetupAddProduct),
        };
      case 'share_store':
        return {
          ...base,
          icon: 'share-variant-outline',
          title: t('business.todo.tips.share.title', 'Share your store'),
          body: t('business.todo.tips.share.body', 'Few people have seen your store yet. Send your link to customers.'),
          cta: t('business.todo.tips.share.cta', 'Share store'),
          onAction: act(() => void onShareStorefront()),
        };
      case 'logo':
        return {
          ...base,
          icon: 'image-plus-outline',
          title: t('business.todo.tips.logo.title', 'Add your logo'),
          body: t('business.todo.tips.logo.body', 'A logo helps buyers recognize your store.'),
          cta: t('business.todo.tips.logo.cta', 'Add logo'),
          onAction: act(() => navigation.navigate('BusinessLocationsList')),
        };
      case 'hours':
        return {
          ...base,
          icon: 'clock-outline',
          title: t('business.todo.tips.hours.title', 'Set opening hours'),
          body: t('business.todo.tips.hours.body', 'Tell customers when you’re open.'),
          cta: t('business.todo.tips.hours.cta', 'Set hours'),
          onAction: act(() => navigation.navigate('BusinessLocationsList')),
        };
      case 'offer_rentals':
        return {
          ...base,
          icon: 'calendar-clock-outline',
          title: t('business.todo.tips.offerRentals.title', 'Also offer rentals?'),
          body: t('business.todo.tips.offerRentals.body', 'Reach customers who want to rent instead of buy.'),
          cta: t('business.todo.tips.offerRentals.cta', 'Add a rental'),
          onAction: act(() => navigation.navigate('BusinessAddRentalFromImage')),
        };
      case 'offer_sale_items':
        return {
          ...base,
          icon: 'storefront-outline',
          title: t('business.todo.tips.offerSale.title', 'Also sell products?'),
          body: t('business.todo.tips.offerSale.body', 'Add items buyers can order and have delivered.'),
          cta: t('business.todo.tips.offerSale.cta', 'Add a product'),
          onAction: act(() => navigation.navigate('BusinessAddItemFromImage')),
        };
      case 'ai_photos_pending':
        return {
          ...base,
          icon: 'creation',
          title: t('business.todo.tips.aiPhotos.title', 'Clean up product photos'),
          body: t('business.todo.tips.aiPhotos.body', 'Some photos look better with AI cleanup. You have tokens ready.'),
          cta: t('business.todo.tips.aiPhotos.cta', 'Clean up photos'),
          onAction: act(onSetupViewItems),
        };
      case 'ai_tokens_empty':
        return {
          ...base,
          icon: 'creation',
          title: t('business.todo.tips.aiTokens.title', 'Get more AI tokens'),
          body: t('business.todo.tips.aiTokens.body', 'You’re out of tokens and some photos could use cleanup.'),
          cta: t('business.todo.tips.aiTokens.cta', 'Buy AI tokens'),
          onAction: act(() => navigation.navigate('BusinessAiTokens')),
        };
      case 'credits_expiring':
      default:
        return {
          ...base,
          icon: 'ticket-percent-outline',
          title: t('business.todo.tips.credits.title', 'Use your store credits'),
          body: t('business.todo.tips.credits.body', 'Your credits expire in {{count}} day.', {
            count: Math.max(0, creditsExpireInDays ?? 0),
          }),
          cta: t('business.todo.tips.credits.cta', 'Shop with credits'),
          onAction: act(onShopCredits),
        };
    }
  });

  const dismissableRows = work.length;
  const headlines = [...rows.map((row) => row.title), ...tips.map((tip) => tip.title)];

  return {
    rows,
    tips,
    progress,
    aiReadyOpen,
    allDone: progress.left === 0 && tips.length === 0,
    headlines,
    summaryCount: progress.left + tips.length,
    dismissableCount: Math.min(dismissableRows, actionsNeededDismissableCount ?? dismissableRows),
  };
}
