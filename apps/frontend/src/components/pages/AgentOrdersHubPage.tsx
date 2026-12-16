import { Close, Refresh, Search as SearchIcon } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  Chip,
  Collapse,
  Container,
  IconButton,
  InputAdornment,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useAgentContract } from '../../hooks/useAgentContract';
import { useAgentEarningsSummary } from '../../hooks/useAgentEarningsSummary';
import { useAgentFocus } from '../../hooks/useAgentFocus';
import { useAgentOrders } from '../../hooks/useAgentOrders';
import { useOpenOrders } from '../../hooks/useOpenOrders';
import { useStripeConnect } from '../../hooks/useStripeConnect';
import { swiftRadius } from '../../theme/themeUtils';
import { earnMoney } from '../../utils/agentHomeMode';
import {
  AGENT_ORDERS_FILTERS,
  agentOrdersHubIsEmpty,
  buildAgentOrdersHubSections,
  normalizeAgentOrdersFilter,
  type AgentOrdersFilter,
} from '../../utils/agentOrdersHub';
import { orderModifiedAtMs } from '../../utils/orderListSort';
import AvailableOrderCard from '../common/AvailableOrderCard';
import PersonaOrderCard from '../orders/PersonaOrderCard';
import SEOHead from '../seo/SEOHead';

type AnyOrder = Record<string, unknown> & { id: string };

const byModifiedDesc = <T,>(list: T[]) =>
  [...list].sort((a, b) => orderModifiedAtMs(b as never) - orderModifiedAtMs(a as never));

/**
 * Agent Orders: one place for everything. Active deliveries pinned first, then
 * what's available to claim, then history. Stats, search and filters on top.
 * Replaces the separate Active Orders and Available Orders menus.
 */
const AgentOrdersHubPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filter = normalizeAgentOrdersFilter(params.get('filter'));
  const [query, setQuery] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const { profile } = useUserProfileContext();
  const { focus } = useAgentFocus();
  const showAvailable = focus !== 'commercial';

  const { categorizedOrders, loading, error, refetch } = useAgentOrders();
  const {
    openOrders,
    loading: openLoading,
    refetch: refetchOpen,
    canClaim: ordersCanClaim,
  } = useOpenOrders();
  const { summary, refetch: refetchSummary } = useAgentEarningsSummary(true);
  const { status: connectStatus } = useStripeConnect();
  const isAgent = Boolean(profile?.agent);
  const { status: contractStatus } = useAgentContract(isAgent);
  const agreementRequired = Boolean(contractStatus?.required && !contractStatus.signed);
  const isStripeRail = connectStatus?.paymentRail === 'stripe';
  const stripeReady =
    !!connectStatus?.connected &&
    (connectStatus?.status === 'active' ||
      (!!connectStatus?.chargesEnabled && !!connectStatus?.payoutsEnabled));
  const canClaimOrders =
    Boolean(ordersCanClaim) ||
    (isStripeRail && stripeReady && contractStatus != null && !agreementRequired);

  useEffect(() => {
    void refetchOpen();
  }, [refetchOpen]);

  const active = useMemo(
    () =>
      byModifiedDesc([
        ...(categorizedOrders.active as unknown as AnyOrder[]),
        ...(categorizedOrders.inProgress as unknown as AnyOrder[]),
      ]),
    [categorizedOrders]
  );
  const available = useMemo(
    () =>
      (openOrders as unknown as AnyOrder[])
        .filter((o) => o.current_status === 'ready_for_pickup' && !o.assigned_agent_id)
        .sort((a, b) => {
          if (a.requires_fast_delivery && !b.requires_fast_delivery) return -1;
          if (!a.requires_fast_delivery && b.requires_fast_delivery) return 1;
          return orderModifiedAtMs(b as never) - orderModifiedAtMs(a as never);
        }),
    [openOrders]
  );

  const sections = useMemo(
    () =>
      buildAgentOrdersHubSections({
        active,
        available,
        completed: byModifiedDesc(categorizedOrders.completed as unknown as AnyOrder[]),
        cancelled: byModifiedDesc(categorizedOrders.cancelled as unknown as AnyOrder[]),
        filter,
        query,
        showAvailable,
      }),
    [active, available, categorizedOrders, filter, query, showAvailable]
  );

  const setFilter = (next: AgentOrdersFilter) => {
    const p = new URLSearchParams(params);
    if (next === 'all') p.delete('filter');
    else p.set('filter', next);
    setParams(p, { replace: true });
  };

  const refreshAll = () => {
    void refetch();
    void refetchOpen();
    void refetchSummary();
  };

  const chipLabel: Record<AgentOrdersFilter, string> = {
    all: t('agent.ordersHub.filterAll', 'All'),
    active: t('agent.ordersHub.filterActive', 'Active'),
    available: t('agent.ordersHub.filterAvailable', 'Available'),
    completed: t('agent.ordersHub.filterCompleted', 'Completed'),
  };
  const chips = AGENT_ORDERS_FILTERS.filter((f) => showAvailable || f !== 'available');

  const stats = [
    { id: 'active', value: String(active.length), label: t('agent.ordersHub.statActive', 'Active'), onClick: () => setFilter('active') },
    ...(showAvailable
      ? [{ id: 'available', value: String(available.length), label: t('agent.ordersHub.statAvailable', 'Available'), onClick: () => setFilter('available') }]
      : []),
    { id: 'deliveredToday', value: summary ? String(summary.todayDeliveryCount) : '—', label: t('agent.ordersHub.statDeliveredToday', 'Delivered today'), onClick: () => setFilter('completed') },
    {
      id: 'earnedToday',
      value: summary ? earnMoney(summary.todayEarnings, summary.currency, i18n.language) : '—',
      label: t('agent.ordersHub.statEarnedToday', 'Earned today'),
      onClick: () => navigate('/accounts'),
      money: true,
    },
  ];

  const firstLoad = (loading || openLoading) && active.length === 0 && available.length === 0;
  const history = [...sections.completed, ...sections.cancelled];
  const showHistoryList = filter === 'completed' || historyOpen || Boolean(query.trim());
  const sectionHeader = (id: string, title: string, count: number) => (
    <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1.5 }} data-testid={`orders-section-${id}`}>
      <Typography variant="h6" component="h2" fontWeight={700}>
        {title}
      </Typography>
      <Box sx={{ px: 1, py: 0.25, minWidth: 24, textAlign: 'center', borderRadius: 999, color: 'primary.main', fontWeight: 700, fontSize: '0.75rem', backgroundColor: 'rgba(10,79,181,0.12)' }}>
        {count}
      </Box>
    </Stack>
  );
  const grid = { display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } } as const;

  return (
    <>
      <SEOHead title={t('agent.ordersHub.title', 'Orders')} description={t('agent.ordersHub.emptyBody', '')} />
      <Container maxWidth="lg" sx={{ py: 2, pb: { xs: 12, md: 4 } }} data-testid="agent-orders-hub">
        <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
          <Typography variant="h4" component="h1" fontWeight={700} sx={{ flex: 1 }}>
            {t('agent.ordersHub.title', 'Orders')}
          </Typography>
          <IconButton onClick={refreshAll} aria-label={t('common.refresh', 'Refresh')}>
            <Refresh />
          </IconButton>
        </Stack>

        <Box
          data-testid="orders-stats"
          sx={{ display: 'grid', gap: 1.5, mb: 2, gridTemplateColumns: { xs: '1fr 1fr', md: `repeat(${stats.length}, 1fr)` } }}
        >
          {stats.map((s) => (
            <Card key={s.id} variant="outlined" sx={{ borderRadius: swiftRadius.card }} data-testid={`orders-stat-${s.id}`}>
              <CardActionArea onClick={s.onClick} sx={{ px: 2, py: 1.5 }}>
                <Typography variant="h5" fontWeight={700} noWrap sx={{ color: s.money ? 'success.dark' : 'text.primary' }}>
                  {s.value}
                </Typography>
                <Typography variant="body2" color="text.secondary" noWrap>
                  {s.label}
                </Typography>
              </CardActionArea>
            </Card>
          ))}
        </Box>

        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} sx={{ mb: 3 }}>
          <TextField
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('agent.ordersHub.searchPlaceholder', 'Order #, business or address')}
            size="small"
            fullWidth
            inputProps={{ 'data-testid': 'orders-search', 'aria-label': t('agent.ordersHub.searchPlaceholder', 'Order #, business or address') }}
            sx={{ maxWidth: { md: 420 }, bgcolor: 'background.paper' }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: query ? (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => setQuery('')} aria-label={t('common.clear', 'Clear')}>
                    <Close fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            }}
          />
          <Stack direction="row" spacing={1} sx={{ overflowX: 'auto', pb: 0.25 }}>
            {chips.map((f) => (
              <Chip
                key={f}
                data-testid={`orders-filter-${f}`}
                label={chipLabel[f]}
                clickable
                color={filter === f ? 'primary' : 'default'}
                variant={filter === f ? 'filled' : 'outlined'}
                onClick={() => setFilter(f)}
                sx={{ fontWeight: 600, bgcolor: filter === f ? undefined : 'background.paper' }}
              />
            ))}
          </Stack>
        </Stack>

        {error ? (
          <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={refreshAll}>{t('common.retry', 'Retry')}</Button>}>
            {t('common.listLoadError', 'Unable to load orders.')}
          </Alert>
        ) : null}

        {firstLoad ? (
          <Stack spacing={1.5}>
            <Skeleton variant="rounded" height={140} />
            <Skeleton variant="rounded" height={140} />
          </Stack>
        ) : agentOrdersHubIsEmpty(sections) && !(showAvailable && filter === 'available') ? (
          <Box sx={{ textAlign: 'center', py: 6 }} data-testid="orders-empty">
            <Typography variant="h6" fontWeight={700}>
              {query.trim()
                ? t('agent.ordersHub.noSearchMatch', 'No orders match your search.')
                : t('agent.ordersHub.emptyTitle', 'No orders here yet')}
            </Typography>
            {!query.trim() ? (
              <Typography color="text.secondary" sx={{ mt: 1 }}>
                {t('agent.ordersHub.emptyBody', 'Deliveries you claim show up here, with the ones you can claim below them.')}
              </Typography>
            ) : null}
          </Box>
        ) : (
          <Stack spacing={4}>
            {sections.active.length > 0 ? (
              <Box>
                {sectionHeader('active', t('agent.ordersHub.sectionActive', 'Active'), sections.active.length)}
                <Box sx={grid}>
                  {sections.active.map((o) => (
                    <PersonaOrderCard key={o.id} order={o} forcePersona="agent" prominent onActionComplete={refreshAll} />
                  ))}
                </Box>
              </Box>
            ) : null}

            {showAvailable && (filter === 'all' || filter === 'available') ? (
              <Box>
                {sectionHeader('available', t('agent.ordersHub.sectionAvailable', 'Available to claim'), sections.available.length)}
                {!canClaimOrders && available.length > 0 ? (
                  <Alert severity="info" sx={{ mb: 2 }} action={<Button component={Link} to="/open-orders" color="inherit" size="small">{t('agent.openOrders.completeSetupToClaim', 'Complete setup to claim')}</Button>}>
                    {t('agent.openOrders.previewBanner', 'These deliveries are available in your country. Complete verification to claim them.')}
                  </Alert>
                ) : null}
                {sections.available.length === 0 ? (
                  <Typography color="text.secondary" sx={{ py: 2 }}>
                    {query.trim()
                      ? t('agent.ordersHub.noSearchMatch', 'No orders match your search.')
                      : t('agent.ordersHub.noneAvailable', 'No deliveries to claim right now. Check back soon.')}
                  </Typography>
                ) : (
                  <Box sx={grid}>
                    {sections.available.map((o) => (
                      <AvailableOrderCard
                        key={o.id}
                        order={o as never}
                        onClaimSuccess={refreshAll}
                        isStripeRail={isStripeRail}
                        canClaimOrders={canClaimOrders}
                        agreementRequired={agreementRequired}
                      />
                    ))}
                  </Box>
                )}
              </Box>
            ) : null}

            {history.length > 0 ? (
              <Box>
                {filter === 'completed' ? (
                  sectionHeader('completed', t('agent.ordersHub.sectionHistory', 'Completed and cancelled'), history.length)
                ) : (
                  <Button
                    fullWidth
                    variant="outlined"
                    onClick={() => setHistoryOpen((v) => !v)}
                    data-testid="orders-history-toggle"
                    sx={{ justifyContent: 'space-between', textTransform: 'none', fontWeight: 700, borderRadius: swiftRadius.card, bgcolor: 'background.paper', py: 1.25 }}
                  >
                    {t('agent.ordersHub.sectionHistory', 'Completed and cancelled')} ({history.length})
                  </Button>
                )}
                <Collapse in={showHistoryList}>
                  <Box sx={{ ...grid, mt: filter === 'completed' ? 0 : 2 }}>
                    {history.map((o) => (
                      <PersonaOrderCard key={o.id} order={o} forcePersona="agent" />
                    ))}
                  </Box>
                </Collapse>
              </Box>
            ) : null}
          </Stack>
        )}
      </Container>
    </>
  );
};

export default AgentOrdersHubPage;
