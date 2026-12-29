import {
  Button,
  Collapse,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import {
  useBusinessAvailability,
  type PauseDuration,
} from '../../../hooks/useBusinessAvailability';
import BusinessOrderTimingCard from '../BusinessOrderTimingCard';
import SettingToggleRow from './SettingToggleRow';

const PAUSES: PauseDuration[] = ['15m', '1h', 'until_tomorrow', 'indefinite'];

/** Business-wide timing and pause, labelled as applying to every location. */
const ForAllLocationsPanel: React.FC<{ withPause?: boolean }> = ({ withPause = true }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Stack spacing={1.5}>
      <Button variant="text" onClick={() => setOpen((value) => !value)} sx={{ alignSelf: 'flex-start' }}>
        {t('business.locations.allLocations.link', 'For all your locations')}
      </Button>
      <Collapse in={open} unmountOnExit>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            {t(
              'business.locations.allLocations.banner',
              'These settings apply to all your locations.'
            )}
          </Typography>
          <Button
            component={RouterLink}
            to="/profile?editWebsite=1"
            variant="outlined"
            size="small"
            sx={{ alignSelf: 'flex-start', textTransform: 'none' }}
            data-testid="all-locations-website"
          >
            {t('business.locations.website.link', 'Business website (optional)')}
          </Button>
          <BusinessOrderTimingCard />
          {withPause ? <PauseOrders /> : null}
        </Stack>
      </Collapse>
    </Stack>
  );
};

function PauseOrders() {
  const { t } = useTranslation();
  const availability = useBusinessAvailability(true);
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const [savingPresence, setSavingPresence] = useState(false);
  const [presenceFailed, setPresenceFailed] = useState(false);
  const savePresence = async (next: boolean) => {
    setSavingPresence(true);
    setPresenceFailed(!(await availability.savePresenceVisible(next)));
    setSavingPresence(false);
  };
  return (
    <Paper variant="outlined" sx={{ p: 2.5 }}>
      <Stack spacing={1}>
        <Typography variant="h6">
          {t('business.locations.allLocations.pauseTitle', 'Pause orders')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t(
            'business.locations.allLocations.pauseHelp',
            "Customers can't place new orders while paused."
          )}
        </Typography>
        {availability.accepting ? (
          <Button variant="outlined" onClick={(event) => setAnchor(event.currentTarget)}>
            {t('business.insights.summary.pauseCta', 'Pause orders')}
          </Button>
        ) : (
          <Button variant="contained" onClick={() => void availability.resume()}>
            {t('businessAvailability.resume', 'Resume orders')}
          </Button>
        )}
        <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
          {PAUSES.map((duration) => (
            <MenuItem
              key={duration}
              onClick={() => {
                setAnchor(null);
                void availability.pause(duration);
              }}
            >
              {pauseLabel(duration, t)}
            </MenuItem>
          ))}
        </Menu>
        {typeof availability.presenceVisible === 'boolean' ? (
          <Stack spacing={0.5} sx={{ pt: 1.5, borderTop: 1, borderColor: 'divider' }}>
            <SettingToggleRow
              label={t('merchantPresence.settingTitle', 'Show my activity to customers')}
              consequence={t(
                'merchantPresence.settingHelp',
                'Customers may see roughly when you were last active. This doesn’t change whether you accept orders.'
              )}
              checked={availability.presenceVisible}
              disabled={savingPresence}
              onCommit={(next) => void savePresence(next)}
            />
            {presenceFailed ? (
              <Typography variant="body2" color="error" role="alert">
                {t('merchantPresence.settingError', 'Couldn’t save this setting. Please try again.')}
              </Typography>
            ) : null}
          </Stack>
        ) : null}
      </Stack>
    </Paper>
  );
}

function pauseLabel(
  duration: PauseDuration,
  t: (key: string, fallback: string) => string
): string {
  if (duration === '15m') return t('businessAvailability.pause.15m', '15 minutes');
  if (duration === '1h') return t('businessAvailability.pause.1h', '1 hour');
  if (duration === 'until_tomorrow') {
    return t('businessAvailability.pause.until_tomorrow', 'Until tomorrow');
  }
  return t('businessAvailability.pause.indefinite', 'Until I resume');
}

export default ForAllLocationsPanel;
