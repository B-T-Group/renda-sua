import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import type { Order } from '../../types/agent';
import type { FailedDeliveryReturn } from '../../types/failedDeliveryReturn';
import { sellerReturnKind } from '../../utils/failedDeliveryReturn';
import { NoticeBanner } from '../common/NoticeBanner';
import { ReturnSheet } from './ReturnSheet';

type Props = {
  order: Pick<Order, 'id' | 'order_number' | 'order_items' | 'assigned_agent'>;
  ret: FailedDeliveryReturn;
  /** Open the sheet as soon as the screen shows (the push for "agent brought it back"). */
  autoOpen?: boolean;
  style?: object;
};

/** The seller's status card for a failed order's return, plus the answer sheet. */
export function SellerReturnSection({ order, ret, autoOpen = true, style }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const kind = sellerReturnKind(ret);
  const [open, setOpen] = useState(false);
  const opened = useRef(false);

  useEffect(() => {
    if (autoOpen && kind === 'answer' && !opened.current) {
      opened.current = true;
      setOpen(true);
    }
  }, [autoOpen, kind]);

  if (kind === 'none') return null;
  const hub = ret.handover_reference?.trim() || '';

  let banner: ReactNode;
  if (kind === 'awaiting_handover') {
    banner = (
      <NoticeBanner
        tone="info"
        icon="truck-delivery-outline"
        message={t('failedReturn.seller.awaitingHandover')}
        style={style}
      />
    );
  } else if (kind === 'at_hub') {
    banner = (
      <NoticeBanner
        tone="info"
        icon="package-variant-closed"
        message={hub ? t('failedReturn.seller.atHub', { hub }) : t('failedReturn.seller.atHubNoRef')}
        style={style}
      />
    );
  } else if (kind === 'answer') {
    banner = (
      <NoticeBanner
        tone="info"
        icon="package-variant"
        accentColor={colors.primary.main}
        title={t('failedReturn.seller.questionTitle')}
        message={t('failedReturn.seller.questionLead')}
        actionLabel={t('failedReturn.seller.checkItem')}
        onAction={() => setOpen(true)}
        style={style}
      />
    );
  } else {
    const text =
      kind === 'accepted'
        ? t('failedReturn.seller.accepted')
        : kind === 'disputed'
          ? t('failedReturn.seller.disputed')
          : t('failedReturn.seller.closed');
    banner = (
      <NoticeBanner
        tone={kind === 'accepted' ? 'success' : 'info'}
        icon={kind === 'disputed' ? 'message-alert-outline' : undefined}
        message={text}
        style={style}
      />
    );
  }

  // One sheet for the whole life of the card, so it keeps its "done" view after the answer.
  return (
    <>
      {banner}
      <ReturnSheet visible={open} onDismiss={() => setOpen(false)} order={order} ret={ret} />
    </>
  );
}
