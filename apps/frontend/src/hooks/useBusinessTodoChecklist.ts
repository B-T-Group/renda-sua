import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { BusinessVerificationStatus } from './useBusinessVerification';
import type { DashboardAggregates } from './useDashboardAggregates';
import {
  loadTipState,
  promoIdentificationDays,
  resolveTodoTips,
  resolveTodoVerificationStep,
  isTipEligible,
  saveTipState,
  todoActionItems,
  todoProgress,
  todoTipNudgeKey,
  withTipConverted,
  withTipDismissed,
  type TipState,
  type TodoProgress,
  type TodoTipId,
} from '../utils/businessTodoChecklist';

export type TodoIconKey =
  | 'verify'
  | 'payouts'
  | 'id'
  | 'phone'
  | 'promo'
  | 'add'
  | 'rejected'
  | 'proposal'
  | 'transfer'
  | 'photos'
  | 'generic'
  | 'restock'
  | 'share'
  | 'logo'
  | 'hours'
  | 'rentals'
  | 'sale';

export type TodoRowModel = {
  kind: string;
  title: string;
  subtitle?: string;
  icon: TodoIconKey;
  count?: number;
  priority: 'critical' | 'high' | 'normal';
  onClick: () => void;
};

export type TodoTipModel = {
  id: TodoTipId;
  icon: TodoIconKey;
  title: string;
  body: string;
  cta: string;
  progress?: { current: number; target: number };
  onAction: () => void;
  onDismiss: () => void;
};

export type BusinessTodoChecklist = {
  rows: TodoRowModel[];
  tips: TodoTipModel[];
  progress: TodoProgress;
  aiReadyOpen: boolean;
  allDone: boolean;
  headlines: string[];
  summaryCount: number;
};

type ActionItem = { kind?: string; title: string; count: number };

export type BusinessTodoChecklistInput = {
  userId?: string;
  businessId?: string;
  setupMode: boolean;
  aggregates: DashboardAggregates | null | undefined;
  mainInterest: string;
  hasAnyItem: boolean;
  verificationStatus: BusinessVerificationStatus | null | undefined;
  showIdReview: boolean;
  showMmPhoneConfirm: boolean;
  actionItems: ActionItem[];
  aiReadyCardCount: number;
  aiTokens: number;
  /** First incoming location transfer, so its row can open the right request. */
  transferRequestId?: string;
  onRefreshVerification?: () => void | Promise<void>;
  onShare: () => void;
};

const ROW_BY_KIND: Record<
  string,
  { icon: TodoIconKey; subtitleKey: string; subtitle: string; path: (input: { rental: boolean; transferId?: string }) => string }
> = {
  item_rejected: {
    icon: 'rejected',
    subtitleKey: 'business.todo.rows.rejected',
    subtitle: 'Fix and resubmit so they can go live.',
    path: () => '/business/items?moderation=rejected',
  },
  rental_rejected: {
    icon: 'rejected',
    subtitleKey: 'business.todo.rows.rejected',
    subtitle: 'Fix and resubmit so they can go live.',
    path: () => '/business/rentals/catalog?moderation=rejected',
  },
  item_proposal_pending: {
    icon: 'proposal',
    subtitleKey: 'business.todo.rows.proposal',
    subtitle: 'Review the improvements AI proposed.',
    path: () => '/business/items',
  },
  rental_proposal_pending: {
    icon: 'proposal',
    subtitleKey: 'business.todo.rows.proposal',
    subtitle: 'Review the improvements AI proposed.',
    path: () => '/business/rentals/catalog',
  },
  location_transfer_pending: {
    icon: 'transfer',
    subtitleKey: 'business.todo.rows.transfer',
    subtitle: 'Accept or decline the transfer.',
    path: ({ transferId }) =>
      transferId ? `/business/locations?transferRequestId=${transferId}` : '/business/locations',
  },
  ai_image_cleanup_ready: {
    icon: 'photos',
    subtitleKey: 'business.todo.rows.photos',
    subtitle: 'Review and keep the cleaned-up photos.',
    path: () => '/business/items',
  },
};

/**
 * Same checklist as the mobile To-do: steps and open work with progress, plus
 * a few dismissible tips. Tip memory is kept per user in localStorage.
 */
export function useBusinessTodoChecklist(input: BusinessTodoChecklistInput): BusinessTodoChecklist {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [tipState, setTipState] = useState<TipState>(() => loadTipState(input.userId));
  useEffect(() => setTipState(loadTipState(input.userId)), [input.userId]);

  const updateTips = useCallback(
    (fn: (state: TipState) => TipState) => {
      setTipState((prev) => {
        const next = fn(prev);
        saveTipState(input.userId, next);
        return next;
      });
    },
    [input.userId]
  );

  const { setupMode, aggregates, mainInterest, hasAnyItem, verificationStatus } = input;
  const rental = mainInterest === 'rent_items';
  const kindWord = rental ? 'Rent' : mainInterest === 'both' ? 'Both' : 'Sell';
  const aiReadyOpen = !setupMode && input.aiReadyCardCount > 0;

  const verificationStep = setupMode
    ? null
    : resolveTodoVerificationStep({
        status: verificationStatus,
        showIdReview: input.showIdReview,
        showMmPhoneConfirm: input.showMmPhoneConfirm,
      });
  const promoDays = setupMode ? null : promoIdentificationDays(verificationStatus);
  const events = todoActionItems(input.actionItems, { aiCoversCleanup: input.aiReadyCardCount > 0 });

  const verificationRow = ((): TodoRowModel | null => {
    if (!verificationStep) return null;
    const next = verificationStatus?.nextAction;
    if (verificationStep === 'cannot_accept_orders') {
      return {
        kind: 'todo_verification',
        icon: 'verify',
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
        onClick: () => {
          if (next === 'upload_id') navigate('/business/documents');
          else if (next === 'verify_mobile_payment_phone') navigate('/business/locations');
          else if (next === 'setup_stripe_connect') navigate('/business/payments');
          else void input.onRefreshVerification?.();
        },
      };
    }
    if (verificationStep === 'setup_stripe_connect') {
      return {
        kind: 'todo_verification',
        icon: 'payouts',
        priority: 'high',
        title: t('business.todo.verify.payoutsTitle', 'Set up payouts'),
        subtitle: t('business.todo.verify.payoutsBody', 'Add your payout details to get paid.'),
        onClick: () => navigate('/business/payments'),
      };
    }
    if (verificationStep === 'id_review') {
      return {
        kind: 'todo_verification',
        icon: 'id',
        priority: 'high',
        title: t('business.todo.verify.idTitle', 'Check your ID'),
        subtitle: t('business.todo.verify.idBody', 'Your ID is under review or needs another look.'),
        onClick: () => navigate('/business/documents'),
      };
    }
    return {
      kind: 'todo_verification',
      icon: 'phone',
      priority: 'high',
      title: t('business.todo.verify.phoneTitle', 'Confirm your Mobile Money number'),
      subtitle: t('business.todo.verify.phoneBody', 'We use it to pay you out.'),
      onClick: () => navigate('/business/locations'),
    };
  })();

  const promoRow: TodoRowModel | null =
    promoDays == null
      ? null
      : {
          kind: 'todo_promo_identification',
          icon: 'promo',
          priority: 'high',
          title: t('business.todo.promoId.title', 'Complete identification'),
          subtitle: t(
            'business.launchPromo.identifyReminder',
            'Complete identification within {{days}} days to keep this promo.',
            { days: promoDays }
          ),
          onClick: () => navigate('/business/documents'),
        };

  const addPath = rental ? '/business/onboarding/add-rental-item' : '/business/onboarding/first-sale-item';
  const firstListingRow: TodoRowModel | null =
    setupMode || hasAnyItem
      ? null
      : {
          kind: 'todo_first_listing',
          icon: 'add',
          priority: 'high',
          title: t(`business.todo.firstListing.title${kindWord}`, 'Add your first product'),
          subtitle: t('business.todo.firstListing.body', 'Your store needs one live listing to be found.'),
          onClick: () => navigate(addPath),
        };

  const workRows: TodoRowModel[] = events.flatMap((item): TodoRowModel[] => {
    const def = item.kind ? ROW_BY_KIND[item.kind] : undefined;
    if (!def) return [];
    return [
      {
        kind: item.kind as string,
        icon: def.icon,
        title: item.title,
        subtitle: t(def.subtitleKey, def.subtitle),
        count: item.count,
        priority: item.kind === 'location_transfer_pending' ? 'high' : 'normal',
        onClick: () => navigate(def.path({ rental, transferId: input.transferRequestId })),
      },
    ];
  });

  const rows: TodoRowModel[] = [
    ...(verificationRow ? [verificationRow] : []),
    ...(promoRow ? [promoRow] : []),
    ...(firstListingRow ? [firstListingRow] : []),
    ...workRows,
  ];
  const progress = todoProgress(
    [verificationRow == null, setupMode || hasAnyItem],
    (promoRow ? 1 : 0) + workRows.length + (aiReadyOpen ? 1 : 0)
  );

  const resolved = setupMode
    ? []
    : resolveTodoTips({
        aggregates,
        mainInterest,
        aiTokens: input.aiTokens,
        tipsRemindersEnabled: aggregates?.tipsRemindersEnabled !== false,
        skip: ['ai_tokens_empty', 'credits_expiring'],
        isNudgeEligible: (key) => isTipEligible(tipState, key),
      });

  const tips = resolved.map((tip): TodoTipModel => {
    const key = todoTipNudgeKey(tip.id);
    const base = { id: tip.id, onDismiss: () => updateTips((s) => withTipDismissed(s, key)) };
    const act = (go: () => void) => () => {
      updateTips((s) => withTipConverted(s, key));
      go();
    };
    switch (tip.id) {
      case 'restock_top_viewed':
        return {
          ...base,
          icon: 'restock',
          title: t('business.todo.tips.restock.title', 'Restock a popular item'),
          body: t('business.todo.tips.restock.body', 'Buyers are viewing something that is out of stock.'),
          cta: t('business.todo.tips.restock.cta', 'Manage inventory'),
          onAction: act(() => navigate(rental ? '/business/rentals/catalog' : '/business/items')),
        };
      case 'catalog_goal':
        return {
          ...base,
          icon: 'add',
          title: t(`business.todo.tips.catalog.title${kindWord}`, 'Add products'),
          body: t('business.todo.tips.catalog.body', '{{approved}} of {{target}} live. Fuller catalogs get more discovery.', {
            approved: tip.approved ?? 0,
            target: tip.target ?? 10,
          }),
          cta: t(`business.todo.tips.catalog.cta${kindWord}`, 'Add a product'),
          progress: { current: tip.approved ?? 0, target: tip.target ?? 10 },
          onAction: act(() => navigate(addPath)),
        };
      case 'share_store':
        return {
          ...base,
          icon: 'share',
          title: t('business.todo.tips.share.title', 'Share your store'),
          body: t('business.todo.tips.share.body', 'Few people have seen your store yet. Send your link to customers.'),
          cta: t('business.todo.tips.share.cta', 'Share store'),
          onAction: act(input.onShare),
        };
      case 'logo':
        return {
          ...base,
          icon: 'logo',
          title: t('business.todo.tips.logo.title', 'Add your logo'),
          body: t('business.todo.tips.logo.body', 'A logo helps buyers recognize your store.'),
          cta: t('business.todo.tips.logo.cta', 'Add logo'),
          onAction: act(() => navigate('/business/locations')),
        };
      case 'hours':
        return {
          ...base,
          icon: 'hours',
          title: t('business.todo.tips.hours.title', 'Set opening hours'),
          body: t('business.todo.tips.hours.body', 'Tell customers when you’re open.'),
          cta: t('business.todo.tips.hours.cta', 'Set hours'),
          onAction: act(() => navigate('/business/locations?edit=hours')),
        };
      case 'offer_rentals':
        return {
          ...base,
          icon: 'rentals',
          title: t('business.todo.tips.offerRentals.title', 'Also offer rentals?'),
          body: t('business.todo.tips.offerRentals.body', 'Reach customers who want to rent instead of buy.'),
          cta: t('business.todo.tips.offerRentals.cta', 'Add a rental'),
          onAction: act(() => navigate('/business/onboarding/add-rental-item')),
        };
      case 'offer_sale_items':
        return {
          ...base,
          icon: 'sale',
          title: t('business.todo.tips.offerSale.title', 'Also sell products?'),
          body: t('business.todo.tips.offerSale.body', 'Add items buyers can order and have delivered.'),
          cta: t('business.todo.tips.offerSale.cta', 'Add a product'),
          onAction: act(() => navigate('/business/onboarding/first-sale-item')),
        };
      case 'ai_photos_pending':
      default:
        return {
          ...base,
          icon: 'photos',
          title: t('business.todo.tips.aiPhotos.title', 'Clean up product photos'),
          body: t('business.todo.tips.aiPhotos.body', 'Some photos look better with AI cleanup. You have tokens ready.'),
          cta: t('business.todo.tips.aiPhotos.cta', 'Clean up photos'),
          onAction: act(() => navigate('/business/items')),
        };
    }
  });

  const headlines = useMemo(
    () => [...rows.map((row) => row.title), ...tips.map((tip) => tip.title)],
    // Titles are the only thing the summary reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows.map((row) => row.title).join('|'), tips.map((tip) => tip.title).join('|')]
  );

  return {
    rows,
    tips,
    progress,
    aiReadyOpen,
    allDone: progress.left === 0 && tips.length === 0,
    headlines,
    summaryCount: progress.left + tips.length,
  };
}
