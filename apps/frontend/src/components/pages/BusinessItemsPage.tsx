import {
  AddPhotoAlternate as AddPhotoAlternateIcon,
  Link as LinkIcon,
  Download as DownloadIcon,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Paper,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useBusinessCatalogScope } from '../../hooks/useBusinessCatalogScope';
import AdminBusinessSelector from '../business/AdminBusinessSelector';
import { BusinessVerificationBanner } from '../business/BusinessVerificationBanner';
import { useBusinessItemsPageData } from '../../hooks/useBusinessItemsPageData';
import { useBusinessInventory } from '../../hooks/useBusinessInventory';
import { useItems, type Item } from '../../hooks/useItems';
import { isFoodCategoryName } from '../../constants/food';
import BusinessItemListRow from '../business/BusinessItemListRow';
import { listFilterCounts, matchesListFilter, type ItemListFilter } from '../../utils/items/itemListRow';
import ItemsFilterBar, {
  ItemsFilterState,
  ItemsSortBy,
} from '../business/ItemsFilterBar';
import {
  itemHasActiveDeal,
  itemHasActivePromotion,
} from '../../utils/businessItemListing';
import PromoteItemDialog from '../business/PromoteItemDialog';
import SEOHead from '../seo/SEOHead';
import { environment } from '../../config/environment';
import { buildFacebookCatalogCsvFromBusinessItems } from '../../utils/facebookCatalogCsv';
import FacebookExportSelectDialog from '../business/FacebookExportSelectDialog';

function sortBusinessItemsBy(list: Item[], sortBy: ItemsSortBy): Item[] {
  if (sortBy === 'default') return [...list];
  const next = [...list];
  const time = (a: Item, b: Item) =>
    new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  switch (sortBy) {
    case 'price_asc':
      return next.sort((a, b) => a.price - b.price);
    case 'price_desc':
      return next.sort((a, b) => b.price - a.price);
    case 'created_asc':
      return next.sort(time);
    case 'created_desc':
      return next.sort((a, b) => time(b, a));
    default:
      return next;
  }
}

// Skeleton rows while the list loads
const ItemsCardsSkeleton: React.FC = () => (
  <Stack spacing={1} sx={{ maxWidth: 960 }}>
    {Array.from(new Array(5)).map((_, index) => (
      <Paper key={index} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Skeleton variant="rounded" width={64} height={64} />
          <Box sx={{ flex: 1 }}>
            <Skeleton variant="text" width="50%" />
            <Skeleton variant="text" width="30%" />
            <Skeleton variant="rounded" width={110} height={22} />
          </Box>
        </Stack>
      </Paper>
    ))}
  </Stack>
);

const BusinessItemsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const {
    profile,
    loading: profileLoading,
    error: profileError,
  } = useUserProfileContext();
  const {
    effectiveBusinessId,
    isPlatformAdmin,
    isViewingOtherBusiness,
    canSuperUserActions,
    setSelectedBusinessId,
    ownBusinessId,
    businessQuerySuffix,
    businessQueryParams,
  } = useBusinessCatalogScope();
  const [searchParams] = useSearchParams();
  const locationFilterId = searchParams.get('location') || undefined;
  const moderationFilter = searchParams.get('moderation');
  const [promoteItem, setPromoteItem] = useState<any | null>(null);
  const [listFilter, setListFilter] = useState<ItemListFilter>('all');
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [facebookExportSelectOpen, setFacebookExportSelectOpen] = useState(false);

  // Filter state
  const [filters, setFilters] = useState<ItemsFilterState>({
    searchText: '',
    statusFilter: 'all',
    categoryFilter: 'all',
    brandFilter: 'all',
    stockFilter: 'all',
    specialListingFilter: 'all',
    sortBy: 'default',
    favoritesFilter: 'all',
  });

  const {
    items,
    businessLocations,
    loading: pageDataLoading,
    error: pageDataError,
    mergeItemIntoList,
    refreshListItem,
  } = useBusinessItemsPageData(effectiveBusinessId);


  const {
    loading: itemsLoading,
    error: itemsError,
    updateItem,
  } = useItems(effectiveBusinessId, { skipInitialItemsFetch: true });

  useBusinessInventory(effectiveBusinessId, { skipInitialFetch: true });

  const navigate = useNavigate();

  const loading = pageDataLoading || itemsLoading;
  const error = pageDataError || itemsError;


  const itemPathSuffix = businessQuerySuffix;

  const locationFilterName = useMemo(() => {
    if (!locationFilterId) return null;
    const match = businessLocations?.find(
      (loc: { id: string; name?: string }) => loc.id === locationFilterId
    );
    return match?.name ?? null;
  }, [businessLocations, locationFilterId]);

  const addFromImagePath = useMemo(() => {
    const params = new URLSearchParams();
    if (businessQueryParams?.businessId) {
      params.set('businessId', businessQueryParams.businessId);
    }
    if (locationFilterId) {
      params.set('location', locationFilterId);
    }
    const qs = params.toString();
    return qs
      ? `/business/items/add-from-image?${qs}`
      : '/business/items/add-from-image';
  }, [businessQueryParams?.businessId, locationFilterId]);

  const addFromUrlPath = useMemo(() => {
    const params = new URLSearchParams();
    if (businessQueryParams?.businessId) {
      params.set('businessId', businessQueryParams.businessId);
    }
    if (locationFilterId) {
      params.set('location', locationFilterId);
    }
    const qs = params.toString();
    return qs
      ? `/business/items/add-from-url?${qs}`
      : '/business/items/add-from-url';
  }, [businessQueryParams?.businessId, locationFilterId]);

  const downloadFacebookCatalogCsv = (selectedItemIds: Set<string>) => {
    if (selectedItemIds.size === 0) {
      return;
    }
    const { filename, csv, rowCount } = buildFacebookCatalogCsvFromBusinessItems({
      items: items ?? [],
      webOrigin: environment.webAppOrigin,
      quantityToSell: 5,
      currencyCode: 'XAF',
      productCategoryLanguage: i18n.language?.startsWith('fr') ? 'fr' : 'en',
      itemIds: selectedItemIds,
    });

    if (rowCount === 0) {
      enqueueSnackbar(
        t(
          'business.items.facebookExport.empty',
          'No inventory rows found to export.'
        ),
        { variant: 'warning' }
      );
      return;
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.URL.revokeObjectURL(url);

    enqueueSnackbar(
      t(
        'business.items.facebookExport.success',
        'Exported {{count}} rows for Facebook',
        { count: rowCount }
      ),
      { variant: 'success' }
    );
  };

  const handleOpenFacebookExportSelect = () => {
    setFacebookExportSelectOpen(true);
  };

  const handleConfirmFacebookExport = (selectedItemIds: Set<string>) => {
    try {
      downloadFacebookCatalogCsv(selectedItemIds);
      setFacebookExportSelectOpen(false);
    } catch (error: any) {
      enqueueSnackbar(
        t(
          'business.items.facebookExport.error',
          'Failed to export Facebook CSV'
        ),
        { variant: 'error' }
      );
    }
  };

  const handleViewItem = (item: Item) => {
    navigate(`/business/items/${item.id}${itemPathSuffix}`, { state: { item } });
  };

  const handlePromoteItem = (item: any) => {
    if (!item.business_inventories?.length) {
      enqueueSnackbar(
        t(
          'business.items.promotion.noInventory',
          'Add inventory for this item before promoting'
        ),
        { variant: 'warning' }
      );
      return;
    }
    setPromoteItem(item);
  };

  const handleToggleItemActive = useCallback(
    async (row: Item, isActive: boolean) => {
      if (isActive && row.moderation_status !== 'approved') {
        enqueueSnackbar(
          t(
            'business.items.moderation.activateRequiresApproval',
            'Item must be approved before it can be activated.'
          ),
          { variant: 'warning' }
        );
        return;
      }
      setTogglingId(row.id);
      try {
        const updated = await updateItem(row.id, { is_active: isActive }, {
          skipRefetch: true,
        });
        if (updated) {
          mergeItemIntoList(row.id, updated);
        }
        enqueueSnackbar(
          t('business.items.activeStatusUpdated', 'Listing status updated'),
          { variant: 'success' }
        );
      } catch (err: any) {
        enqueueSnackbar(
          t(
            'business.items.activeStatusUpdateError',
            'Failed to update listing status'
          ),
          { variant: 'error' }
        );
      } finally {
        setTogglingId(null);
      }
    },
    [updateItem, mergeItemIntoList, enqueueSnackbar, t]
  );

  const itemMatchesSearchText = (item: Item, q: string): boolean => {
    const needle = q.toLowerCase();
    if (item.name.toLowerCase().includes(needle)) return true;
    if (item.description?.toLowerCase().includes(needle)) return true;
    if (item.sku?.toLowerCase().includes(needle)) return true;
    return (
      item.item_tags?.some((it) =>
        it.tag?.name?.toLowerCase().includes(needle)
      ) ?? false
    );
  };

  // Helper function to get stock status
  const getItemStockStatus = (item: any): string => {
    const inventory = item.business_inventories?.[0];
    if (!inventory) return 'noInventory';

    if (isFoodCategoryName(item.item_sub_category?.item_category?.name)) {
      return inventory.is_active === false ? 'outOfStock' : 'inStock';
    }

    const quantity = inventory.computed_available_quantity || 0;
    const reorderPoint = inventory.reorder_point || 0;

    if (quantity === 0) return 'outOfStock';
    if (quantity <= reorderPoint) return 'lowStock';
    return 'inStock';
  };

  // Filter items based on search and filters
  const filteredItems =
    items?.filter((item) => {
      const matchesLocation =
        !locationFilterId ||
        (item.business_inventories ?? []).some(
          (inv) =>
            inv.business_location_id === locationFilterId ||
            inv.business_location?.id === locationFilterId
        );

      const matchesSearch =
        filters.searchText === '' ||
        itemMatchesSearchText(item, filters.searchText);

      const matchesStatus =
        filters.statusFilter === 'all' ||
        (filters.statusFilter === 'active' && item.is_active) ||
        (filters.statusFilter === 'inactive' && !item.is_active);

      const matchesCategory =
        filters.categoryFilter === 'all' ||
        (filters.categoryFilter === '_no_category' && !item.item_sub_category) ||
        item.item_sub_category?.name === filters.categoryFilter;

      const matchesBrand =
        filters.brandFilter === 'all' ||
        (filters.brandFilter === '_no_brand' && !item.brand) ||
        item.brand?.name === filters.brandFilter;

      const matchesStock =
        filters.stockFilter === 'all' ||
        getItemStockStatus(item) === filters.stockFilter;

      const sl = filters.specialListingFilter;
      let matchesSpotlight = true;
      if (sl === 'deals') matchesSpotlight = itemHasActiveDeal(item);
      else if (sl === 'promotions') matchesSpotlight = itemHasActivePromotion(item);
      else if (sl === 'deals_or_promotions') {
        matchesSpotlight =
          itemHasActiveDeal(item) || itemHasActivePromotion(item);
      }

      const fav = Boolean(item.is_favorite);
      const matchesFavorites =
        filters.favoritesFilter === 'all' ||
        (filters.favoritesFilter === 'favorites' && fav) ||
        (filters.favoritesFilter === 'not_favorites' && !fav);

      const matchesModeration =
        !moderationFilter ||
        item.moderation_status === moderationFilter;

      return (
        matchesLocation &&
        matchesSearch &&
        matchesStatus &&
        matchesCategory &&
        matchesBrand &&
        matchesStock &&
        matchesSpotlight &&
        matchesFavorites &&
        matchesModeration
      );
    }) || [];

  const sortedItems = useMemo(
    () => sortBusinessItemsBy(filteredItems, filters.sortBy),
    [filteredItems, filters.sortBy]
  );
  const listCounts = listFilterCounts(sortedItems as never);
  const visibleItems = sortedItems.filter((item) => matchesListFilter(item as never, listFilter));

  // Get unique categories and brands for filters
  const categories = Array.from(
    new Set(
      items
        ?.map((item) => item.item_sub_category?.name)
        .filter((name): name is string => Boolean(name)) || []
    )
  );
  // Stats: total count and per-category count (for display at top)
  const totalItemCount = items?.length ?? 0;
  const categoryCount = new Set(
    (items ?? []).map((item) => item.item_sub_category?.name ?? '_no_category')
  ).size;

  const brandsInItems = Array.from(
    new Set(
      items
        ?.map((item) => item.brand?.name)
        .filter((name): name is string => Boolean(name)) || []
    )
  );

  if (profileLoading) {
    return (
      <Container maxWidth={false} disableGutters sx={{ mt: 0, mb: 0, px: 1 }}>
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '400px',
            gap: 2,
          }}
        >
          <CircularProgress size={60} />
          <Typography variant="h6" color="text.secondary">
            {t('common.loading')}
          </Typography>
        </Box>
      </Container>
    );
  }

  if (profileError) {
    return (
      <Container maxWidth={false} disableGutters sx={{ mt: 0, mb: 0, px: 1 }}>
        <Alert severity="error">
          <Typography variant="h6" gutterBottom>
            {t('common.errorLoadingData')}
          </Typography>
          <Typography variant="body2">{profileError}</Typography>
        </Alert>
      </Container>
    );
  }

  if (!profile?.business) {
    return (
      <Container maxWidth={false} disableGutters sx={{ mt: 0, mb: 0, px: 1 }}>
        <Alert severity="error">
          {t('business.dashboard.noBusinessProfile')}
        </Alert>
      </Container>
    );
  }

  return (
    <Container maxWidth={false} disableGutters sx={{ mt: 0, mb: 0, px: 1 }}>
      <SEOHead
        title={t('seo.business-items.title')}
        description={t('seo.business-items.description')}
        keywords={t('seo.business-items.keywords')}
      />

      <BusinessVerificationBanner />

      {isPlatformAdmin && (
        <AdminBusinessSelector
          selectedBusinessId={effectiveBusinessId}
          ownBusinessId={ownBusinessId}
          ownBusinessName={profile.business.name}
          isViewingOtherBusiness={isViewingOtherBusiness}
          onChange={(businessId) => {
            setSelectedBusinessId(businessId);
          }}
        />
      )}

      {/* Title row: title + subtitle, actions */}
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', sm: 'center' }}
        gap={1}
        sx={{ mb: 1.5 }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h5" fontWeight={600} sx={{ lineHeight: 1.25 }}>
            {t('business.items.title').split(' ').slice(0, -1).join(' ')}{' '}
            <Box component="span" color="error.main">
              {t('business.items.title').split(' ').slice(-1)[0]}
            </Box>
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {locationFilterName
              ? t('business.items.locationFilter', 'Items at {{name}}', {
                  name: locationFilterName,
                })
              : t('business.items.subtitle', {
                  count: totalItemCount,
                  categories: categoryCount,
                })}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ flexShrink: 0 }}>
          <Button
            variant="outlined"
            color="error"
            startIcon={<AddPhotoAlternateIcon />}
            onClick={() => navigate(addFromImagePath)}
            size="small"
            sx={{ borderRadius: 0 }}
          >
            {t('business.items.addFromImage', 'Create new item')}
          </Button>
          <Button
            variant="outlined"
            color="primary"
            startIcon={<LinkIcon />}
            onClick={() => navigate(addFromUrlPath)}
            size="small"
            sx={{ borderRadius: 0 }}
            data-testid="business-items-import-url-btn"
          >
            {t('business.urlImport.chooser.fromUrl', 'Import from URL')}
          </Button>
          {isPlatformAdmin && (
            <Button
              variant="outlined"
              color="primary"
              startIcon={<DownloadIcon />}
              onClick={handleOpenFacebookExportSelect}
              size="small"
              sx={{ borderRadius: 0 }}
              disabled={loading || (items?.length ?? 0) === 0}
            >
              {t(
                'business.items.facebookExport.button',
                'Export for Facebook (CSV)'
              )}
            </Button>
          )}
        </Stack>
      </Stack>

      <Paper sx={{ width: '100%' }} elevation={0}>
        <Box sx={{ pt: 0.5, pb: 0.5 }}>
          <ItemsFilterBar
            filters={filters}
            onFiltersChange={setFilters}
            categories={categories}
            brands={brandsInItems}
            totalItems={items?.length || 0}
            filteredItemsCount={filteredItems.length}
          />

          {!moderationFilter && listCounts.all > 0 ? (
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ my: 1 }} data-testid="item-list-filters">
              {(['all', 'attention', 'hidden'] as const)
                .filter((key) => key === 'all' || listCounts[key] > 0 || listFilter === key)
                .map((key) => {
                  const fallback = { all: 'All {{count}}', attention: 'Needs attention {{count}}', hidden: 'Hidden {{count}}' }[key];
                  const on = listFilter === key;
                  return (
                    <Chip
                      key={key}
                      label={t(`business.itemList.filters.${key}`, fallback, { count: listCounts[key] })}
                      color={on ? 'primary' : 'default'}
                      variant={on ? 'filled' : 'outlined'}
                      onClick={() => setListFilter(key)}
                      aria-pressed={on}
                      data-testid={`item-list-filter-${key}`}
                    />
                  );
                })}
            </Stack>
          ) : null}

          {loading ? (
            <ItemsCardsSkeleton />
          ) : error ? (
            <Alert severity="error">{error}</Alert>
          ) : !filteredItems || filteredItems.length === 0 ? (
            <Alert severity="info">{t('business.items.noItemsFound')}</Alert>
          ) : visibleItems.length === 0 ? (
            <Alert severity="info">{t('business.itemList.filters.empty', 'Nothing here right now.')}</Alert>
          ) : (
            <Stack spacing={1} sx={{ maxWidth: 960 }} data-testid="item-list">
              {visibleItems.map((item) => (
                <BusinessItemListRow
                  key={item.id}
                  item={item}
                  onOpen={handleViewItem}
                  onToggleVisible={(row, visible) => void handleToggleItemActive(row, visible)}
                  toggling={togglingId === item.id}
                  onPromote={canSuperUserActions ? handlePromoteItem : undefined}
                />
              ))}
            </Stack>
          )}
        </Box>
      </Paper>

      {/* Dialogs */}
      <PromoteItemDialog
        open={Boolean(promoteItem)}
        onClose={() => setPromoteItem(null)}
        item={promoteItem}
        businessId={effectiveBusinessId}
        onSaved={() => {
          if (promoteItem?.id) void refreshListItem(promoteItem.id);
        }}
      />

      <FacebookExportSelectDialog
        open={facebookExportSelectOpen}
        onClose={() => setFacebookExportSelectOpen(false)}
        items={sortedItems}
        onConfirm={handleConfirmFacebookExport}
      />
    </Container>
  );
};

export default BusinessItemsPage;
