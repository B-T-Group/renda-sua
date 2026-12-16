import React from 'react';
import { useTranslation } from 'react-i18next';
import { formatMoney } from '../../utils/money';
import type { PayoutBlockAmount } from '../../utils/stripePayoutBlock';
import { NoticeBanner } from '../common/NoticeBanner';

// Warning gold with dark gold text; the action stays brand blue.
const GOLD = '#F5B91E';
const GOLD_TEXT = '#7A5200';
const PRIMARY = '#0A4FB5';

type Props = {
  block: PayoutBlockAmount[] | null;
  onAction: () => void;
  loading?: boolean;
};

/**
 * Presentational banner: Stripe-rail earnings are waiting in a wallet because
 * Stripe needs more details. One action continues the Stripe Connect setup.
 */
export function StripePayoutBanner({ block, onAction, loading }: Props) {
  const { t } = useTranslation();
  if (!block || block.length === 0) return null;
  const amount = block.map((b) => formatMoney(b.amount, b.currency)).join(' + ');
  return (
    <NoticeBanner
      testID="stripe-payout-banner"
      tone="warning"
      icon="alert-circle-outline"
      accentColor={GOLD}
      iconColor={GOLD_TEXT}
      actionColor={PRIMARY}
      title={t('stripe.connect.payoutBanner.title', 'Finish your Stripe verification to receive {{amount}}', {
        amount,
      })}
      message={t(
        'stripe.connect.payoutBanner.helper',
        'Stripe needs a few more details before we can send your earnings.'
      )}
      actionLabel={t('stripe.connect.payoutBanner.action', 'Finish verification')}
      onAction={onAction}
      actionLoading={loading}
      style={{ marginBottom: 16 }}
    />
  );
}
