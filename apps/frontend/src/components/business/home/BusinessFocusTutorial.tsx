import {
  CameraAltOutlined,
  CheckCircle,
  Flag,
  Inventory2Outlined,
  LocationOn,
  SouthWest,
} from '@mui/icons-material';
import { Box, Button, Dialog, Stack, Typography, useMediaQuery, useTheme } from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { earnMoney } from '../../../utils/agentHomeMode';
import type { BusinessHomeTrack } from '../../../utils/businessHomeMode';

type CardId = 'sellAdd' | 'sellOrders' | 'sellHandover' | 'rentAdd' | 'rentRequests' | 'rentHandback';
const TRACK_CARDS: Record<BusinessHomeTrack, CardId[]> = {
  sell: ['sellAdd', 'sellOrders', 'sellHandover'],
  rent: ['rentAdd', 'rentRequests', 'rentHandback'],
};

interface Props {
  open: boolean;
  tracks: BusinessHomeTrack[];
  currency: string;
  /** Skip or the last card; both mark the tracks as seen. */
  onClose: () => void;
  initialIndex?: number;
}

/** Example amounts in the business currency (FCFA after the amount). */
function exampleAmounts(currency: string) {
  const xaf = ['XAF', 'XOF', 'FCFA'].includes((currency || 'XAF').toUpperCase());
  return xaf ? { itemPrice: 150, orderTotal: 12500, perDay: 15000 } : { itemPrice: 3, orderTotal: 25, perDay: 30 };
}

/** Three short cards per track, shown once after the focus choice. Skippable. */
export const BusinessFocusTutorial: React.FC<Props> = ({ open, tracks, currency, onClose, initialIndex = 0 }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const cards = useMemo(() => tracks.flatMap((track) => TRACK_CARDS[track]), [tracks]);
  const [index, setIndex] = useState(initialIndex);
  useEffect(() => {
    if (open) setIndex(initialIndex);
  }, [open, initialIndex]);
  if (cards.length === 0) return null;
  const card = cards[Math.min(index, cards.length - 1)];
  const last = index >= cards.length - 1;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={fullScreen}
      fullWidth
      maxWidth="xs"
      sx={{ zIndex: 1400 }}
      PaperProps={{
        sx: { m: 0, pt: 'max(20px, env(safe-area-inset-top, 0px))', pb: 'max(20px, env(safe-area-inset-bottom, 0px))' },
      }}
    >
      <Box
        data-testid={`business-tutorial-${card}`}
        sx={{ display: 'flex', flexDirection: 'column', minHeight: fullScreen ? '100%' : 620, p: 2.5 }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Typography variant="body2" color="text.secondary">
            {t('business.focus.tutorial.progress', { current: index + 1, total: cards.length })}
          </Typography>
          <Button
            color="inherit"
            onClick={onClose}
            data-testid="business-tutorial-skip"
            sx={{ color: 'text.secondary', fontWeight: 600 }}
          >
            {t('business.focus.tutorial.skip')}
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
              {t('business.focus.tutorial.example').toUpperCase()}
            </Typography>
          </Box>
          <CardPanel card={card} currency={currency} />
        </Box>
        <Box sx={{ flex: 1, pt: 3 }}>
          <Typography variant="h5" fontWeight={700}>
            {t(`business.focus.tutorial.${card}.title`)}
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ mt: 1, lineHeight: 1.6 }}>
            {t(`business.focus.tutorial.${card}.body`)}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} justifyContent="center" sx={{ my: 2 }}>
          {cards.map((c, i) => (
            <Box
              key={`${c}-${i}`}
              sx={{ width: i === index ? 24 : 8, height: 8, borderRadius: 4, bgcolor: i === index ? 'primary.main' : 'divider' }}
            />
          ))}
        </Stack>
        <Button
          variant="contained"
          size="large"
          data-testid="business-tutorial-next"
          onClick={() => (last ? onClose() : setIndex(index + 1))}
          sx={{ py: 1.4, fontWeight: 700 }}
        >
          {last ? t('business.focus.tutorial.done') : t('business.focus.tutorial.next')}
        </Button>
      </Box>
    </Dialog>
  );
};

const panelBox = { bgcolor: 'background.paper', borderRadius: 3, p: 2 } as const;

function FakeButton({ label, ghost = false }: { label: string; ghost?: boolean }) {
  return (
    <Box
      sx={{
        flex: 1,
        height: 42,
        borderRadius: 2,
        border: 1.5,
        borderStyle: 'solid',
        borderColor: 'primary.main',
        bgcolor: ghost ? 'background.paper' : 'primary.main',
        color: ghost ? 'primary.main' : '#fff',
        fontWeight: 700,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {label}
    </Box>
  );
}

function Step({ icon, label, sub, dim }: { icon: React.ReactNode; label: string; sub?: string; dim?: boolean }) {
  return (
    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ opacity: dim ? 0.6 : 1 }}>
      {icon}
      <Box>
        <Typography variant="subtitle2" fontWeight={700}>
          {label}
        </Typography>
        {sub ? (
          <Typography variant="caption" color="text.secondary">
            {sub}
          </Typography>
        ) : null}
      </Box>
    </Stack>
  );
}

function CardPanel({ card, currency }: { card: CardId; currency: string }) {
  const { t, i18n } = useTranslation();
  const money = (n: number) => earnMoney(n, currency, i18n.language);
  const ex = exampleAmounts(currency);
  const p = 'business.focus.tutorial.panel';

  if (card === 'sellAdd' || card === 'rentAdd') {
    const rent = card === 'rentAdd';
    return (
      <Stack spacing={1.5} sx={panelBox}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Box
            sx={{
              width: 72,
              height: 72,
              borderRadius: 2,
              bgcolor: 'rgba(10,79,181,0.08)',
              color: 'primary.main',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CameraAltOutlined fontSize="large" />
          </Box>
          <Box>
            <Typography variant="subtitle1" fontWeight={700}>
              {rent ? t(`${p}.camera`) : t(`${p}.baguette`)}
            </Typography>
            <Typography variant="subtitle2" fontWeight={700}>
              {rent ? `${money(ex.perDay)} ${t(`${p}.perDay`)}` : money(ex.itemPrice)}
            </Typography>
          </Box>
        </Stack>
        {rent ? (
          <Stack direction="row" spacing={0.5} alignItems="center" sx={{ color: 'text.secondary' }}>
            <LocationOn fontSize="small" />
            <Typography variant="body2">{t(`${p}.where`)}</Typography>
          </Stack>
        ) : (
          <Stack
            direction="row"
            spacing={0.5}
            alignItems="center"
            sx={{ alignSelf: 'flex-start', bgcolor: 'rgba(46,125,50,0.1)', color: 'success.dark', borderRadius: 999, px: 1.25, py: 0.5 }}
          >
            <CheckCircle sx={{ fontSize: 16 }} />
            <Typography variant="caption" fontWeight={700}>
              {t(`${p}.live`)}
            </Typography>
          </Stack>
        )}
      </Stack>
    );
  }
  if (card === 'sellOrders') {
    return (
      <Stack spacing={1} sx={panelBox}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography variant="subtitle1" fontWeight={700}>
            {t(`${p}.order`)}
          </Typography>
          <Typography variant="caption" fontWeight={700} sx={{ color: 'warning.dark' }}>
            {t('business.home.orders.needAction')}
          </Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary">
          {t(`${p}.pickup`)} · {money(ex.orderTotal)}
        </Typography>
        <Stack direction="row">
          <FakeButton label={t(`${p}.accept`)} />
        </Stack>
      </Stack>
    );
  }
  if (card === 'rentRequests') {
    return (
      <Stack spacing={1} sx={panelBox}>
        <Typography variant="subtitle1" fontWeight={700}>
          {t(`${p}.camera`)}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t(`${p}.dates`)}
        </Typography>
        <Stack direction="row" spacing={1}>
          <FakeButton label={t(`${p}.accept`)} />
          <FakeButton label={t(`${p}.decline`)} ghost />
        </Stack>
      </Stack>
    );
  }
  if (card === 'sellHandover') {
    return (
      <Stack spacing={2} sx={panelBox}>
        <Step icon={<CheckCircle color="success" />} label={t(`${p}.accepted`)} />
        <Step icon={<Inventory2Outlined color="primary" />} label={t(`${p}.ready`)} />
        <Step icon={<Flag color="disabled" />} label={t(`${p}.handedOver`)} dim />
      </Stack>
    );
  }
  return (
    <Stack spacing={2} sx={panelBox}>
      <Step icon={<CheckCircle color="success" />} label={t(`${p}.handover`)} sub={t(`${p}.confirmedAt`)} />
      <Step icon={<SouthWest color="primary" />} label={t(`${p}.return`)} sub="17:00" />
    </Stack>
  );
}

export default BusinessFocusTutorial;
