import { ContentCopy, Share, Storefront } from '@mui/icons-material';
import {
  Box,
  Button,
  Card,
  CardContent,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useReferredBusinesses } from '../../../hooks/useReferredBusinesses';
import { trackReferralShared } from '../../../utils/referralAnalytics';
import { earnMoney } from '../../../utils/agentHomeMode';
import { referralEarningsExample } from '../../../utils/businessReferralPayoutSchedule';
import { ReferredBusinessesList } from '../../referrals/ReferredBusinessesList';
import { swiftRadius } from '../../../theme/themeUtils';

interface Props {
  code: string;
  currency: string;
  /** In "both" mode the hero is shorter. */
  compact?: boolean;
}

async function shareCode(
  code: string,
  text: string
): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ text });
      trackReferralShared('agent', 'native_share', 'agent_home');
      return 'shared';
    }
    await navigator.clipboard.writeText(code);
    trackReferralShared('agent', 'copy', 'agent_home');
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** Prospecting Home: referral code, then the agent's businesses or a teaching empty state. */
export const AgentProspectingHome: React.FC<Props> = ({
  code,
  currency,
  compact,
}) => {
  const { t, i18n } = useTranslation();
  const { businesses, loading, error } = useReferredBusinesses('agent', true);
  const [copied, setCopied] = useState(false);
  const onShare = async () => {
    const result = await shareCode(
      code,
      `${t('agent.earnHome.prospect.codeTitle')} · ${code}`
    );
    if (result === 'copied') {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };
  const example = referralEarningsExample(currency);
  const empty = !loading && !error && businesses.length === 0;
  const showListSkeleton = loading && businesses.length === 0;

  return (
    <Stack spacing={1.5} data-testid="prospecting-home">
      <Card
        sx={{
          bgcolor: 'primary.main',
          color: 'primary.contrastText',
          borderRadius: swiftRadius.card,
        }}
      >
        <CardContent
          sx={{
            py: compact ? 1.5 : 2.5,
            '&:last-child': { pb: compact ? 1.5 : 2.5 },
          }}
        >
          <Typography
            variant="caption"
            sx={{ color: 'rgba(255,255,255,0.85)' }}
          >
            {t('agent.earnHome.prospect.codeTitle')}
          </Typography>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 2,
            }}
          >
            <Typography
              data-testid="prospect-code"
              sx={{
                fontSize: compact ? 24 : 32,
                fontWeight: 700,
                letterSpacing: 4,
                color: '#fff',
              }}
            >
              {code || '—'}
            </Typography>
            <Button
              variant="contained"
              color="inherit"
              disabled={!code}
              onClick={() => void onShare()}
              startIcon={copied ? <ContentCopy /> : <Share />}
              sx={{
                color: 'primary.main',
                bgcolor: '#fff',
                fontWeight: 700,
                '&:hover': { bgcolor: '#f0f4fb' },
              }}
            >
              {copied
                ? t('agent.earnHome.prospect.copied')
                : t('agent.earnHome.prospect.share')}
            </Button>
          </Box>
        </CardContent>
      </Card>

      <Card variant="outlined" sx={{ borderRadius: swiftRadius.card }}>
        <CardContent>
          {showListSkeleton ? (
            <Box data-testid="prospecting-loading">
              <Skeleton variant="text" width="40%" height={28} />
              <Skeleton variant="rounded" height={72} sx={{ mt: 1 }} />
              <Skeleton variant="rounded" height={72} sx={{ mt: 1 }} />
            </Box>
          ) : empty ? (
            <Box data-testid="prospect-empty">
              <Box
                sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}
              >
                <Storefront color="primary" />
                <Typography variant="subtitle1" fontWeight={700}>
                  {t('agent.earnHome.prospect.emptyTitle')}
                </Typography>
              </Box>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mb: 1.5 }}
              >
                {t('agent.earnHome.prospect.emptySubtitle')}
              </Typography>
              <Stack component="ol" spacing={0.75} sx={{ pl: 2.5, m: 0 }}>
                {[1, 2, 3].map((n) => (
                  <Typography component="li" variant="body2" key={n}>
                    {t(`agent.earnHome.prospect.emptyStep${n}`)}
                  </Typography>
                ))}
              </Stack>
              <Box
                sx={{
                  mt: 2,
                  p: 1.5,
                  borderRadius: 2,
                  bgcolor: 'rgba(10,79,181,0.06)',
                  position: 'relative',
                }}
              >
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    color: 'warning.dark',
                    textTransform: 'uppercase',
                    display: 'block',
                    mb: 0.5,
                  }}
                >
                  {t('agent.earnHome.tutorial.example')}
                </Typography>
                <Typography variant="body2">
                  {t('agent.earnHome.prospect.emptyExample', {
                    profit: earnMoney(example.netProfit, currency, i18n.language),
                    earn: earnMoney(example.earn, currency, i18n.language),
                  })}
                </Typography>
              </Box>
              <Button
                fullWidth
                variant="contained"
                startIcon={<Share />}
                disabled={!code}
                onClick={() => void onShare()}
                sx={{ mt: 2, fontWeight: 700 }}
              >
                {t('agent.earnHome.prospect.shareMyCode')}
              </Button>
            </Box>
          ) : (
            <>
              <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
                {t('agent.earnHome.prospect.listTitle')}
              </Typography>
              <ReferredBusinessesList
                businesses={businesses}
                loading={loading}
                error={error}
              />
            </>
          )}
        </CardContent>
      </Card>
    </Stack>
  );
};

export default AgentProspectingHome;
