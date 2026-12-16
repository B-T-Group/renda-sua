import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import { Alert, AlertTitle, Button, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useAccountInfo, type Account } from '../../hooks/useAccountInfo';
import { useStripeConnect } from '../../hooks/useStripeConnect';
import {
  useStripePayoutBlockFromAccounts,
  useStripePayoutCheck,
  type StripePayoutCheck,
  type UseStripePayoutBlockOptions,
} from '../../hooks/useStripePayoutBlock';
import { formatMoney } from '../../utils/money';
import type { PayoutBlockAmount } from '../../utils/stripePayoutBlock';

const GOLD = '#F5B91E';
const GOLD_TEXT = '#7A5200';
const GOLD_TINT = '#FFF6DB';

export type StripePayoutBannerProps = UseStripePayoutBlockOptions;

/**
 * Shown to a Stripe-rail merchant who has earnings in a location wallet that
 * cannot be paid out yet because Stripe still needs details. One action opens
 * the existing Stripe Connect onboarding link ("Continue setup").
 *
 * The API-backed hooks (wallet balances, Connect onboarding) only mount once the
 * banner is known to be relevant, so other merchants and screens add no request.
 */
export const StripePayoutBanner: React.FC<StripePayoutBannerProps> = (props) => {
  const info = useStripePayoutCheck(props);
  if (!info.check) return null;
  if (info.needsAccounts) return <WithOwnAccounts info={info} />;
  return (
    <WithAccounts
      info={info}
      accounts={props.accounts}
      accountsLoading={props.accountsLoading}
    />
  );
};

function WithOwnAccounts({ info }: { info: StripePayoutCheck }) {
  const { accounts, loading } = useAccountInfo(true);
  return <WithAccounts info={info} accounts={accounts} accountsLoading={loading} />;
}

function WithAccounts({
  info,
  accounts,
  accountsLoading,
}: {
  info: StripePayoutCheck;
  accounts?: readonly Account[];
  accountsLoading?: boolean;
}) {
  const block = useStripePayoutBlockFromAccounts(info, accounts, accountsLoading);
  if (!block) return null;
  return <BannerView block={block} />;
}

function BannerView({ block }: { block: PayoutBlockAmount[] }) {
  const { t } = useTranslation();
  // enabled=false: no /stripe-connect/status request; we only need the action.
  const { startOnboarding, loading } = useStripeConnect(false);
  const amount = block.map((b) => formatMoney(b.amount, b.currency)).join(' + ');

  return (
    <Alert
      data-testid="stripe-payout-banner"
      severity="warning"
      icon={<ErrorOutlineIcon sx={{ color: GOLD_TEXT }} />}
      sx={{
        mb: 2,
        bgcolor: GOLD_TINT,
        color: GOLD_TEXT,
        border: 1,
        borderColor: GOLD,
        borderLeftWidth: 4,
        alignItems: 'flex-start',
        fontFamily: '"Sora Variable", "Sora", sans-serif',
        '& .MuiAlert-message': { width: '100%' },
      }}
    >
      <AlertTitle sx={{ fontFamily: 'inherit', fontWeight: 700, color: GOLD_TEXT }}>
        {t('stripe.connect.payoutBanner.title', 'Finish your Stripe verification to receive {{amount}}', {
          amount,
        })}
      </AlertTitle>
      <Typography variant="body2" sx={{ mb: 1.5, color: GOLD_TEXT }}>
        {t(
          'stripe.connect.payoutBanner.helper',
          'Stripe needs a few more details before we can send your earnings.'
        )}
      </Typography>
      <Button
        variant="contained"
        color="primary"
        disableElevation
        disabled={loading}
        onClick={() => void startOnboarding()}
        sx={{ bgcolor: '#0A4FB5', boxShadow: 'none', '&:hover': { bgcolor: '#083F91', boxShadow: 'none' } }}
      >
        {t('stripe.connect.payoutBanner.action', 'Finish verification')}
      </Button>
    </Alert>
  );
}

export default StripePayoutBanner;
