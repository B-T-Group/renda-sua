import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from "../../../hooks/useApiClient";
import {
  markRestaurantPromptSeen,
  subscribeRestaurantPrompt,
  type RestaurantPromptRequest,
} from '../../../utils/restaurantPrompt';

/** Mounted once in the app shell. Asks the owner; nothing is marked without their choice. */
const RestaurantPromptHost: React.FC = () => {
  const { t } = useTranslation();
  const api = useApiClient();
  const [queue, setQueue] = useState<RestaurantPromptRequest[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      subscribeRestaurantPrompt((request) =>
        setQueue((prev) =>
          prev.some((r) => r.locationId === request.locationId) ? prev : [...prev, request]
        )
      ),
    []
  );

  const current = queue[0];
  if (!current) return null;

  const close = () => {
    markRestaurantPromptSeen(current.locationId);
    setError(null);
    setQueue((prev) => prev.slice(1));
  };

  const mark = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.patch('/business-items/locations/' + encodeURIComponent(current.locationId), {
        is_restaurant: true,
      });
      close();
    } catch {
      setError(
        t(
          'business.locations.restaurant.promptFailed',
          'Couldn’t mark this location as a restaurant. You can do it later in Location settings.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={saving ? undefined : close} maxWidth="xs" fullWidth aria-labelledby="restaurant-prompt-title">
      <DialogTitle id="restaurant-prompt-title" sx={{ fontWeight: 800 }}>
        {t('business.locations.restaurant.promptTitle', 'Is this location a restaurant?')}
      </DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 1 }}>
          {current.locationName
            ? t(
                'business.locations.restaurant.promptBodyNamed',
                'You added a cooked dish to {{name}}. Mark it as a restaurant so customers find your menu in Food, grouped under your restaurant.',
                { name: current.locationName }
              )
            : t(
                'business.locations.restaurant.promptBody',
                'You added a cooked dish to this location. Mark it as a restaurant so customers find your menu in Food, grouped under your restaurant.'
              )}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t(
            'business.locations.restaurant.promptLater',
            'You can change this anytime in Location settings.'
          )}
        </Typography>
        {error ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={close} disabled={saving}>
          {t('business.locations.restaurant.promptNo', 'Not now')}
        </Button>
        <Button variant="contained" onClick={() => void mark()} disabled={saving}>
          {t('business.locations.restaurant.promptYes', 'Mark as restaurant')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default RestaurantPromptHost;
