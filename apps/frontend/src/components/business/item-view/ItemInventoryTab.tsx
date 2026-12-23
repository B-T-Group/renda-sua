import {
  Add as AddIcon,
  DeleteOutline as DeleteOutlineIcon,
  Inventory as InventoryIcon,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  LinearProgress,
  Stack,
  Typography,
} from '@mui/material';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import { Item } from '../../../hooks/useItems';
import { useApiClient } from '../../../hooks/useApiClient';
import { businessItemsApiParams } from '../../../utils/businessItemsApiParams';
import { isFoodCatalogItem } from '../../../constants/food';
import ConfirmationModal from '../../common/ConfirmationModal';
import FoodAvailabilitySection from '../food/FoodAvailabilitySection';
import {
  AnyInventory,
  formatItemCurrency,
  getStockStatus,
  ItemBusinessInventory,
} from './itemViewHelpers';

interface ItemInventoryTabProps {
  item: Item;
  businessId?: string;
  canSuperUserActions: boolean;
  onUpdateInventory: (inventory?: AnyInventory) => void;
  onAddLocation: () => void;
  onManageDeals: (inventory: AnyInventory) => void;
  onInventoryChanged: () => void;
}

interface LocationCardProps {
  inventory: ItemBusinessInventory;
  itemId: string;
  currency: string;
  canSuperUserActions: boolean;
  showFoodHours?: boolean;
  isFood?: boolean;
  onUpdateInventory: (inventory: AnyInventory) => void;
  onManageDeals: (inventory: AnyInventory) => void;
  onRemove: (inventory: ItemBusinessInventory) => void;
}

const LocationCard: React.FC<LocationCardProps> = ({
  inventory,
  itemId,
  currency,
  canSuperUserActions,
  showFoodHours = false,
  isFood = false,
  onUpdateInventory,
  onManageDeals,
  onRemove,
}) => {
  const { t } = useTranslation();
  const stockStatus = getStockStatus(inventory);
  const borderColor = isFood
    ? inventory.is_active === false
      ? 'error'
      : 'success'
    : stockStatus.color;

  return (
    <Card
      variant="outlined"
      sx={{
        height: '100%',
        borderColor: `${borderColor}.main`,
        borderWidth: 2,
        transition: 'all 0.3s ease',
        '&:hover': { boxShadow: 4, transform: 'translateY(-2px)' },
      }}
    >
      <CardContent>
        <Box sx={{ mb: 2 }}>
          <Typography variant="h6" fontWeight="bold" gutterBottom>
            {inventory.business_location?.name}
          </Typography>
          {isFood ? (
            <Chip
              label={
                inventory.is_active === false
                  ? t('business.inventory.status.unavailable', 'Unavailable')
                  : t('business.inventory.status.available', 'Available')
              }
              size="small"
              color={inventory.is_active === false ? 'error' : 'success'}
              sx={{ fontWeight: 600 }}
            />
          ) : (
            <Chip
              label={t(`business.inventory.status.${stockStatus.label}`)}
              size="small"
              color={stockStatus.color}
              sx={{ fontWeight: 600 }}
            />
          )}
        </Box>

        {!isFood ? (
          <>
            <Box sx={{ mb: 2 }}>
              <Box
                sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}
              >
                <Typography variant="caption" color="text.secondary">
                  {t('business.inventory.stockLevel', 'Stock Level')}
                </Typography>
                <Typography variant="caption" fontWeight="medium">
                  {Math.round(stockStatus.percentage)}%
                </Typography>
              </Box>
              <LinearProgress
                variant="determinate"
                value={stockStatus.percentage}
                color={stockStatus.color}
                sx={{ height: 8, borderRadius: 1 }}
              />
            </Box>

            <Grid container spacing={2} sx={{ mb: 2 }}>
              <Grid size={4}>
                <Typography variant="caption" color="text.secondary">
                  {t('business.inventory.available', 'Available')}
                </Typography>
                <Typography variant="h5" fontWeight="bold" color="success.main">
                  {inventory.computed_available_quantity}
                </Typography>
              </Grid>
              <Grid size={4}>
                <Typography variant="caption" color="text.secondary">
                  {t('business.inventory.reserved', 'Reserved')}
                </Typography>
                <Typography variant="h5" fontWeight="bold" color="warning.main">
                  {inventory.reserved_quantity}
                </Typography>
              </Grid>
              <Grid size={4}>
                <Typography variant="caption" color="text.secondary">
                  {t('business.inventory.total', 'Total')}
                </Typography>
                <Typography variant="h5" fontWeight="bold">
                  {inventory.quantity}
                </Typography>
              </Grid>
            </Grid>
          </>
        ) : (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t(
              'business.food.stockNotTracked',
              'Stock is not tracked for cooked food. Turn the dish off at this location when it is no longer available.'
            )}
          </Typography>
        )}

        <Divider sx={{ my: 2 }} />

        <Stack spacing={1} sx={{ mb: 2 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
            <Typography variant="body2" color="text.secondary">
              {t('business.inventory.sellingPrice', 'Selling Price')}:
            </Typography>
            <Typography variant="body2" fontWeight="600" color="primary">
              {formatItemCurrency(inventory.selling_price, currency)}
            </Typography>
          </Box>
          {!isFood ? (
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography variant="body2" color="text.secondary">
                {t('business.inventory.reorderPoint', 'Reorder Point')}:
              </Typography>
              <Typography variant="body2" fontWeight="600">
                {inventory.reorder_point}
              </Typography>
            </Box>
          ) : null}
        </Stack>

        {showFoodHours && inventory.business_location_id ? (
          <Box sx={{ mb: 2 }}>
            <FoodAvailabilitySection
              itemId={itemId}
              businessLocationId={inventory.business_location_id}
            />
          </Box>
        ) : null}

        <Stack spacing={1} sx={{ mt: 1 }}>
          <Stack direction="row" spacing={1}>
            <Button
              variant="contained"
              size="small"
              onClick={() => onUpdateInventory(inventory)}
              startIcon={<InventoryIcon />}
              sx={{ flex: 1 }}
            >
              {isFood
                ? t('business.food.updateLocation', 'Update location')
                : t('business.inventory.updateStock', 'Update Stock')}
            </Button>
            {canSuperUserActions && (
              <Button
                variant="outlined"
                size="small"
                onClick={() => onManageDeals(inventory)}
              >
                {t('business.items.deals.manage', 'Manage deals')}
              </Button>
            )}
          </Stack>
          <Button
            variant="outlined"
            color="error"
            size="small"
            startIcon={<DeleteOutlineIcon />}
            onClick={() => onRemove(inventory)}
          >
            {t(
              'business.inventory.removeFromLocation',
              'Remove from location'
            )}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
};

const ItemInventoryTab: React.FC<ItemInventoryTabProps> = ({
  item,
  businessId,
  canSuperUserActions,
  onUpdateInventory,
  onAddLocation,
  onManageDeals,
  onInventoryChanged,
}) => {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const apiClient = useApiClient();
  const inventories = item.business_inventories ?? [];
  const isFood = isFoodCatalogItem(item);
  const foodHoursInventoryIds = useMemo(() => {
    const seen = new Set<string>();
    const ids = new Set<string>();
    for (const row of inventories) {
      const restaurant = row.business_location?.is_restaurant === true;
      if (!isFood && !restaurant) continue;
      const locationId = row.business_location_id ?? row.business_location?.id;
      if (!locationId || seen.has(locationId)) continue;
      seen.add(locationId);
      ids.add(row.id);
    }
    return ids;
  }, [inventories, isFood]);
  const [toRemove, setToRemove] = useState<ItemBusinessInventory | null>(null);
  const [removing, setRemoving] = useState(false);

  const removeErrorMessage = (error: any) =>
    error?.response?.data?.error ||
    error?.message ||
    t(
      'business.inventory.removeFromLocationFailed',
      'Failed to remove from location'
    );

  const handleConfirmRemove = async () => {
    if (!toRemove) return;
    setRemoving(true);
    try {
      await apiClient.delete(
        `/business-items/inventory/${toRemove.id}`,
        businessItemsApiParams(businessId)
      );
      enqueueSnackbar(
        t(
          'business.inventory.removeFromLocationSuccess',
          'Item removed from location'
        ),
        { variant: 'success' }
      );
      setToRemove(null);
      onInventoryChanged();
    } catch (error: any) {
      enqueueSnackbar(removeErrorMessage(error), { variant: 'error' });
    } finally {
      setRemoving(false);
    }
  };

  return (
    <Card>
      <Box
        sx={{
          p: 2,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Typography variant="h6" fontWeight="bold">
          {t('business.inventory.locationInventory', 'Location Inventory')}
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={onAddLocation}
          size="small"
        >
          {t('business.inventory.addLocation', 'Add Location')}
        </Button>
      </Box>

      <Box sx={{ p: 3 }}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          {isFood
            ? t(
                'business.food.locationDescription',
                'Manage where this dish is served. Stock is not tracked — turn a location off when the dish is unavailable.'
              )
            : t(
                'business.inventory.locationDescription',
                'Manage inventory levels for each business location. Customers can only order from locations with available stock.'
              )}
        </Typography>

        {inventories.length > 0 ? (
          <Grid container spacing={2}>
            {inventories.map((inventory) => (
              <Grid
                size={{ xs: 12, sm: isFood ? 12 : 6, lg: isFood ? 6 : 4 }}
                key={inventory.id}
              >
                <LocationCard
                  inventory={inventory}
                  itemId={item.id}
                  currency={item.currency}
                  canSuperUserActions={canSuperUserActions}
                  showFoodHours={foodHoursInventoryIds.has(inventory.id)}
                  isFood={isFood}
                  onUpdateInventory={onUpdateInventory}
                  onManageDeals={onManageDeals}
                  onRemove={setToRemove}
                />
              </Grid>
            ))}
          </Grid>
        ) : (
          <Box
            sx={{
              textAlign: 'center',
              py: 6,
              bgcolor: 'grey.50',
              borderRadius: 2,
              border: '2px dashed',
              borderColor: 'grey.300',
            }}
          >
            <InventoryIcon sx={{ fontSize: 60, color: 'grey.400', mb: 2 }} />
            <Typography variant="h6" gutterBottom>
              {t('business.inventory.noInventoryFound', 'No Inventory Yet')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              {t(
                'business.inventory.addFirstLocation',
                'Add this item to your first location to start selling'
              )}
            </Typography>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={onAddLocation}
            >
              {t('business.inventory.addToLocation', 'Add to Location')}
            </Button>
          </Box>
        )}
      </Box>

      <ConfirmationModal
        open={Boolean(toRemove)}
        title={t(
          'business.inventory.removeFromLocationTitle',
          'Remove from location?'
        )}
        message={t(
          'business.inventory.removeFromLocationConfirm',
          'This product will no longer be stocked at {{location}}. You can add it again later.',
          {
            location:
              toRemove?.business_location?.name ||
              t('business.inventory.location', 'Location'),
          }
        )}
        confirmText={t(
          'business.inventory.removeFromLocation',
          'Remove from location'
        )}
        confirmColor="error"
        loading={removing}
        onConfirm={() => void handleConfirmRemove()}
        onCancel={() => {
          if (!removing) setToRemove(null);
        }}
      />
    </Card>
  );
};

export default ItemInventoryTab;
