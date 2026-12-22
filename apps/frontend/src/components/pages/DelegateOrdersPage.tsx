import {
  Alert,
  Box,
  Button,
  Container,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { Refresh as RefreshIcon } from '@mui/icons-material';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useBusinessOrdersLiveRevision } from '../../hooks/useBusinessOrdersLive';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { OrdersApiPrefixProvider } from '../../contexts/OrdersApiPrefixContext';
import {
  DELEGATE_ACTIVE_FILTER,
  useDelegateOrders,
} from '../../hooks/useDelegateOrders';
import {
  BUSINESS_ORDER_QUEUE_FILTERS,
  matchesBusinessOrderQueue,
  orderToPhaseInput,
  type BusinessOrderQueue,
} from '../../utils/orderPhase';
import { sortOrdersByModifiedDesc } from '../../utils/orderListSort';
import PersonaOrderCard from '../orders/PersonaOrderCard';
import LoadingPage from '../common/LoadingPage';
import { DELEGATION_PERMISSIONS } from '../../types/delegation';
import { useBusinessOrderSales } from '../../hooks/useBusinessOrderSales';
import BusinessSalesControls from '../business/orders/BusinessSalesControls';
import BusinessSalesResults from '../business/orders/BusinessSalesResults';
import { useBusinessSalesPageState } from '../business/orders/useBusinessSalesPageState';
import LocationPauseBar from '../business/location-settings/LocationPauseBar';

const QUEUE_LABELS: Record<BusinessOrderQueue, [string, string]> = {
  confirm: ['orders.queue.confirm', 'Confirm'],
  prep: ['orders.queue.prep', 'Prep'],
  pickup: ['orders.queue.pickup', 'Ready'],
  issues: ['orders.queue.issues', 'Issues'],
  all: ['orders.queue.all', 'All'],
};

const DelegateOrdersPageInner: React.FC = () => {
  const { t } = useTranslation();
  const { isDelegationContext, activeDelegation } = useUserProfileContext();
  // ?period= / ?view= choose the period and Orders | By item.
  const sales = useBusinessSalesPageState();
  const liveRevision = useBusinessOrdersLiveRevision();
  const salesBounded = sales.bounded || sales.view === 'items';
  const canReadOrders =
    !!activeDelegation?.permissions?.includes(DELEGATION_PERMISSIONS.ORDERS_READ);
  // A bounded period loads GET /delegate/orders/sales only, never the full list.
  const listEnabled = isDelegationContext && canReadOrders && !salesBounded;
  const { orders, loading, error, refreshOrders, fetchOrders, loadMore, hasMore } =
    useDelegateOrders({
      enabled: listEnabled,
    });
  const salesData = useBusinessOrderSales({
    enabled: isDelegationContext && canReadOrders && salesBounded,
    delegate: true,
    period: sales.period === 'all' ? 'today' : sales.period,
    status: sales.status,
    liveRevision,
  });
  // Live order changes (delegate Hasura subscription): refresh the visible list once
  // per coalesced change. Period / By item views refresh through liveRevision above.
  const seenLiveRevision = useRef(liveRevision);
  useEffect(() => {
    if (liveRevision === seenLiveRevision.current) return;
    seenLiveRevision.current = liveRevision;
    if (!listEnabled) return;
    void refreshOrders();
  }, [liveRevision, refreshOrders, listEnabled]);
  const [queue, setQueue] = useState<BusinessOrderQueue>('confirm');
  const [search, setSearch] = useState('');

  const canRead = activeDelegation?.permissions?.includes(
    DELEGATION_PERMISSIONS.ORDERS_READ
  );
  const canManage = activeDelegation?.permissions?.includes(
    DELEGATION_PERMISSIONS.ORDERS_MANAGE
  );

  useEffect(() => {
    if (!listEnabled) return;
    const term = search.trim();
    if (term && queue === 'all') {
      void fetchOrders({ search: term }, true);
      return;
    }
    if (term) {
      void fetchOrders({ ...DELEGATE_ACTIVE_FILTER, search: term }, false);
      return;
    }
    if (queue === 'all') {
      void fetchOrders({}, true);
      return;
    }
    void fetchOrders(DELEGATE_ACTIVE_FILTER, false);
  }, [queue, search, fetchOrders, listEnabled]);

  useEffect(() => {
    if (!listEnabled) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void refreshOrders();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const onMessage = (event: MessageEvent) => {
      if (event.data?.orderId) void refreshOrders();
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, [refreshOrders, listEnabled]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortOrdersByModifiedDesc(
      orders.filter((order) => {
        if (
          !matchesBusinessOrderQueue(
            orderToPhaseInput(order as never),
            queue
          )
        ) {
          return false;
        }
        if (!q) return true;
        return (
          order.order_number?.toLowerCase().includes(q) ||
          order.client?.user?.first_name?.toLowerCase().includes(q) ||
          order.client?.user?.last_name?.toLowerCase().includes(q)
        );
      })
    );
  }, [orders, queue, search]);

  if (!isDelegationContext) {
    return <Navigate to="/select-persona" replace />;
  }

  if (!canRead && activeDelegation) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <Alert severity="warning">
          {t(
            'delegation.orders.noPermission',
            'You do not have permission to view orders for this location.'
          )}
        </Alert>
      </Container>
    );
  }

  if (!salesBounded && loading && orders.length === 0) {
    return (
      <LoadingPage
        message={t('delegation.orders.loading', 'Loading location orders')}
        subtitle={t('common.pleaseWait', 'Please wait')}
        showProgress
      />
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', sm: 'center' }}
        spacing={1.5}
        sx={{ mb: 2 }}
      >
        <Box>
          <Typography variant="h4" fontWeight={800}>
            {t('delegation.orders.title', 'Location orders')}
          </Typography>
          <Typography color="text.secondary">
            {activeDelegation
              ? `${activeDelegation.locationName} · ${activeDelegation.businessName}`
              : null}
          </Typography>
        </Box>
        <Button
          startIcon={<RefreshIcon />}
          variant="outlined"
          onClick={() => (salesBounded ? salesData.refresh() : void refreshOrders())}
        >
          {t('common.refresh', 'Refresh')}
        </Button>
      </Stack>

      {activeDelegation ? (
        <LocationPauseBar
          locationId={activeDelegation.locationId}
          locationName={activeDelegation.locationName}
          canManage={Boolean(canManage)}
        />
      ) : null}

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <BusinessSalesControls
        view={sales.view}
        period={sales.period}
        status={sales.status}
        bounded={salesBounded}
        onPeriodChange={sales.setPeriod}
        onViewChange={sales.setView}
        onStatusChange={sales.setStatus}
      />

      {salesBounded ? (
        <BusinessSalesResults
          view={sales.view}
          data={salesData.data}
          loading={salesData.loading}
          error={salesData.error}
          onRetry={salesData.refresh}
          detailBasePath="/delegate/orders"
        />
      ) : (
        <>
      <TextField
        size="small"
        fullWidth
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t(
          'delegation.orders.search',
          'Search by order number or client'
        )}
        sx={{ mb: 2 }}
      />

      <Tabs
        value={queue}
        onChange={(_, v) => setQueue(v as BusinessOrderQueue)}
        variant="scrollable"
        allowScrollButtonsMobile
        sx={{ mb: 2 }}
      >
        {BUSINESS_ORDER_QUEUE_FILTERS.map((key) => (
          <Tab
            key={key}
            value={key}
            label={t(QUEUE_LABELS[key][0], QUEUE_LABELS[key][1])}
          />
        ))}
      </Tabs>

      {queue === 'issues' && canManage ? (
        <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
          <Button href="/delegate/failed-deliveries">
            {t('business.failedDeliveries.title', 'Failed deliveries')}
          </Button>
          <Button href="/delegate/failed-pickups">
            {t('business.failedPickups.title', 'Failed pickups')}
          </Button>
        </Stack>
      ) : null}

      {filtered.length === 0 ? (
        <Alert severity="info">
          {t('delegation.orders.empty', 'No orders in this queue')}
        </Alert>
      ) : (
        <Stack spacing={2}>
          {filtered.map((order) => (
            <PersonaOrderCard
              key={order.id}
              order={order as never}
              forcePersona="business"
              detailBasePath="/delegate/orders"
              onActionComplete={() => void refreshOrders()}
            />
          ))}
        </Stack>
      )}
      {hasMore ? (
        <Button sx={{ mt: 2 }} onClick={() => void loadMore()}>
          {t('common.loadMore', 'Load more')}
        </Button>
      ) : null}
        </>
      )}
    </Container>
  );
};

const DelegateOrdersPage: React.FC = () => (
  <OrdersApiPrefixProvider value="/delegate">
    <DelegateOrdersPageInner />
  </OrdersApiPrefixProvider>
);

export default DelegateOrdersPage;
