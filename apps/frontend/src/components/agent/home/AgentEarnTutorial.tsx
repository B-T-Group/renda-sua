import {
  CheckCircle,
  Flag,
  LocalShipping,
  Share,
  Storefront,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Dialog,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BusinessReferralPayoutSchedule } from '../../../utils/businessReferralPayoutSchedule';
import {
  earnMoney,
  type AgentTutorialTrack,
} from '../../../utils/agentHomeMode';

/** Approved items the onboarding bonus needs (backend representative-compensation rule). */
export const ONBOARDING_BONUS_MIN_ITEMS = 2;

type CardId = 'refer' | 'start' | 'share' | 'choose' | 'deliver' | 'finish';
const TRACK_CARDS: Record<AgentTutorialTrack, CardId[]> = {
  commercial: ['refer', 'start', 'share'],
  delivery: ['choose', 'deliver', 'finish'],
};

interface Props {
  open: boolean;
  tracks: AgentTutorialTrack[];
  schedule: BusinessReferralPayoutSchedule;
  code: string | null;
  /** Skip or the last card; both mark the tracks as seen. */
  onClose: () => void;
  initialIndex?: number;
}

/** Three short cards per track, shown once after the earn choice. Skippable. */
export const AgentEarnTutorial: React.FC<Props> = ({
  open,
  tracks,
  schedule,
  code,
  onClose,
  initialIndex = 0,
}) => {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const cards = useMemo(
    () => tracks.flatMap((track) => TRACK_CARDS[track]),
    [tracks]
  );
  const [index, setIndex] = useState(initialIndex);
  useEffect(() => {
    if (open) setIndex(initialIndex);
  }, [open, initialIndex]);
  if (cards.length === 0) return null;
  const card = cards[Math.min(index, cards.length - 1)];
  const last = index >= cards.length - 1;
  const money = (n: number) => earnMoney(n, schedule.currency, i18n.language);
  const hasMin = schedule.catalog10MinSaleTotal > 0;
  const title = t(`agent.earnHome.tutorial.${card}.title`);
  const body =
    card === 'start'
      ? hasMin
        ? t('agent.earnHome.tutorial.start.body', {
            items: ONBOARDING_BONUS_MIN_ITEMS,
            minSales: money(schedule.catalog10MinSaleTotal),
            bonus: money(schedule.catalog10Amount),
            selfBonus: money(schedule.catalogSelfAmount),
          })
        : t('agent.earnHome.tutorial.start.bodyAnySale', {
            items: ONBOARDING_BONUS_MIN_ITEMS,
            bonus: money(schedule.catalog10Amount),
          })
      : t(`agent.earnHome.tutorial.${card}.body`);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={fullScreen}
      fullWidth
      maxWidth="xs"
      sx={{ zIndex: 1400 }}
      PaperProps={{
        sx: {
          m: 0,
          pt: 'max(20px, env(safe-area-inset-top, 0px))',
          pb: 'max(20px, env(safe-area-inset-bottom, 0px))',
        },
      }}
    >
      <Box
        data-testid={`earn-tutorial-${card}`}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: fullScreen ? '100%' : 620,
          p: 2.5,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            mb: 2,
          }}
        >
          <Typography variant="body2" color="text.secondary">
            {t('agent.earnHome.tutorial.progress', {
              current: index + 1,
              total: cards.length,
            })}
          </Typography>
          <Button
            color="inherit"
            onClick={onClose}
            data-testid="earn-tutorial-skip"
            sx={{ color: 'text.secondary', fontWeight: 600 }}
          >
            {t('agent.earnHome.tutorial.skip')}
          </Button>
        </Box>
        <Box
          sx={{
            position: 'relative',
            bgcolor: 'rgba(10,79,181,0.08)',
            borderRadius: 4,
            p: 2,
            minHeight: 260,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
          }}
        >
          <Box
            sx={{
              position: 'absolute',
              top: 12,
              right: 12,
              bgcolor: 'rgba(237,108,2,0.12)',
              color: 'warning.dark',
              borderRadius: 1,
              px: 1,
              py: 0.25,
            }}
          >
            <Typography variant="caption" fontWeight={700}>
              {t('agent.earnHome.tutorial.example').toUpperCase()}
            </Typography>
          </Box>
          <CardPanel
            card={card}
            schedule={schedule}
            code={code}
            money={money}
          />
        </Box>
        <Box sx={{ flex: 1, pt: 3 }}>
          <Typography variant="h5" fontWeight={700}>
            {title}
          </Typography>
          <Typography
            variant="body1"
            color="text.secondary"
            sx={{ mt: 1, lineHeight: 1.6 }}
          >
            {body}
          </Typography>
        </Box>
        <Stack
          direction="row"
          spacing={1}
          justifyContent="center"
          sx={{ my: 2 }}
        >
          {cards.map((c, i) => (
            <Box
              key={`${c}-${i}`}
              sx={{
                width: i === index ? 24 : 8,
                height: 8,
                borderRadius: 4,
                bgcolor: i === index ? 'primary.main' : 'divider',
              }}
            />
          ))}
        </Stack>
        <Button
          variant="contained"
          size="large"
          data-testid="earn-tutorial-next"
          onClick={() => (last ? onClose() : setIndex(index + 1))}
          sx={{ py: 1.4, fontWeight: 700 }}
        >
          {last
            ? t('agent.earnHome.tutorial.done')
            : t('agent.earnHome.tutorial.next')}
        </Button>
      </Box>
    </Dialog>
  );
};

const panelBox = {
  bgcolor: 'background.paper',
  borderRadius: 3,
  p: 2,
} as const;

function Line({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
      {icon}
      <Typography variant="body1">{label}</Typography>
    </Box>
  );
}

function CardPanel({
  card,
  schedule,
  code,
  money,
}: {
  card: CardId;
  schedule: BusinessReferralPayoutSchedule;
  code: string | null;
  money: (n: number) => string;
}) {
  const { t, i18n } = useTranslation();
  const xaf = schedule.currency === 'XAF';
  const split = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTop: 1,
    borderColor: 'divider',
    pt: 1.5,
    mt: 1.5,
  } as const;
  if (card === 'refer') {
    return (
      <Box sx={{ ...panelBox, textAlign: 'center' }}>
        <Typography variant="caption" color="text.secondary">
          {t('agent.earnHome.prospect.codeTitle')}
        </Typography>
        <Typography
          sx={{
            color: 'primary.main',
            fontSize: 34,
            fontWeight: 700,
            letterSpacing: 6,
          }}
        >
          {code || 'K7M2QA'}
        </Typography>
        <Button
          variant="contained"
          startIcon={<Share />}
          tabIndex={-1}
          sx={{ pointerEvents: 'none', fontWeight: 700 }}
        >
          {t('agent.earnHome.prospect.share')}
        </Button>
      </Box>
    );
  }
  if (card === 'start') {
    return (
      <Stack spacing={1.25} sx={panelBox}>
        <Line icon={<Storefront color="primary" />} label="Chez Mama Ngozi" />
        <Line
          icon={<CheckCircle color="success" />}
          label={t('agent.earnHome.tutorial.start.itemsLine', {
            items: ONBOARDING_BONUS_MIN_ITEMS,
          })}
        />
        <Line
          icon={<CheckCircle color="success" />}
          label={
            schedule.catalog10MinSaleTotal > 0
              ? t('agent.earnHome.tutorial.start.salesLine', {
                  minSales: money(schedule.catalog10MinSaleTotal),
                })
              : t('agent.earnHome.tutorial.start.anySaleLine')
          }
        />
        <Box sx={split}>
          <Typography variant="body2" color="text.secondary">
            {t('agent.earnHome.tutorial.start.bonusLabel')}
          </Typography>
          <Typography variant="h6" fontWeight={700} color="success.main">
            {money(schedule.catalog10Amount)}
          </Typography>
        </Box>
      </Stack>
    );
  }
  if (card === 'share') {
    const sale = xaf ? 20000 : 50;
    return (
      <Box sx={panelBox}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
          <Typography variant="body2" color="text.secondary">
            {t('agent.earnHome.tutorial.share.saleLabel')}
          </Typography>
          <Typography variant="subtitle1" fontWeight={700}>
            {money(sale)}
          </Typography>
        </Box>
        <Box sx={split}>
          <Typography variant="body2" color="text.secondary">
            {t('agent.earnHome.tutorial.share.youEarn')}
          </Typography>
          <Typography variant="h5" fontWeight={700} color="success.main">
            + {money((sale * schedule.salePercent) / 100)}
          </Typography>
        </Box>
      </Box>
    );
  }
  if (card === 'choose') {
    return (
      <Box sx={panelBox}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box
            sx={{
              width: 44,
              height: 44,
              borderRadius: 2,
              bgcolor: 'rgba(10,79,181,0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Storefront color="primary" />
          </Box>
          <Box sx={{ flex: 1 }}>
            <Typography variant="subtitle2" fontWeight={700}>
              Boulangerie Soleil
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {i18n.language.startsWith('fr')
                ? 'Bastos · 2,4 km'
                : 'Bastos · 2.4 km'}
            </Typography>
          </Box>
          <Box sx={{ textAlign: 'right' }}>
            <Typography
              variant="caption"
              color="text.secondary"
              display="block"
            >
              {t('agent.earnHome.tutorial.choose.youEarn')}
            </Typography>
            <Typography
              variant="subtitle2"
              fontWeight={700}
              color="success.main"
            >
              {money(xaf ? 1200 : 8)}
            </Typography>
          </Box>
        </Box>
        <Button
          fullWidth
          variant="contained"
          tabIndex={-1}
          sx={{ mt: 1.5, pointerEvents: 'none', fontWeight: 700 }}
        >
          {t('agent.earnHome.tutorial.choose.accept')}
        </Button>
      </Box>
    );
  }
  if (card === 'deliver') {
    return (
      <Stack spacing={1.5} sx={panelBox}>
        <Line
          icon={<CheckCircle color="success" />}
          label={t('agent.earnHome.tutorial.deliver.pickedUp')}
        />
        <Line
          icon={<LocalShipping color="primary" />}
          label={t('agent.earnHome.tutorial.deliver.onTheWay')}
        />
        <Line
          icon={<Flag color="disabled" />}
          label={t('agent.earnHome.tutorial.deliver.delivered')}
        />
      </Stack>
    );
  }
  return (
    <Box sx={panelBox}>
      <Typography variant="caption" color="text.secondary">
        {t('agent.earnHome.tutorial.finish.earned')}
      </Typography>
      <Typography variant="h4" fontWeight={700}>
        {money(xaf ? 1200 : 8)}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t('agent.earnHome.tutorial.finish.deliveries', { count: 1 })}
      </Typography>
    </Box>
  );
}

export default AgentEarnTutorial;
