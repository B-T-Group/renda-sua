import {
  CheckCircle,
  Close,
  FilterList,
  HourglassEmpty,
  LocalShipping,
  Refresh,
  Search as SearchIcon,
  ShoppingBag,
} from '@mui/icons-material';
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Drawer,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import React, { useEffect, useRef, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useOrders, type OrderFilters } from '../../hooks/useOrders';
import { useBusinessOrderSales } from '../../hooks/useBusinessOrderSales';
import BusinessSalesControls from '../business/orders/BusinessSalesControls';
import BusinessSalesResults from '../business/orders/BusinessSalesResults';
import { useBusinessSalesPageState } from '../business/orders/useBusinessSalesPageState';
import { useBusinessLocations } from '../../hooks/useBusinessLocations';
import {
  ordersLocationFromSearch,
  withLocationFilter,
} from '../../utils/businessLocationStats';
import { useBusinessOrdersLiveRevision } from '../../hooks/useBusinessOrdersLive';
import { sortOrdersByModifiedDesc } from '../../utils/orderListSort';
import {
  BUSINESS_ORDER_QUEUE_FILTERS,
  matchesBusinessOrderQueue,
  matchesOrderHub,
  orderToPhaseInput,
  resolveOrderPhase,
  type BusinessOrderQueue,
  type OrderHubFilter,
} from '../../utils/orderPhase';
import AddressAlert from '../common/AddressAlert';
import { CookedFoodStartCookingStrip } from '../business/food/CookedFoodStartCookingStrip';
import OrdersGroupedList from '../orders/OrdersGroupedList';
import PersonaOrderCard from '../orders/PersonaOrderCard';
import { getOrderStatusBoxColor } from '../orders/shared';

import SEOHead from '../seo/SEOHead';
import { BrandHero, onDarkContainedSx, onDarkOutlinedSx } from '../common/BrandHero';
import LocationPauseBar from '../business/location-settings/LocationPauseBar';
import LocationOrdersCard from '../business/location-settings/LocationOrdersCard';

const QUEUE_LABELS: Record<BusinessOrderQueue, [string, string]> = {
  confirm: ['orders.queue.confirm', 'Confirm'],
  prep: ['orders.queue.prep', 'Prep'],
  pickup: ['orders.queue.pickup', 'Ready'],
  issues: ['orders.queue.issues', 'Issues'],
  all: ['orders.queue.all', 'All'],
};

/** Higher rank = list first for agents (most advanced / actionable stage). */
const AGENT_ORDER_STATUS_RELEVANCE: Record<string, number> = {
  out_for_delivery: 100,
  in_transit: 90,
  picked_up: 80,
  assigned_to_agent: 70,
  ready_for_pickup: 60,
  preparing: 45,
  confirmed: 40,
  pending_payment: 25,
  pending: 20,
  delivered: 15,
  complete: 12,
  refund_requested: 14,
  refund_approved_full: 13,
  refund_approved_partial: 13,
  refund_approved_replace: 13,
  refund_rejected: 11,
  failed: 8,
  refunded: 8,
  cancelled: 0,
};

// Loading Skeleton Components
const OrderCardSkeleton: React.FC = () => (
  <Card sx={{ mb: 2 }}>
    <Skeleton variant="rectangular" height={8} />
    <CardContent>
      <Skeleton variant="text" width="40%" height={32} sx={{ mb: 1 }} />
      <Skeleton variant="text" width="30%" height={20} sx={{ mb: 2 }} />
      <Box sx={{ display: 'flex', gap: 2, mb: 2 }}>
        <Skeleton
          variant="rectangular"
          width={120}
          height={120}
          sx={{ borderRadius: 2 }}
        />
        <Box sx={{ flex: 1 }}>
          <Skeleton variant="text" width="60%" height={24} sx={{ mb: 1 }} />
          <Skeleton variant="text" width="80%" height={20} sx={{ mb: 1 }} />
          <Skeleton variant="text" width="70%" height={20} />
        </Box>
      </Box>
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Skeleton variant="text" width="30%" height={40} />
        <Skeleton
          variant="rectangular"
          width={120}
          height={40}
          sx={{ borderRadius: 1 }}
        />
      </Box>
    </CardContent>
  </Card>
);

const StatsCardSkeleton: React.FC = () => (
  <Card>
    <CardContent>
      <Skeleton variant="circular" width={48} height={48} sx={{ mb: 2 }} />
      <Skeleton variant="text" width="60%" height={24} />
      <Skeleton variant="text" width="40%" height={32} />
    </CardContent>
  </Card>
);

const OrdersPage: React.FC = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const { profile, userType } = useUserProfileContext();
  /** Orders UI follows `users.user_type_id`, not nested client/agent/business rows. */
  const isOrdersAgent = profile?.user_type_id === 'agent';
  const isOrdersBusiness = profile?.user_type_id === 'business';
  const isOrdersClient = profile?.user_type_id === 'client';

  const [filters, setFilters] = useState<OrderFilters>({
    search: '',
    status: '',
    dateFrom: '',
    dateTo: '',
  });
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [selectedTab, setSelectedTab] = useState<string>('all');
  const [hubSegment, setHubSegment] = useState<OrderHubFilter>('action_needed');
  const [queueFilter, setQueueFilter] =
    useState<BusinessOrderQueue>('all');

  const liveRevision = useBusinessOrdersLiveRevision();
  const seenLiveRevision = useRef(liveRevision);
  const [searchParams, setSearchParams] = useSearchParams();

  // Business owners: ?period= / ?view= choose the period and Orders | By item.
  const sales = useBusinessSalesPageState();
  const businessPersona = profile?.user_type_id === 'business';
  const salesUiActive =
    businessPersona && searchParams.get('cashReconciliation') !== 'pending';
  const salesBounded = salesUiActive && (sales.bounded || sales.view === 'items');
  // Wait for the profile before the first list load so a business opening a
  // bounded period (e.g. /orders?period=today) never calls GET /orders.
  // Before the profile is known, only hold the list back when the URL asks
  // for a bounded period, so client/agent orders load exactly as before.
  const listEnabled = profile
    ? !(businessPersona && salesBounded)
    : !(sales.bounded || sales.view === 'items');

  // Use unified orders hook that handles user type on backend
  const {
    orders: fetchedOrders,
    loading: listLoading,
    error,
    fetchOrders,
    refreshOrders,
  } = useOrders({ enabled: listEnabled });
  const salesLocationId = businessPersona
    ? ordersLocationFromSearch(searchParams.toString())
    : null;
  const salesData = useBusinessOrderSales({
    enabled: salesBounded,
    period: sales.period === 'all' ? 'today' : sales.period,
    status: sales.status,
    locationId: salesLocationId,
    liveRevision,
  });
  const loading = salesBounded ? salesData.loading : listLoading;

  // Deep link from the pay-after confirm dialog: /orders?queue=prep
  const queueParam = searchParams.get('queue');
  useEffect(() => {
    if (
      queueParam &&
      (BUSINESS_ORDER_QUEUE_FILTERS as string[]).includes(queueParam)
    ) {
      setQueueFilter(queueParam as BusinessOrderQueue);
    }
  }, [queueParam]);

  const isCashReconciliationView =
    isOrdersBusiness && searchParams.get('cashReconciliation') === 'pending';

  // Opened from a business location (/orders?location=<id>): only its orders.
  const locationId = isOrdersBusiness
    ? ordersLocationFromSearch(searchParams.toString())
    : null;
  const { locations: businessLocations } = useBusinessLocations(
    isOrdersBusiness ? profile?.business?.id : undefined
  );
  const locationName =
    businessLocations.find((item) => item.id === locationId)?.name ??
    t('orders.thisLocation', 'this location');
  const pauseLocationId =
    locationId ??
    (isOrdersBusiness && businessLocations.length === 1
      ? businessLocations[0].id
      : null);
  const pauseLocationName =
    businessLocations.find((item) => item.id === pauseLocationId)?.name ??
    locationName;
  const lastLocationId = useRef<string | null>(locationId);
  useEffect(() => {
    const changed = lastLocationId.current !== locationId;
    lastLocationId.current = locationId;
    if (!listEnabled) return;
    if (isCashReconciliationView || (!locationId && !changed)) return;
    void fetchOrders(withLocationFilter({}, locationId));
  }, [locationId, isCashReconciliationView, fetchOrders, listEnabled]);

  // The unfiltered first load can land after the filtered one; never show
  // another location's orders while a location is selected.
  const orders = useMemo(
    () =>
      locationId
        ? fetchedOrders.filter(
            (order) =>
              !('business_location_id' in order) ||
              (order as { business_location_id?: string }).business_location_id ===
                locationId
          )
        : fetchedOrders,
    [fetchedOrders, locationId]
  );

  const clearLocationFilter = () => {
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        next.delete('location');
        return next;
      },
      { replace: true }
    );
  };

  useEffect(() => {
    if (userType !== 'business') return;
    if (liveRevision === seenLiveRevision.current) return;
    if (!listEnabled) {
      seenLiveRevision.current = liveRevision;
      return;
    }
    seenLiveRevision.current = liveRevision;
    void refreshOrders(true);
  }, [liveRevision, refreshOrders, userType, listEnabled]);

  useEffect(() => {
    if (!isCashReconciliationView) {
      return;
    }
    setSelectedTab('all');
    void fetchOrders({
      reconciliation_status: 'pending_manual_reconciliation',
    });
  }, [isCashReconciliationView, fetchOrders]);

  const clearCashReconciliationFilter = () => {
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        next.delete('cashReconciliation');
        return next;
      },
      { replace: true }
    );
    if (listEnabled) void fetchOrders({});
  };

  const handleFilterChange = (newFilters: Partial<OrderFilters>) => {
    setFilters((prev) => ({ ...prev, ...newFilters }));
  };

  const handleApplyFilters = () => {
    if (!listEnabled) return;
    fetchOrders(withLocationFilter(filters, locationId));
  };

  const handleClearFilters = () => {
    const clearedFilters = {
      search: '',
      status: '',
      dateFrom: '',
      dateTo: '',
    };
    setFilters(clearedFilters);
    if (!listEnabled) return;
    fetchOrders(withLocationFilter(clearedFilters, locationId));
  };

  // Group by status and order statuses with 'complete' last
  const statusOrder = useMemo(
    () => [
      'pending',
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'assigned_to_agent',
      'picked_up',
      'in_transit',
      'out_for_delivery',
      'delivered',
      'cancelled',
      'failed',
      'refunded',
      'complete',
    ],
    []
  );

  const tabGroups = useMemo(
    () => ({
      all: {
        label: t('orders.tabs.all', 'All Orders'),
        statuses: statusOrder,
      },
      pending: {
        label: t('orders.tabs.pending', 'Pending'),
        statuses: ['pending', 'pending_payment'],
      },
      active: {
        label: t('orders.tabs.active', 'Active'),
        statuses: [
          'confirmed',
          'preparing',
          'ready_for_pickup',
          'assigned_to_agent',
          'picked_up',
          'in_transit',
          'out_for_delivery',
        ],
      },
      delivered: {
        label: t('orders.tabs.delivered', 'Delivered'),
        statuses: ['delivered', 'complete'],
      },
      cancelled: {
        label: t('orders.tabs.cancelled', 'Cancelled'),
        statuses: ['cancelled', 'failed', 'refunded'],
      },
    }),
    [statusOrder, t]
  );

  const actionNeededCount = useMemo(() => {
    if (!isOrdersClient) return 0;
    return (orders || []).filter((order) =>
      matchesOrderHub(
        resolveOrderPhase(orderToPhaseInput(order), 'client'),
        'action_needed'
      )
    ).length;
  }, [isOrdersClient, orders]);

  const filteredOrdersByTab = useMemo(() => {
    let list = orders || [];
    if (!isOrdersClient && selectedTab !== 'all') {
      const tabStatuses =
        tabGroups[selectedTab as keyof typeof tabGroups]?.statuses || [];
      list = list.filter((order) =>
        tabStatuses.includes(order.current_status || '')
      );
    }
    if (isOrdersClient) {
      list = list.filter((order) =>
        matchesOrderHub(
          resolveOrderPhase(orderToPhaseInput(order), 'client'),
          hubSegment
        )
      );
    }
    if (isOrdersBusiness && !isCashReconciliationView) {
      list = list.filter((order) =>
        matchesBusinessOrderQueue(
          resolveOrderPhase(orderToPhaseInput(order), 'business'),
          queueFilter
        )
      );
    }
    return list;
  }, [
    orders,
    selectedTab,
    tabGroups,
    isOrdersClient,
    hubSegment,
    isOrdersBusiness,
    isCashReconciliationView,
    queueFilter,
  ]);

  const sortedOrdersForList = useMemo(
    () => sortOrdersByModifiedDesc(filteredOrdersByTab),
    [filteredOrdersByTab]
  );

  const useGroupedOrdersList =
    selectedTab === 'all' && !isCashReconciliationView && !filters.status;

  const handleTabChange = (_event: React.SyntheticEvent, newValue: string) => {
    setSelectedTab(newValue);
  };

  // Determine page titles and content based on user type
  const getPageTitle = () => {
    if (isOrdersBusiness) {
      return t('business.orders.title', 'Business Orders');
    }
    if (isOrdersAgent) {
      return t('agent.orders.title', 'Agent Orders');
    }
    return t('client.orders.title', 'My Orders');
  };

  const getPageSubtitle = () => {
    if (isOrdersBusiness) {
      return t('business.orders.subtitle', 'Manage your business orders');
    }
    if (isOrdersAgent) {
      return t('agent.orders.subtitle', 'Manage assigned deliveries');
    }
    return t('client.orders.subtitle', 'Track your orders and deliveries');
  };

  // Calculate order stats (excluding cancelled from total; breakdown by status)
  const orderStats = useMemo(() => {
    const nonCancelled = orders.filter((o) => o.current_status !== 'cancelled');
    const total = nonCancelled.length;
    const byStatus: Record<string, number> = {};
    nonCancelled.forEach((o) => {
      const s = o.current_status || '';
      byStatus[s] = (byStatus[s] ?? 0) + 1;
    });
    const activeOrders = nonCancelled.filter((o) =>
      [
        'confirmed',
        'preparing',
        'ready_for_pickup',
        'assigned_to_agent',
        'picked_up',
        'in_transit',
        'out_for_delivery',
      ].includes(o.current_status || '')
    );
    const pending = nonCancelled.filter((o) =>
      ['pending', 'pending_payment'].includes(o.current_status || '')
    );
    const delivered = nonCancelled.filter((o) =>
      ['delivered', 'complete'].includes(o.current_status || '')
    );

    return {
      total,
      active: activeOrders.length,
      pending: pending.length,
      delivered: delivered.length,
      byStatus,
    };
  }, [orders]);

  // Filters Component for reuse in drawer and desktop
  const FiltersContent = () => (
    <Stack spacing={2}>
      <TextField
        label={t('orders.filters.search', 'Search orders')}
        value={filters.search}
        onChange={(e) => handleFilterChange({ search: e.target.value })}
        size="small"
        fullWidth
        placeholder={t(
          'orders.searchPlaceholder',
          'Order number, business name...'
        )}
      />
      <FormControl size="small" fullWidth>
        <InputLabel>{t('orders.filters.status', 'Status')}</InputLabel>
        <Select
          value={filters.status}
          onChange={(e) => handleFilterChange({ status: e.target.value })}
          label={t('orders.filters.status', 'Status')}
        >
          <MenuItem value="">
            {t('orders.filters.allStatuses', 'All Statuses')}
          </MenuItem>
          <MenuItem value="pending">
            {t('common.orderStatus.pending', 'Pending')}
          </MenuItem>
          <MenuItem value="confirmed">
            {t('common.orderStatus.confirmed', 'Confirmed')}
          </MenuItem>
          <MenuItem value="preparing">
            {t('common.orderStatus.preparing', 'Preparing')}
          </MenuItem>
          <MenuItem value="ready_for_pickup">
            {t('common.orderStatus.ready_for_pickup', 'Ready for Pickup')}
          </MenuItem>
          <MenuItem value="assigned_to_agent">
            {t('common.orderStatus.assigned_to_agent', 'Assigned')}
          </MenuItem>
          <MenuItem value="picked_up">
            {t('common.orderStatus.picked_up', 'Picked Up')}
          </MenuItem>
          <MenuItem value="in_transit">
            {t('common.orderStatus.in_transit', 'In Transit')}
          </MenuItem>
          <MenuItem value="out_for_delivery">
            {t('common.orderStatus.out_for_delivery', 'Out for Delivery')}
          </MenuItem>
          <MenuItem value="delivered">
            {t('common.orderStatus.delivered', 'Delivered')}
          </MenuItem>
          <MenuItem value="cancelled">
            {t('common.orderStatus.cancelled', 'Cancelled')}
          </MenuItem>
        </Select>
      </FormControl>
      <TextField
        label={t('orders.filters.dateFrom', 'From Date')}
        type="date"
        value={filters.dateFrom}
        onChange={(e) => handleFilterChange({ dateFrom: e.target.value })}
        size="small"
        fullWidth
        InputLabelProps={{ shrink: true }}
      />
      <TextField
        label={t('orders.filters.dateTo', 'To Date')}
        type="date"
        value={filters.dateTo}
        onChange={(e) => handleFilterChange({ dateTo: e.target.value })}
        size="small"
        fullWidth
        InputLabelProps={{ shrink: true }}
      />
      <Stack direction="row" spacing={1}>
        <Button
          variant="contained"
          onClick={() => {
            handleApplyFilters();
            if (isMobile) setFilterDrawerOpen(false);
          }}
          startIcon={<SearchIcon />}
          fullWidth
        >
          {t('common.search', 'Search')}
        </Button>
        <Button variant="outlined" onClick={handleClearFilters} fullWidth>
          {t('common.clear', 'Clear')}
        </Button>
      </Stack>
    </Stack>
  );

  const handleRefresh = () => {
    if (salesBounded) salesData.refresh();
    else if (listEnabled) void refreshOrders();
  };

  const headerRow = (
    <Box
      sx={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        mb: isOrdersBusiness ? 0 : 2,
        gap: 2,
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography
          variant="h4"
          component="h1"
          gutterBottom={!isOrdersClient}
          fontWeight="bold"
          sx={{ fontSize: { xs: '1.75rem', md: '2.125rem' }, color: 'inherit' }}
        >
          {getPageTitle()}
        </Typography>
        {!isOrdersClient ? (
          <Typography
            variant="body1"
            sx={{ color: isOrdersBusiness ? 'rgba(255,255,255,0.85)' : 'text.secondary' }}
          >
            {getPageSubtitle()}
          </Typography>
        ) : null}
      </Box>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
        {isOrdersBusiness && (
          <Button
            variant="contained"
            color="primary"
            href="/orders/batch"
            disableElevation
            sx={{ display: { xs: 'none', sm: 'inline-flex' }, ...onDarkContainedSx }}
          >
            {t('orders.batch.button', 'Batch processing')}
          </Button>
        )}
        <Button
          variant="outlined"
          onClick={handleRefresh}
          startIcon={<Refresh />}
          sx={{
            display: { xs: 'none', sm: 'flex' },
            ...(isOrdersBusiness ? onDarkOutlinedSx : {}),
          }}
        >
          {t('common.refresh', 'Refresh')}
        </Button>
        <IconButton
          onClick={handleRefresh}
          aria-label={t('common.refresh', 'Refresh')}
          sx={{
            display: { xs: 'flex', sm: 'none' },
            ...(isOrdersBusiness ? { color: 'common.white' } : {}),
          }}
        >
          <Refresh />
        </IconButton>
      </Box>
    </Box>
  );

  return (
    <>
      <SEOHead title={getPageTitle()} description={getPageSubtitle()} />
      <Container
        maxWidth="xl"
        sx={{ py: { xs: 2, md: 4 }, px: { xs: 0, sm: 2 } }}
      >
        {/* Header Section */}
        <Box sx={{ mb: 4 }}>
          {isOrdersBusiness ? (
            <BrandHero data-testid="business-orders-hero" sx={{ mb: 2 }}>
              {headerRow}
            </BrandHero>
          ) : (
            headerRow
          )}

          {/* Address Alert - Only for clients */}
          {isOrdersClient && <AddressAlert />}
          {isOrdersBusiness && !loading ? (
            <CookedFoodStartCookingStrip orders={orders ?? []} />
          ) : null}
        </Box>

        {isOrdersBusiness && !isCashReconciliationView ? (
          pauseLocationId ? (
            <LocationPauseBar
              locationId={pauseLocationId}
              locationName={pauseLocationName}
            />
          ) : (
            <Box sx={{ mb: 2 }}>
              <LocationOrdersCard allLocations={businessLocations.length > 1} />
            </Box>
          )
        ) : null}

        {locationId && !isCashReconciliationView && (
          <Alert
            severity="info"
            sx={{ mb: 2 }}
            data-testid="orders-location-filter"
            action={
              <Button
                color="inherit"
                size="small"
                onClick={clearLocationFilter}
                data-testid="orders-location-filter-clear"
              >
                {t('orders.allLocations', 'All locations')}
              </Button>
            }
          >
            {t('orders.locationFilter', 'Showing {{name}}', { name: locationName })}
          </Alert>
        )}

        {salesUiActive ? (
          <BusinessSalesControls
            view={sales.view}
            period={sales.period}
            status={sales.status}
            bounded={salesBounded}
            onPeriodChange={sales.setPeriod}
            onViewChange={sales.setView}
            onStatusChange={sales.setStatus}
          />
        ) : null}

        {salesBounded ? (
          <BusinessSalesResults
            view={sales.view}
            data={salesData.data}
            loading={salesData.loading}
            error={salesData.error}
            onRetry={salesData.refresh}
          />
        ) : (
          <>
        {/* Stats Cards — business / agent only (client uses hub segments) */}
        {!isOrdersClient && loading ? (
          <Grid container spacing={2} sx={{ mb: 4 }}>
            {[1, 2, 3, 4].map((i) => (
              <Grid key={i} size={{ xs: 6, sm: 6, md: 3 }}>
                <StatsCardSkeleton />
              </Grid>
            ))}
          </Grid>
        ) : null}
        {!isOrdersClient && !loading ? (
          <Grid container spacing={2} sx={{ mb: 4 }}>
            <Grid size={{ xs: 6, sm: 6, md: 3 }}>
              <Card
                sx={{
                  height: '100%',
                  bgcolor: 'primary.50',
                  borderLeft: 4,
                  borderColor: 'primary.main',
                }}
              >
                <CardContent>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      mb: 1,
                    }}
                  >
                    <ShoppingBag color="primary" sx={{ fontSize: 40 }} />
                    <Typography variant="h4" fontWeight="bold" color="primary">
                      {orderStats.total}
                    </Typography>
                  </Box>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    fontWeight="medium"
                  >
                    {t('orders.stats.total', 'Total Orders')}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>

            <Grid size={{ xs: 6, sm: 6, md: 3 }}>
              <Card
                sx={{
                  height: '100%',
                  bgcolor: 'warning.50',
                  borderLeft: 4,
                  borderColor: 'warning.main',
                }}
              >
                <CardContent>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      mb: 1,
                    }}
                  >
                    <HourglassEmpty color="warning" sx={{ fontSize: 40 }} />
                    <Typography
                      variant="h4"
                      fontWeight="bold"
                      color="warning.main"
                    >
                      {orderStats.pending}
                    </Typography>
                  </Box>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    fontWeight="medium"
                  >
                    {t('orders.stats.pending', 'Pending')}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>

            <Grid size={{ xs: 6, sm: 6, md: 3 }}>
              <Card
                sx={{
                  height: '100%',
                  bgcolor: 'info.50',
                  borderLeft: 4,
                  borderColor: 'info.main',
                }}
              >
                <CardContent>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      mb: 1,
                    }}
                  >
                    <LocalShipping color="info" sx={{ fontSize: 40 }} />
                    <Typography
                      variant="h4"
                      fontWeight="bold"
                      color="info.main"
                    >
                      {orderStats.active}
                    </Typography>
                  </Box>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    fontWeight="medium"
                  >
                    {t('orders.stats.active', 'Active')}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>

            <Grid size={{ xs: 6, sm: 6, md: 3 }}>
              <Card
                sx={{
                  height: '100%',
                  bgcolor: 'success.50',
                  borderLeft: 4,
                  borderColor: 'success.main',
                }}
              >
                <CardContent>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      mb: 1,
                    }}
                  >
                    <CheckCircle color="success" sx={{ fontSize: 40 }} />
                    <Typography
                      variant="h4"
                      fontWeight="bold"
                      color="success.main"
                    >
                      {orderStats.delivered}
                    </Typography>
                  </Box>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    fontWeight="medium"
                  >
                    {t('orders.stats.delivered', 'Delivered')}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          </Grid>
        ) : null}

        {/* Orders by status breakdown (excluding cancelled) */}
        {!isOrdersClient &&
          !loading &&
          Object.keys(orderStats.byStatus).length > 0 && (
          <Paper sx={{ p: 2, mb: 4 }}>
            <Typography variant="subtitle2" color="text.secondary" gutterBottom>
              {t('orders.stats.byStatus', 'Orders by status')}
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              {Object.entries(orderStats.byStatus)
                .sort(([a], [b]) =>
                  isOrdersAgent
                    ? (AGENT_ORDER_STATUS_RELEVANCE[b] ?? 0) -
                      (AGENT_ORDER_STATUS_RELEVANCE[a] ?? 0)
                    : a.localeCompare(b)
                )
                .map(([status, n]) => (
                  <Box
                    key={status}
                    sx={{
                      bgcolor: getOrderStatusBoxColor(status),
                      color: 'text.primary',
                      px: 1.25,
                      py: 0.75,
                      borderRadius: 1,
                      fontSize: '0.75rem',
                      fontWeight: 500,
                    }}
                  >
                    {t(`common.orderStatus.${status}`, status)}: {n}
                  </Box>
                ))}
            </Box>
          </Paper>
        )}

        {/* Desktop Filters */}
        <Paper sx={{ p: 3, mb: 3, display: { xs: 'none', md: 'block' } }}>
          <FiltersContent />
        </Paper>

        {/* Mobile Filter Button */}
        <Box sx={{ mb: 2, display: { xs: 'block', md: 'none' } }}>
          <Button
            variant="outlined"
            fullWidth
            startIcon={<FilterList />}
            onClick={() => setFilterDrawerOpen(true)}
            endIcon={
              filters.search ||
              filters.status ||
              filters.dateFrom ||
              filters.dateTo ? (
                <Badge color="primary" variant="dot" />
              ) : null
            }
          >
            {t('orders.filters.title', 'Filters')}
          </Button>
        </Box>

        {/* Mobile Filter Drawer */}
        <Drawer
          anchor="bottom"
          open={filterDrawerOpen}
          onClose={() => setFilterDrawerOpen(false)}
          PaperProps={{
            sx: {
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              maxHeight: '85vh',
            },
          }}
        >
          <Box sx={{ p: 3 }}>
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                mb: 3,
              }}
            >
              <Typography variant="h6" fontWeight="bold">
                {t('orders.filters.title', 'Filters')}
              </Typography>
              <IconButton
                onClick={() => setFilterDrawerOpen(false)}
                size="small"
              >
                <Close />
              </IconButton>
            </Box>
            <FiltersContent />
          </Box>
        </Drawer>

        {/* Client hub / Business queue */}
        {isOrdersClient && (
          <Paper
            elevation={0}
            sx={{
              p: 1.5,
              mb: 2,
              borderRadius: 2,
              border: 1,
              borderColor: 'divider',
              overflowX: 'auto',
            }}
          >
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              {(
                [
                  ['all', t('orders.hub.all', 'All')],
                  ['action_needed', t('orders.hub.actionNeeded', 'Action')],
                  ['waiting', t('orders.hub.waiting', 'Waiting')],
                  ['past', t('orders.hub.past', 'Past')],
                ] as const
              ).map(([value, label]) => {
                const selected = hubSegment === value;
                const chip = (
                  <Chip
                    label={label}
                    clickable
                    color={selected ? 'primary' : 'default'}
                    variant={selected ? 'filled' : 'outlined'}
                    onClick={() => setHubSegment(value)}
                    sx={{ fontWeight: selected ? 700 : 500 }}
                  />
                );
                if (value === 'action_needed' && actionNeededCount > 0) {
                  return (
                    <Badge
                      key={value}
                      badgeContent={actionNeededCount}
                      color="primary"
                      sx={{ '& .MuiBadge-badge': { fontWeight: 700 } }}
                    >
                      {chip}
                    </Badge>
                  );
                }
                return <Box key={value}>{chip}</Box>;
              })}
            </Stack>
          </Paper>
        )}

        {isOrdersBusiness && !isCashReconciliationView && (
          <Paper
            elevation={0}
            sx={{
              p: 1.5,
              mb: 2,
              borderRadius: 2,
              border: 1,
              borderColor: 'divider',
            }}
          >
            <ToggleButtonGroup
              exclusive
              fullWidth
              size="small"
              value={queueFilter}
              onChange={(_e, value: BusinessOrderQueue | null) => {
                if (value) setQueueFilter(value);
              }}
              sx={{ flexWrap: 'wrap' }}
            >
              {BUSINESS_ORDER_QUEUE_FILTERS.map((q) => (
                <ToggleButton key={q} value={q} sx={{ flex: '1 1 auto', minWidth: 72 }}>
                  {t(QUEUE_LABELS[q][0], QUEUE_LABELS[q][1])}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Paper>
        )}

        {/* Status Tabs — business / agent only (client uses hub segments) */}
        {!isOrdersClient ? (
          <Paper sx={{ mb: 3, display: 'flex', flexDirection: 'column' }}>
            <Tabs
              value={selectedTab}
              onChange={handleTabChange}
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
              sx={{
                borderBottom: 1,
                borderColor: 'divider',
                '& .MuiTab-root': {
                  textTransform: 'none',
                  fontWeight: 500,
                  minHeight: 48,
                },
              }}
            >
              {Object.entries(tabGroups).map(([key, group]) => {
                const count =
                  key === 'all'
                    ? orders.length
                    : (orders || []).filter((order) =>
                        group.statuses.includes(order.current_status || '')
                      ).length;

                return (
                  <Tab
                    key={key}
                    label={
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        {group.label}
                        <Chip
                          label={count}
                          size="small"
                          sx={{
                            height: 20,
                            fontSize: '0.75rem',
                            minWidth: 20,
                          }}
                        />
                      </Box>
                    }
                    value={key}
                  />
                );
              })}
            </Tabs>
          </Paper>
        ) : null}

        {/* Error Display */}
        {error && (
          <Alert
            severity="error"
            sx={{ mb: 2 }}
            action={
              <Button
                color="inherit"
                size="small"
                onClick={handleRefresh}
              >
                {t('common.retry', 'Retry')}
              </Button>
            }
          >
            {error}
          </Alert>
        )}

        {isCashReconciliationView && (
          <Alert
            severity="info"
            sx={{ mb: 2 }}
            action={
              <Button
                color="inherit"
                size="small"
                onClick={clearCashReconciliationFilter}
              >
                {t(
                  'orders.cashReconciliationClearFilter',
                  'Show all orders'
                )}
              </Button>
            }
          >
            {t(
              'orders.cashReconciliationViewBanner',
              'Showing only orders pending cash reconciliation. Open an order to collect mobile payment and settle payouts.'
            )}
          </Alert>
        )}

        {/* Orders List */}
        {loading ? (
          <Box>
            {[1, 2, 3].map((i) => (
              <OrderCardSkeleton key={i} />
            ))}
          </Box>
        ) : filteredOrdersByTab.length === 0 ? (
          <Paper
            sx={{
              p: 6,
              textAlign: 'center',
              bgcolor: 'grey.50',
              border: '2px dashed',
              borderColor: 'grey.300',
            }}
          >
            <ShoppingBag sx={{ fontSize: 80, color: 'grey.400', mb: 2 }} />
            <Typography variant="h5" gutterBottom fontWeight="bold">
              {t('orders.noOrdersFound', 'No Orders Yet')}
            </Typography>
            <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
              {isCashReconciliationView
                ? t(
                    'orders.noCashReconciliationOrders',
                    'No orders are waiting for cash reconciliation right now.'
                  )
                : isOrdersClient
                  ? hubSegment === 'action_needed'
                    ? t(
                        'orders.hub.emptyActionNeeded',
                        'Nothing needs your attention right now.'
                      )
                    : hubSegment === 'waiting'
                      ? t('orders.hub.emptyWaiting', 'No orders waiting.')
                      : hubSegment === 'past'
                        ? t('orders.hub.emptyPast', 'No past orders yet.')
                        : t(
                            'orders.hub.emptyAll',
                            'When you place an order, it will appear here.'
                          )
                  : isOrdersBusiness && queueFilter !== 'all'
                    ? t('orders.queue.empty', 'No items in this queue.')
                    : selectedTab === 'all'
                      ? t(
                          'orders.noOrdersMessage',
                          'When you place an order, it will appear here'
                        )
                      : t(
                          'orders.noOrdersInTab',
                          `No orders found in ${
                            tabGroups[selectedTab as keyof typeof tabGroups]
                              ?.label || 'this category'
                          }`
                        )}
            </Typography>
            {!isOrdersClient && selectedTab !== 'all' ? (
              <Button
                variant="outlined"
                size="large"
                onClick={() => setSelectedTab('all')}
                sx={{ mt: 2 }}
              >
                {t('orders.viewAllOrders', 'View All Orders')}
              </Button>
            ) : null}
          </Paper>
        ) : useGroupedOrdersList ? (
          <OrdersGroupedList
            orders={sortedOrdersForList}
            onActionComplete={refreshOrders}
          />
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {sortedOrdersForList.map((order) => (
              <PersonaOrderCard
                key={order.id}
                order={order}
                onActionComplete={refreshOrders}
              />
            ))}
          </Box>
        )}
          </>
        )}
      </Container>
    </>
  );
};

export default OrdersPage;
