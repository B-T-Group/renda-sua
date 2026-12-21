import {
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useBusinessLocations } from '../../hooks/useBusinessLocations';
import {
  useRentalApi,
  type BusinessRentalItemRow,
} from '../../hooks/useRentalApi';
import BusinessRentalsStudioShell from '../rentals/BusinessRentalsStudioShell';
import {
  createDefaultWeeklyAvailability,
  WEEKDAY_LABELS,
  type WeeklyAvailabilitySlot,
} from '../rentals/businessRentalsShared';
import RentalListingModerationStatusChip from '../rentals/RentalListingModerationStatusChip';
import LoadingPage from '../common/LoadingPage';
import { depositInputError, showsListingDeposit } from '../../utils/rentals/cardDeposit';
import { createListingPrices } from '../../utils/rentals/createListingPrices';
import { RentalModeSwitches, type RentalModes } from '../rentals/RentalModeSwitches';
import { TakeHomePublishDialog } from '../rentals/TakeHomePublishDialog';
import { useClientFlags } from '../../hooks/useClientFlags';
import { RentalBufferSettingsCard } from '../rentals/RentalBufferSettingsCard';

const BusinessRentalsCatalogPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const moderationFilter = searchParams.get('moderation');
  const { profile } = useUserProfileContext();
  const { flags } = useClientFlags();
  const pilotOn = flags.rentals_v1_pilot_enabled;
  const businessId = profile?.business?.id;
  const { locations } = useBusinessLocations(businessId);
  const {
    fetchBusinessRentalItems,
    fetchBusinessRentalItem,
    createBusinessRentalListing,
    publishBusinessRentalListing,
  } = useRentalApi();

  const [items, setItems] = useState<BusinessRentalItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingListing, setSavingListing] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [takeHomePublishOpen, setTakeHomePublishOpen] = useState(false);
  const [selItem, setSelItem] = useState('');
  const [selLoc, setSelLoc] = useState('');
  const [price, setPrice] = useState('');
  const [priceDay, setPriceDay] = useState('');
  const [deposit, setDeposit] = useState('');
  const [modes, setModes] = useState<RentalModes>({ offersDaily: true, offersHourly: true });
  const [minD, setMinD] = useState('1');
  const [maxD, setMaxD] = useState('');
  const [pickup, setPickup] = useState('');
  const [dropoff, setDropoff] = useState('');
  const [units, setUnits] = useState('1');
  const [weeklyAvailability, setWeeklyAvailability] = useState<WeeklyAvailabilitySlot[]>(() =>
    createDefaultWeeklyAvailability()
  );

  const loadItems = useCallback(async () => {
    const list = await fetchBusinessRentalItems();
    setItems(list);
  }, [fetchBusinessRentalItems]);

  useEffect(() => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    loadItems()
      .catch((error: unknown) => {
        console.error('Failed to load rental catalog', error);
      })
      .finally(() => setLoading(false));
  }, [businessId, loadItems]);

  const visibleItems = useMemo(() => {
    if (moderationFilter !== 'rejected') return items;
    return items.filter((it) =>
      (it.rental_location_listings ?? []).some(
        (l) => !l.deleted_at && l.moderation_status === 'rejected'
      )
    );
  }, [items, moderationFilter]);

  const prices = createListingPrices({
    hourlyRaw: price,
    dailyRaw: priceDay,
    modes,
  });

  const saveListing = async () => {
    if (!selItem || !selLoc) return;
    if (!prices.ok) return;
    const unitsNum = Number(units);
    if (!Number.isInteger(unitsNum) || unitsNum < 1) {
      console.error('units_available must be >= 1');
      return;
    }
    const listingCurrency = items.find((it) => it.id === selItem)?.currency;
    if (depositInputError(listingCurrency, deposit)) return;
    setSavingListing(true);
    try {
      let listingId: string | undefined;
      try {
        const created = await createBusinessRentalListing({
          rental_item_id: selItem,
          business_location_id: selLoc,
          pickup_instructions: pickup,
          dropoff_instructions: dropoff,
          base_price_per_hour: prices.base_price_per_hour,
          base_price_per_day: prices.base_price_per_day,
          offers_daily: prices.offers_daily,
          offers_hourly: prices.offers_hourly,
          ...(showsListingDeposit(listingCurrency) && deposit.trim() !== ''
            ? { security_deposit_amount: Number(deposit) }
            : {}),
          min_rental_hours: Number(minD) || 1,
          max_rental_hours: maxD ? Number(maxD) : null,
          units_available: pilotOn ? 1 : unitsNum,
          weekly_availability: weeklyAvailability,
        });
        listingId = created?.data?.id;
      } catch {
        const detail = await fetchBusinessRentalItem(selItem);
        listingId = detail?.rental_location_listings?.find(
          (l) => l.business_location_id === selLoc && !l.deleted_at
        )?.id;
      }
      if (!listingId) {
        throw new Error('Failed to create listing');
      }
      const selected = items.find((it) => it.id === selItem);
      const published = await publishBusinessRentalListing(
        listingId,
        selected?.operation_mode === 'take_home'
      );
      if (!published?.success) {
        throw new Error('Failed to publish listing');
      }
      setListOpen(false);
      await loadItems();
    } catch (error: unknown) {
      console.error('Failed to create and publish listing', error);
    } finally {
      setSavingListing(false);
    }
  };

  if (!businessId) {
    return (
      <Typography sx={{ p: 3 }}>
        {t('business.dashboard.noBusinessProfile')}
      </Typography>
    );
  }

  if (loading) {
    return <LoadingPage message={t('common.loading', 'Loading...')} showProgress />;
  }

  return (
    <>
      <BusinessRentalsStudioShell
        seoTitle={t('business.rentals.catalogPageTitle', 'Rental catalog')}
        pageTitle={t('business.rentals.catalogPageTitle', 'Rental catalog')}
        pageSubtitle={t(
          'business.rentals.catalogPageSubtitle',
          'Create rental items and publish listings at your locations.'
        )}
      >
        <RentalBufferSettingsCard />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 2 }}>
          <Button
            variant="contained"
            onClick={() => navigate('/business/onboarding/add-rental-item')}
          >
            {t('business.rentals.addItem', 'Add rental item')}
          </Button>
          <Button variant="outlined" onClick={() => setListOpen(true)}>
            {t('business.rentals.addListing', 'Add location listing')}
          </Button>
        </Stack>
        {visibleItems.length === 0 && (
          <Paper
            elevation={0}
            sx={{
              p: 3,
              borderRadius: 2,
              border: 1,
              borderColor: 'divider',
              textAlign: 'center',
              bgcolor: 'action.hover',
            }}
          >
            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
              {moderationFilter === 'rejected'
                ? t(
                    'business.rentals.emptyRejectedTitle',
                    'No rejected listings'
                  )
                : t('business.rentals.emptyCatalogTitle', 'No rental items yet')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
              {moderationFilter === 'rejected'
                ? t(
                    'business.rentals.emptyRejectedBody',
                    'None of your rental listings are currently rejected.'
                  )
                : t(
                    'business.rentals.emptyCatalogBody',
                    'Start by adding your first rental item, then create a listing for a location.'
                  )}
            </Typography>
          </Paper>
        )}
        {visibleItems.map((it) => {
          const thumb = it.rental_item_images?.[0]?.image_url;
          const draftCount =
            it.rental_location_listings?.filter(
              (l) => !l.deleted_at && l.moderation_status === 'draft'
            ).length ?? 0;
          const pendingModeration =
            it.rental_location_listings?.filter(
              (l) =>
                !l.deleted_at &&
                (l.moderation_status === 'pending' ||
                  l.moderation_status === 'ai_reviewing')
            ).length ?? 0;
          const proposalCount =
            it.rental_location_listings?.filter(
              (l) => !l.deleted_at && l.moderation_status === 'proposal_pending'
            ).length ?? 0;
          return (
            <Box
              key={it.id}
              sx={{
                border: 1,
                borderColor: 'divider',
                p: 2,
                mt: 2,
                borderRadius: 2,
                display: 'flex',
                gap: 2,
                alignItems: 'flex-start',
                bgcolor: 'background.paper',
                transition: 'box-shadow 0.2s',
                '&:hover': { boxShadow: 1 },
                opacity: it.deleted_at ? 0.75 : 1,
              }}
            >
              {thumb ? (
                <Box
                  component="img"
                  src={thumb}
                  alt=""
                  sx={{
                    width: 88,
                    height: 88,
                    objectFit: 'cover',
                    borderRadius: 1,
                    flexShrink: 0,
                    bgcolor: 'action.hover',
                  }}
                />
              ) : (
                <Box
                  sx={{
                    width: 88,
                    height: 88,
                    flexShrink: 0,
                    borderRadius: 1,
                    bgcolor: 'action.hover',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    px: 0.5,
                    textAlign: 'center',
                  }}
                >
                  <Typography variant="caption" color="text.secondary">
                    {t('rentals.noImage', 'No image')}
                  </Typography>
                </Box>
              )}
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="h6">{it.name}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {it.description}
                </Typography>
                <Stack direction="row" spacing={1} sx={{ mb: 1, mt: 0.5 }} flexWrap="wrap">
                  <Chip
                    size="small"
                    label={`${t('business.rentals.listingsCount', 'Listings')}: ${it.rental_location_listings?.length ?? 0}`}
                  />
                  {draftCount > 0 ? (
                    <Chip
                      size="small"
                      color="default"
                      variant="outlined"
                      label={t('business.rentals.moderation.draftListingsBadge', {
                        defaultValue: '{{count}} draft listing(s)',
                        count: draftCount,
                      })}
                    />
                  ) : null}
                  {pendingModeration > 0 ? (
                    <Chip
                      size="small"
                      color="warning"
                      variant="outlined"
                      label={t('business.rentals.moderation.pendingListingsBadge', {
                        defaultValue: '{{count}} listing(s) pending approval',
                        count: pendingModeration,
                      })}
                    />
                  ) : null}
                  {proposalCount > 0 ? (
                    <Chip
                      size="small"
                      color="info"
                      variant="outlined"
                      label={t(
                        'business.rentals.moderation.proposalListingsBadge',
                        {
                          defaultValue: '{{count}} AI proposal(s) ready',
                          count: proposalCount,
                        }
                      )}
                    />
                  ) : null}
                  {it.deleted_at ? (
                    <Chip
                      size="small"
                      color="default"
                      variant="outlined"
                      label={t(
                        'business.rentals.softDelete.catalogBadge',
                        'Removed from catalog'
                      )}
                    />
                  ) : null}
                </Stack>
                <Stack direction="row" spacing={1}>
                  <Button
                    size="small"
                    variant="text"
                    onClick={() => navigate(`/business/rentals/items/${it.id}`)}
                  >
                    {t('business.rentals.preview', 'Preview')}
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => navigate(`/business/rentals/items/${it.id}/edit`)}
                  >
                    {t('business.rentals.edit', 'Edit')}
                  </Button>
                </Stack>
              </Box>
            </Box>
          );
        })}
      </BusinessRentalsStudioShell>

      <Dialog open={listOpen} onClose={() => setListOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{t('business.rentals.addListing', 'Add location listing')}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
          <Autocomplete
            fullWidth
            sx={{ mt: 2 }}
            options={items}
            getOptionLabel={(option) => option.name}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            value={items.find((item) => item.id === selItem) ?? null}
            onChange={(_, option) => setSelItem(option?.id ?? '')}
            renderInput={(params) => (
              <TextField {...params} label={t('business.rentals.item', 'Rental item')} />
            )}
          />
          <FormControl fullWidth>
            <InputLabel>{t('common.locations', 'Location')}</InputLabel>
            <Select
              value={selLoc}
              label={t('common.locations', 'Location')}
              onChange={(e) => setSelLoc(e.target.value as string)}
            >
              {locations.map((loc) => (
                <MenuItem key={loc.id} value={loc.id}>
                  {loc.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <RentalModeSwitches value={modes} onChange={setModes} disabled={savingListing} />
          {modes.offersHourly ? (
            <TextField
              label={t('business.rentals.pricePerHour', 'Price per hour')}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              type="number"
              required
              inputProps={{ 'data-testid': 'add-listing-price-hour' }}
            />
          ) : null}
          {modes.offersDaily ? (
            <TextField
              label={
                t('business.rentals.rentBy.dayPrice', 'Price per day')
              }
              value={priceDay}
              onChange={(e) => setPriceDay(e.target.value)}
              type="number"
              required
              inputProps={{ 'data-testid': 'add-listing-price-day' }}
            />
          ) : null}
          {!pilotOn && showsListingDeposit(items.find((it) => it.id === selItem)?.currency) ? (
            <TextField
              label={t('business.rentals.securityDeposit', 'Security deposit')}
              value={deposit}
              onChange={(e) => setDeposit(e.target.value)}
              type="number"
              error={depositInputError(items.find((it) => it.id === selItem)?.currency, deposit)}
              helperText={
                depositInputError(items.find((it) => it.id === selItem)?.currency, deposit)
                  ? t('business.rentals.depositInvalid', 'Enter a valid security deposit.')
                  : !modes.offersHourly
                    ? t(
                        'business.rentals.securityDepositCreateHintDaily',
                        'Leave empty to use two-thirds of the day price. Held on card rentals to cover extra time.'
                      )
                    : t(
                        'business.rentals.securityDepositCreateHint',
                        'Leave empty to use 8 × hourly rate. Held on card rentals to cover extra hours.'
                      )
              }
            />
          ) : null}
          <TextField label={t('rentals.minHours', 'Min hours')} value={minD} onChange={(e) => setMinD(e.target.value)} />
          <TextField label={t('rentals.maxHours', 'Max hours')} value={maxD} onChange={(e) => setMaxD(e.target.value)} />
          <TextField
            label={t('business.rentals.units', 'Units available')}
            value={pilotOn ? '1' : units}
            disabled={pilotOn}
            onChange={(e) => setUnits(e.target.value)}
            type="number"
            inputProps={{ min: 1, step: 1 }}
            helperText={t(
              'business.rentals.unitsHelp',
              'How many identical units can be rented at once?'
            )}
            required
          />
          <Typography variant="subtitle2">
            {t('business.rentals.weeklyAvailability', 'Weekly availability')}
          </Typography>
          {weeklyAvailability.map((slot, index) => (
            <Box key={slot.weekday} sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 1 }}>
              <Typography variant="body2" sx={{ alignSelf: 'center' }}>
                {WEEKDAY_LABELS[slot.weekday]}
              </Typography>
              <TextField
                label={t('rentals.windowStart', 'Start')}
                type="time"
                value={(slot.start_time ?? '08:00:00').slice(0, 5)}
                disabled={!slot.is_available}
                onChange={(e) =>
                  setWeeklyAvailability((prev) =>
                    prev.map((s, i) => (i === index ? { ...s, start_time: `${e.target.value}:00` } : s))
                  )
                }
              />
              <TextField
                label={t('rentals.end', 'End')}
                type="time"
                value={(slot.end_time ?? '20:00:00').slice(0, 5)}
                disabled={!slot.is_available}
                onChange={(e) =>
                  setWeeklyAvailability((prev) =>
                    prev.map((s, i) => (i === index ? { ...s, end_time: `${e.target.value}:00` } : s))
                  )
                }
              />
              <Button
                size="small"
                onClick={() =>
                  setWeeklyAvailability((prev) =>
                    prev.map((s, i) =>
                      i === index
                        ? {
                            ...s,
                            is_available: !s.is_available,
                            start_time: !s.is_available ? '08:00:00' : null,
                            end_time: !s.is_available ? '20:00:00' : null,
                          }
                        : s
                    )
                  )
                }
              >
                {slot.is_available ? t('common.disable', 'Disable') : t('common.enable', 'Enable')}
              </Button>
            </Box>
          ))}
          <TextField
            label={t('rentals.pickupInstructions', 'Pickup instructions')}
            value={pickup}
            onChange={(e) => setPickup(e.target.value)}
            multiline
          />
          <TextField
            label={t('rentals.dropoffInstructions', 'Dropoff instructions')}
            value={dropoff}
            onChange={(e) => setDropoff(e.target.value)}
            multiline
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setListOpen(false)} disabled={savingListing}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="contained"
            disabled={savingListing || !selItem || !selLoc || !prices.ok}
            data-testid="add-listing-publish"
            onClick={() => {
              const selected = items.find((it) => it.id === selItem);
              if (selected?.operation_mode === 'take_home') {
                setTakeHomePublishOpen(true);
                return;
              }
              void saveListing();
            }}
          >
            {t('business.rentals.publishListing', 'Publish listing')}
          </Button>
        </DialogActions>
      </Dialog>
      <TakeHomePublishDialog
        open={takeHomePublishOpen}
        onClose={() => setTakeHomePublishOpen(false)}
        onConfirm={() => {
          setTakeHomePublishOpen(false);
          void saveListing();
        }}
      />
    </>
  );
};

export default BusinessRentalsCatalogPage;
