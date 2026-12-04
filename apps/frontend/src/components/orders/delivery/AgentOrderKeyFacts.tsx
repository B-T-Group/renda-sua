import {
  CheckCircle,
  ErrorOutline,
  Refresh,
  Storefront,
  WhereToVote,
} from '@mui/icons-material';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { buildAgentOrderKeyFacts, type KeyFactRow } from '../model/agentOrderKeyFacts';
import type { OrderLike } from '../model/types';
import { StatusBadge } from '../shared/StatusBadge';

export interface AgentOrderKeyFactsProps {
  order: OrderLike;
  statusLabel?: string;
  live?: boolean;
  onRefresh?: () => void;
  trailing?: React.ReactNode;
}

const TICK_MS = 30_000;

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), TICK_MS);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

const toneColor: Record<KeyFactRow['tone'], string> = {
  neutral: 'text.primary',
  soon: 'warning.main',
  late: 'error.main',
  done: 'success.main',
};

function RowIcon({ row }: { row: KeyFactRow }) {
  if (row.tone === 'done') return <CheckCircle sx={{ color: 'success.main' }} />;
  if (row.tone === 'late') return <ErrorOutline sx={{ color: 'error.main' }} />;
  const color = row.tone === 'soon' ? 'warning.main' : 'primary.main';
  return row.id === 'pickup' ? (
    <Storefront sx={{ color }} />
  ) : (
    <WhereToVote sx={{ color }} />
  );
}

/**
 * Agent order detail header: the order number to read out at pickup, then
 * "Pick up by" and "Deliver by". These facts are shown only here.
 */
export const AgentOrderKeyFacts: React.FC<AgentOrderKeyFactsProps> = ({
  order,
  statusLabel,
  live = false,
  onRefresh,
  trailing,
}) => {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const facts = useMemo(
    () =>
      buildAgentOrderKeyFacts(order, now, i18n.language, (key, defaultValue, options) =>
        String(t(key, { defaultValue, ...(options ?? {}) }))
      ),
    [order, now, i18n.language, t]
  );

  return (
    <Card variant="outlined" sx={{ mb: 2 }} data-testid="agent-order-key-facts">
      <CardContent>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1.5}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
        >
          <Box>
            <Typography variant="overline" color="text.secondary" fontWeight={700}>
              {t('orders.delivery.keyFacts.orderNumber', 'Order number')}
            </Typography>
            <Typography
              variant="h4"
              component="p"
              fontWeight={800}
              color="primary.main"
              sx={{ letterSpacing: 0.5, lineHeight: 1.1 }}
              aria-label={t(
                'orders.delivery.keyFacts.orderNumberA11y',
                'Order number {{number}}',
                { number: facts.orderNumber }
              )}
            >
              #{facts.orderNumber}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <StatusBadge
              status={order.current_status}
              label={statusLabel}
              size="medium"
              showCompletedIcon
            />
            {live ? (
              <Chip
                size="small"
                label={t('orders.liveUpdates', 'Live')}
                color="success"
                variant="outlined"
                sx={{ fontWeight: 500 }}
              />
            ) : null}
            {onRefresh ? (
              <IconButton onClick={onRefresh} size="small" aria-label="refresh">
                <Refresh />
              </IconButton>
            ) : null}
            {trailing}
          </Stack>
        </Stack>

        {facts.rows.length > 0 ? (
          <>
            <Divider sx={{ my: 1.5 }} />
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={{ xs: 1.5, sm: 4 }}
              divider={<Divider flexItem orientation="vertical" sx={{ display: { xs: 'none', sm: 'block' } }} />}
            >
              {facts.rows.map((row) => (
                <Stack
                  key={row.id}
                  direction="row"
                  spacing={1.5}
                  alignItems="center"
                  data-testid={`agent-order-key-fact-${row.id}`}
                  sx={{ flex: 1, minWidth: 0 }}
                >
                  <RowIcon row={row} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography
                      variant="body2"
                      fontWeight={600}
                      color={row.tone === 'done' ? 'success.main' : 'text.secondary'}
                    >
                      {row.label}
                    </Typography>
                    {row.value ? (
                      <Typography variant="h6" fontWeight={700} sx={{ lineHeight: 1.25 }}>
                        {row.value}
                      </Typography>
                    ) : null}
                    {row.detail ? (
                      <Typography variant="caption" color="text.secondary">
                        {row.detail}
                      </Typography>
                    ) : null}
                  </Box>
                  {row.hint ? (
                    <Chip
                      size="small"
                      variant="outlined"
                      label={row.hint}
                      sx={{
                        fontWeight: 700,
                        color: toneColor[row.tone],
                        borderColor: toneColor[row.tone],
                      }}
                    />
                  ) : null}
                </Stack>
              ))}
            </Stack>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
};

export default AgentOrderKeyFacts;
