import LanguageOutlined from '@mui/icons-material/LanguageOutlined';
import {
  AddBoxOutlined,
  AutoAwesome,
  BadgeOutlined,
  CalendarMonthOutlined,
  CheckCircleOutline,
  ChevronRight,
  Close,
  ErrorOutline,
  ImageOutlined,
  Inventory2Outlined,
  LocalOfferOutlined,
  PhoneAndroidOutlined,
  ShareOutlined,
  StorefrontOutlined,
  SwapHoriz,
  VerifiedUserOutlined,
  AccountBalanceOutlined,
  AssignmentOutlined,
} from '@mui/icons-material';
import { Box, Button, ButtonBase, Chip, IconButton, LinearProgress, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { TodoIconKey, TodoRowModel, TodoTipModel } from '../../../hooks/useBusinessTodoChecklist';
import type { TodoProgress } from '../../../utils/businessTodoChecklist';

const ICONS: Record<TodoIconKey, React.ReactElement> = {
  verify: <VerifiedUserOutlined />,
  payouts: <AccountBalanceOutlined />,
  id: <BadgeOutlined />,
  phone: <PhoneAndroidOutlined />,
  promo: <LocalOfferOutlined />,
  add: <AddBoxOutlined />,
  rejected: <ErrorOutline />,
  proposal: <AutoAwesome />,
  transfer: <SwapHoriz />,
  photos: <ImageOutlined />,
  generic: <AssignmentOutlined />,
  restock: <Inventory2Outlined />,
  share: <ShareOutlined />,
  rentals: <CalendarMonthOutlined />,
  sale: <StorefrontOutlined />,
  website: <LanguageOutlined />,
};

const TINT = {
  critical: { color: 'error.main', bg: 'rgba(211,47,47,0.10)' },
  high: { color: 'warning.dark', bg: 'rgba(237,108,2,0.12)' },
  normal: { color: 'primary.main', bg: 'rgba(10,79,181,0.08)' },
} as const;

export const TodoSectionLabel: React.FC<{ label: string }> = ({ label }) => (
  <Typography
    variant="overline"
    color="text.secondary"
    sx={{ display: 'block', mt: 1, mb: 1.25, letterSpacing: 1, fontWeight: 700 }}
  >
    {label}
  </Typography>
);

/** "2 of 5 done" with what is left, and a thin bar. */
export const TodoProgressHeader: React.FC<{ progress: TodoProgress; tipCount: number }> = ({ progress, tipCount }) => {
  const { t } = useTranslation();
  if (progress.total === 0) return null;
  const left = progress.left > 0 ? t('business.todo.progress.left', '{{count}} left', { count: progress.left }) : null;
  const tips = tipCount > 0 ? t('business.todo.progress.tips', 'plus {{count}} tips', { count: tipCount }) : null;
  const subtitle = left
    ? tips
      ? `${left}, ${tips}`
      : left
    : tipCount > 0
      ? t('business.todo.progress.onlyTips', '{{count}} tips to look at', { count: tipCount })
      : null;
  return (
    <Box
      data-testid="todo-progress"
      sx={{ p: 2, mb: 2, border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper' }}
    >
      <Stack direction="row" alignItems="baseline" spacing={1} sx={{ flexWrap: 'wrap' }}>
        <Typography variant="subtitle1" fontWeight={700} sx={{ flex: 1 }}>
          {t('business.todo.progress.done', '{{done}} of {{total}} done', {
            done: progress.done,
            total: progress.total,
          })}
        </Typography>
        {subtitle ? (
          <Typography variant="body2" color="text.secondary">
            {subtitle}
          </Typography>
        ) : null}
      </Stack>
      <LinearProgress
        variant="determinate"
        value={(progress.done / progress.total) * 100}
        aria-label={t('business.todo.progress.done', '{{done}} of {{total}} done', {
          done: progress.done,
          total: progress.total,
        })}
        sx={{ mt: 1.25, height: 6, borderRadius: 3 }}
      />
    </Box>
  );
};

export const TodoRow: React.FC<{ row: TodoRowModel }> = ({ row }) => {
  const tone = TINT[row.priority];
  return (
    <ButtonBase
      data-testid={`todo-row-${row.kind}`}
      onClick={row.onClick}
      aria-label={row.title}
      sx={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-start',
        gap: 1.5,
        p: 1.5,
        mb: 1,
        textAlign: 'left',
        border: 1,
        borderColor: row.priority === 'critical' ? 'error.main' : 'divider',
        borderRadius: 2,
        bgcolor: 'background.paper',
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: 44,
          height: 44,
          borderRadius: 1.5,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          bgcolor: tone.bg,
          color: tone.color,
        }}
      >
        {ICONS[row.icon]}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="subtitle2" fontWeight={700}>
          {row.title}
        </Typography>
        {row.subtitle ? (
          <Typography variant="body2" color="text.secondary">
            {row.subtitle}
          </Typography>
        ) : null}
      </Box>
      {(row.count ?? 0) > 1 ? (
        <Chip
          size="small"
          label={row.count}
          sx={{ bgcolor: tone.color, color: 'common.white', fontWeight: 700, height: 22 }}
        />
      ) : null}
      <ChevronRight color="action" />
    </ButtonBase>
  );
};

export const TodoTip: React.FC<{ tip: TodoTipModel }> = ({ tip }) => {
  const { t } = useTranslation();
  return (
    <Box
      data-testid={`todo-tip-${tip.id}`}
      sx={{ p: 2, mb: 1, border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'rgba(15,23,42,0.03)' }}
    >
      <Stack direction="row" alignItems="center">
        <Chip
          size="small"
          icon={React.cloneElement(ICONS[tip.icon], { fontSize: 'inherit' })}
          label={t('business.todo.tip.tag', 'Tip').toUpperCase()}
          sx={{
            bgcolor: 'rgba(10,79,181,0.08)',
            color: 'primary.main',
            fontWeight: 700,
            fontSize: 11,
            letterSpacing: 0.6,
            '& .MuiChip-icon': { color: 'primary.main' },
          }}
        />
        <Box sx={{ flex: 1 }} />
        <IconButton
          size="small"
          data-testid={`todo-tip-dismiss-${tip.id}`}
          aria-label={t('business.todo.tip.dismiss', 'Dismiss tip')}
          onClick={tip.onDismiss}
        >
          <Close fontSize="small" />
        </IconButton>
      </Stack>
      <Typography variant="subtitle2" fontWeight={700} sx={{ mt: 1 }}>
        {tip.title}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {tip.body}
      </Typography>
      {tip.progress ? (
        <LinearProgress
          variant="determinate"
          value={Math.min(100, (tip.progress.current / Math.max(1, tip.progress.target)) * 100)}
          sx={{ mt: 1.5, height: 6, borderRadius: 3 }}
        />
      ) : null}
      <Button
        variant="outlined"
        size="small"
        data-testid={`todo-tip-cta-${tip.id}`}
        onClick={tip.onAction}
        sx={{ mt: 1.5, fontWeight: 700 }}
      >
        {tip.cta}
      </Button>
    </Box>
  );
};

export const TodoEmptyState: React.FC<{ onGoHome: () => void }> = ({ onGoHome }) => {
  const { t } = useTranslation();
  return (
    <Stack data-testid="todo-empty" alignItems="center" spacing={1.5} sx={{ py: 6, px: 3, textAlign: 'center' }}>
      <Box
        aria-hidden
        sx={{
          width: 72,
          height: 72,
          borderRadius: 3,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          bgcolor: 'rgba(15,118,110,0.10)',
          color: 'success.main',
        }}
      >
        <CheckCircleOutline sx={{ fontSize: 40 }} />
      </Box>
      <Typography variant="h6" fontWeight={700}>
        {t('business.todo.empty.title', 'You’re all caught up')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t('business.todo.empty.body', 'New to-dos and tips will show up here. Meanwhile, Home shows what’s happening now.')}
      </Typography>
      <Button variant="contained" onClick={onGoHome} data-testid="todo-empty-home" sx={{ mt: 1, fontWeight: 700 }}>
        {t('business.todo.empty.cta', 'Back to Home')}
      </Button>
    </Stack>
  );
};

