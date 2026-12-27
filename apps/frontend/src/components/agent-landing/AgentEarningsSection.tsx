import { LocalShipping, Storefront } from '@mui/icons-material';
import {
  Box,
  Grid,
  Skeleton,
  Stack,
  Typography,
  alpha,
} from '@mui/material';
import { motion, useReducedMotion } from 'framer-motion';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { PublicAgentEarnings } from '../../hooks/usePublicAgentEarnings';
import { brandTokens } from '../../theme/brandTokens';

interface AgentEarningsSectionProps {
  earnings: PublicAgentEarnings | null;
  loading: boolean;
  marketName?: string;
}

const AgentEarningsSection: React.FC<AgentEarningsSectionProps> = ({
  earnings,
  loading,
  marketName,
}) => {
  const { t, i18n } = useTranslation();
  const shouldReduce = useReducedMotion();
  const deliveryShare = earnings?.delivery.agentShareBasePercent ?? 80;
  const netProfitPercent = earnings?.referral.netProfitPercent ?? 10;

  return (
    <Box component="section" id="earnings" sx={{ py: { xs: 8, md: 14 } }}>
      <Box sx={{ textAlign: 'center', mb: 6, px: 2 }}>
        <Typography
          component="h2"
          sx={{
            fontSize: { xs: '1.875rem', md: '2.5rem' },
            fontWeight: 800,
            letterSpacing: '-0.025em',
            mb: 2,
          }}
        >
          {t('becomeAgent.earn.title', 'Two ways to earn')}
        </Typography>
        <Typography
          variant="body1"
          sx={{ color: 'text.secondary', maxWidth: 640, mx: 'auto' }}
        >
          {marketName
            ? t(
                'becomeAgent.earn.subtitleForMarket',
                'Rates for {{market}}. Deliver orders and grow a business network inside Rendasua.',
                { market: marketName }
              )
            : t(
                'becomeAgent.earn.subtitle',
                'Deliver orders and grow a business network inside Rendasua.'
              )}
        </Typography>
      </Box>

      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 6 }}>
          <motion.div
            initial={{ opacity: 0, y: shouldReduce ? 0 : 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4 }}
          >
            <EarnCard
              icon={<LocalShipping sx={{ fontSize: 28 }} />}
              title={t('becomeAgent.earn.delivery.title', 'Make money via deliveries')}
              loading={loading && !earnings}
            >
              <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.7 }}>
                {t(
                  'becomeAgent.earn.delivery.body',
                  'You keep {{percent}}% of the delivery fee on every trip you complete. Customers pay the delivery fee — it is not taken from the merchant’s item price.',
                  { percent: deliveryShare }
                )}
              </Typography>
            </EarnCard>
          </motion.div>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <motion.div
            initial={{ opacity: 0, y: shouldReduce ? 0 : 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4, delay: 0.08 }}
          >
            <EarnCard
              icon={<Storefront sx={{ fontSize: 28 }} />}
              title={t(
                'becomeAgent.earn.referral.title',
                'Build a business inside Rendasua'
              )}
              loading={loading && !earnings}
            >
              <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2, lineHeight: 1.7 }}>
                {t(
                  'becomeAgent.earn.referral.body',
                  'Refer shops with your code. When they sell, you earn 10% of Rendasua’s net profit — tracked in Money → Commissions in the app.'
                )}
              </Typography>
              <FactLine
                label={t(
                  'becomeAgent.earn.referral.salePercent',
                  'Share of Rendasua’s net profit'
                )}
                value={i18n.language?.startsWith('fr') ? netProfitPercent + '\u00a0%' : netProfitPercent + '%'}
              />
            </EarnCard>
          </motion.div>
        </Grid>
      </Grid>
    </Box>
  );
};

function EarnCard({
  icon,
  title,
  children,
  loading,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
  loading: boolean;
}) {
  return (
    <Box
      sx={{
        height: '100%',
        p: { xs: 3, md: 4 },
        borderRadius: 3,
        border: '1.5px solid',
        borderColor: 'divider',
        bgcolor: alpha(brandTokens.secondary.main, 0.04),
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
        <Box
          sx={{
            width: 48,
            height: 48,
            borderRadius: 2,
            display: 'grid',
            placeItems: 'center',
            bgcolor: brandTokens.secondary.main,
            color: '#fff',
          }}
        >
          {icon}
        </Box>
        <Typography variant="h6" sx={{ fontWeight: 800 }}>
          {title}
        </Typography>
      </Stack>
      {loading ? (
        <Stack spacing={1}>
          <Skeleton height={18} />
          <Skeleton height={18} width="90%" />
          <Skeleton height={18} width="70%" />
        </Stack>
      ) : (
        children
      )}
    </Box>
  );
}

function FactLine({ label, value }: { label: string; value: string }) {
  return (
    <Stack
      direction="row"
      justifyContent="space-between"
      spacing={2}
      sx={{
        py: 0.75,
        borderBottom: '1px solid',
        borderColor: 'divider',
        '&:last-of-type': { borderBottom: 'none' },
      }}
    >
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="body2" fontWeight={800}>
        {value}
      </Typography>
    </Stack>
  );
}

export default AgentEarningsSection;
