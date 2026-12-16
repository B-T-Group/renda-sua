import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CUISINE_LABEL_MAX_LENGTH,
  useLocationRestaurantSettings,
} from '../../../hooks/useLocationRestaurantSettings';
import { isOwnerForbidden, LocationSectionActions } from './sectionTypes';

/**
 * "This location is a restaurant": owner-only. Restaurants are listed in the client
 * Food section and get a menu-style page. Nothing changes until the owner saves.
 */
const RestaurantSection: React.FC<LocationSectionActions> = ({
  location,
  isOwnBusiness,
  updateLocation,
}) => {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const { settings, setSettings, loading, failed, reload } = useLocationRestaurantSettings(location.id);
  const [checked, setChecked] = useState(false);
  const [cuisine, setCuisine] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setChecked(settings.is_restaurant);
    setCuisine(settings.cuisine_label ?? '');
  }, [settings]);

  const trimmed = cuisine.trim();
  const dirty =
    !!settings &&
    (checked !== settings.is_restaurant ||
      (checked && trimmed !== (settings.cuisine_label ?? '')));
  const tooLong = trimmed.length > CUISINE_LABEL_MAX_LENGTH;

  const save = async () => {
    if (!isOwnBusiness || !settings || tooLong) return;
    setSaving(true);
    setError(null);
    try {
      const payload: { is_restaurant?: boolean; cuisine_label?: string | null } = {};
      if (checked !== settings.is_restaurant) payload.is_restaurant = checked;
      if (checked && trimmed !== (settings.cuisine_label ?? '')) {
        payload.cuisine_label = trimmed || null;
      }
      await updateLocation(location.id, payload);
      setSettings({
        is_restaurant: checked,
        cuisine_label: checked ? trimmed || null : settings.cuisine_label,
      });
      enqueueSnackbar(t('business.locations.restaurant.saved', 'Restaurant setting saved'), {
        variant: 'success',
      });
    } catch (err: unknown) {
      setError(
        isOwnerForbidden(err)
          ? t('business.locations.payAfter.ownerOnly', 'Only the business owner can change this.')
          : t('business.locations.restaurant.saveFailed', 'Couldn’t save the restaurant setting. Please try again.')
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }} component="section" aria-label={t('business.locations.restaurant.section', 'Restaurant')}>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
        {t('business.locations.restaurant.section', 'Restaurant')}
      </Typography>
      {loading ? (
        <Skeleton variant="rounded" height={96} />
      ) : failed || !settings ? (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={() => void reload()}>
              {t('common.retry', 'Retry')}
            </Button>
          }
        >
          {t('business.locations.restaurant.loadFailed', 'Couldn’t load the restaurant setting.')}
        </Alert>
      ) : (
        <Stack
          spacing={1.5}
          sx={{
            p: 2,
            borderRadius: 2,
            border: 2,
            borderColor: checked ? 'primary.main' : 'divider',
          }}
        >
          <FormControlLabel
            sx={{ alignItems: 'flex-start', m: 0 }}
            control={
              <Checkbox
                checked={checked}
                disabled={!isOwnBusiness || saving}
                onChange={(e) => setChecked(e.target.checked)}
                sx={{ pt: 0 }}
              />
            }
            label={
              <Box>
                <Typography fontWeight={800}>
                  {t('business.locations.restaurant.label', 'This location is a restaurant')}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {checked
                    ? t(
                        'business.locations.restaurant.helpOn',
                        'Turn this on if you serve cooked meals. Your menu appears in Food, grouped under your restaurant, and customers see a menu-style page.'
                      )
                    : t(
                        'business.locations.restaurant.helpOff',
                        'Leave this off for a shop. Your items stay in Shop.'
                      )}
                </Typography>
              </Box>
            }
          />
          {settings.is_restaurant ? (
            <Chip
              size="small"
              label={'✓ ' + t('business.locations.restaurant.shownInFood', 'Shown in Food as a restaurant')}
              sx={{ alignSelf: 'flex-start', maxWidth: '100%', height: 'auto', bgcolor: '#FFF4D6', color: '#7A5200', fontWeight: 700, '& .MuiChip-label': { whiteSpace: 'normal', py: 0.25 } }}
            />
          ) : null}
          {checked ? (
            <TextField
              size="small"
              fullWidth
              label={t('business.locations.restaurant.cuisine', 'Cuisine or style (optional)')}
              placeholder={t('business.locations.restaurant.cuisinePlaceholder', 'Cameroonian · Grill')}
              value={cuisine}
              disabled={!isOwnBusiness || saving}
              onChange={(e) => setCuisine(e.target.value)}
              error={tooLong}
              helperText={
                tooLong
                  ? t('business.locations.restaurant.cuisineTooLong', 'Use {{max}} characters or fewer.', {
                      max: CUISINE_LABEL_MAX_LENGTH,
                    })
                  : t('business.locations.restaurant.cuisineHelp', 'Shown under your restaurant name.')
              }
              inputProps={{ maxLength: CUISINE_LABEL_MAX_LENGTH }}
            />
          ) : null}
          {!isOwnBusiness ? (
            <Typography variant="caption" color="text.secondary">
              {t('business.locations.payAfter.ownerOnly', 'Only the business owner can change this.')}
            </Typography>
          ) : null}
          {error ? <Alert severity="error">{error}</Alert> : null}
          {isOwnBusiness && dirty ? (
            <Box>
              <Button variant="contained" onClick={() => void save()} disabled={saving || tooLong}>
                {t('common.save', 'Save')}
              </Button>
            </Box>
          ) : null}
        </Stack>
      )}
    </Paper>
  );
};

export default RestaurantSection;
