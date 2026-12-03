import { Box, Chip, Stack, Typography, alpha, useTheme } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useLoginMethodDialog } from '../../hooks/useLoginMethodDialog';
import { AssistantMarkdown } from '../pages/AssistantMarkdown';
import type {
  AssistantListMeta,
  AssistantResultCard,
  AssistantUserCardDetails,
} from './assistantResultCards';

const ACTION_KEYS = {
  item: ['assistant.card.viewItem', 'View item'],
  order: ['assistant.card.viewOrder', 'View order'],
  rental: ['assistant.card.viewRental', 'View rental'],
  store: ['assistant.card.viewStore', 'View restaurant'],
  sign_in: ['assistant.card.signIn', 'Sign in'],
  user: ['assistant.card.openProfile', 'Open profile'],
} as const;

export function AssistantEntityCards({
  cards,
  listMeta,
}: {
  cards: AssistantResultCard[];
  listMeta?: AssistantListMeta;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { openLoginDialog, loginMethodDialog } = useLoginMethodDialog('/assistant');
  if (!cards.length) return null;

  const userCards = cards.filter((card) => card.kind === 'user');
  const otherCards = cards.filter((card) => card.kind !== 'user');

  return (
    <Stack spacing={1} sx={{ mt: 1, width: '100%' }} data-testid="assistant-entity-cards">
      {otherCards.map((card) => (
        <EntityCard
          key={`${card.kind}:${card.id}`}
          card={card}
          actionLabel={t(ACTION_KEYS[card.kind][0], ACTION_KEYS[card.kind][1])}
          onOpen={() => openCard(card, navigate, openLoginDialog)}
        />
      ))}
      {userCards.map((card) => (
        <UserIdentityCard
          key={`${card.kind}:${card.id}`}
          card={card}
          actionLabel={t(ACTION_KEYS.user[0], ACTION_KEYS.user[1])}
          onOpen={() => openCard(card, navigate, openLoginDialog)}
        />
      ))}
      {listMeta && userCards.length ? <ListMetaFooter meta={listMeta} /> : null}
      {loginMethodDialog}
    </Stack>
  );
}

function EntityCard({
  card,
  actionLabel,
  onOpen,
}: {
  card: AssistantResultCard;
  actionLabel: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const title = card.kind === 'sign_in'
    ? t('assistant.card.signInTitle', 'Sign in to see your account')
    : card.title || '';
  return (
    <Box
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        p: 1.5,
        borderRadius: '20px',
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: 'background.paper',
        cursor: 'pointer',
        '&:hover': { opacity: 0.84 },
      }}
    >
      {card.kind !== 'sign_in' ? <CardImage url={card.imageUrl} title={title} /> : null}
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="body1" noWrap sx={{ fontWeight: 600 }}>{title}</Typography>
        {card.priceLabel ? (
          <Typography variant="body2" color="text.secondary">{card.priceLabel}</Typography>
        ) : null}
        <Stack direction="row" spacing={1.5} sx={{ mt: 0.5 }} alignItems="center">
          <Typography variant="body2" color="primary" sx={{ fontWeight: 600 }}>{actionLabel}</Typography>
          {card.secondaryHref ? <ReorderLink href={card.secondaryHref} /> : null}
        </Stack>
      </Box>
    </Box>
  );
}

function UserIdentityCard({
  card,
  actionLabel,
  onOpen,
}: {
  card: AssistantResultCard;
  actionLabel: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const user = card.user;
  const title = card.title || '';
  const initials = initialsFrom(title);
  return (
    <Box
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
      data-testid="assistant-user-card"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        p: 1.5,
        borderRadius: '20px',
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: 'background.paper',
        cursor: 'pointer',
        '&:hover': {
          borderColor: 'primary.main',
          backgroundColor: alpha(theme.palette.primary.main, 0.04),
        },
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: 44,
          height: 44,
          borderRadius: '14px',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          bgcolor: 'action.hover',
          color: 'text.secondary',
          fontWeight: 700,
          fontSize: '0.8125rem',
        }}
      >
        {initials}
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <Typography variant="body1" noWrap sx={{ fontWeight: 600 }}>
            {title}
          </Typography>
          {user ? <AccountTypeChip accountType={user.accountType} /> : null}
          {user?.verified ? (
            <Chip
              size="small"
              label={t('assistant.card.verified', 'Verified')}
              sx={{ height: 22, fontWeight: 600 }}
            />
          ) : null}
        </Stack>
        {user?.email ? (
          <Typography variant="body2" color="text.secondary" noWrap>
            {user.email}
          </Typography>
        ) : null}
        {user?.phone ? (
          <Typography variant="body2" color="text.secondary" noWrap>
            {user.phone}
          </Typography>
        ) : null}
        <Typography variant="body2" color="primary" sx={{ fontWeight: 600, mt: 0.5 }}>
          {actionLabel}
        </Typography>
      </Box>
    </Box>
  );
}

function AccountTypeChip({
  accountType,
}: {
  accountType: AssistantUserCardDetails['accountType'];
}) {
  const { t } = useTranslation();
  const label =
    accountType === 'client'
      ? t('assistant.card.accountType.client', 'Client')
      : accountType === 'agent'
        ? t('assistant.card.accountType.agent', 'Agent')
        : t('assistant.card.accountType.business', 'Business');
  return <Chip size="small" label={label} sx={{ height: 22, fontWeight: 600 }} />;
}

function ListMetaFooter({ meta }: { meta: AssistantListMeta }) {
  const { t } = useTranslation();
  const remaining = Math.max(0, meta.total - (meta.page - 1) * meta.limit);
  const shown = Math.min(meta.limit, remaining);
  return (
    <Stack spacing={0.5} sx={{ pt: 0.5 }} data-testid="assistant-list-meta">
      <Typography variant="caption" color="text.secondary">
        {t('assistant.card.showingOf', 'Showing {{shown}} of {{total}}', {
          shown,
          total: meta.total,
        })}
      </Typography>
      {meta.hasMore ? (
        <Typography variant="caption" color="text.secondary">
          {t(
            'assistant.card.askNextPage',
            'Ask for “next page” or “show more” to see older accounts.'
          )}
        </Typography>
      ) : null}
    </Stack>
  );
}

function CardImage({ url, title }: { url?: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return <Box sx={{ width: 64, height: 64, borderRadius: '16px', bgcolor: 'action.hover', flexShrink: 0 }} />;
  }
  return (
    <Box
      component="img"
      src={url}
      alt={title}
      onError={() => setFailed(true)}
      sx={{ width: 64, height: 64, borderRadius: '16px', objectFit: 'cover', flexShrink: 0 }}
    />
  );
}

function ReorderLink({ href }: { href: string }) {
  const { t } = useTranslation();
  const label = t('assistant.card.reorder', 'Reorder');
  return (
    <Box
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      sx={{ '& p': { m: 0 }, '& a': { fontWeight: 600, color: 'text.secondary' } }}
    >
      <AssistantMarkdown content={`[${label}](${href})`} rich />
    </Box>
  );
}

function openCard(
  card: AssistantResultCard,
  navigate: (path: string) => void,
  openLogin: () => void
) {
  if (card.kind === 'sign_in') {
    openLogin();
    return;
  }
  if (card.href) navigate(card.href);
}

function initialsFrom(title: string): string {
  const parts = title.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}
