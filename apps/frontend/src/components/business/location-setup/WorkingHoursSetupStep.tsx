import AccessTimeOutlinedIcon from '@mui/icons-material/AccessTimeOutlined';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined';
import {
  Alert,
  Box,
  Divider,
  Paper,
  Radio,
  Stack,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  ServiceHoursEditor,
  type ServiceHoursValue,
} from '../../admin/ServiceHoursEditor';
import {
  formatOperatingHoursSummary,
  type OperatingHours,
} from '../../../utils/operatingHours';
import type { WorkingHoursChoice } from './locationSetupPresets';

export interface WorkingHoursSetupStepProps {
  choice: WorkingHoursChoice;
  onChoiceChange: (choice: WorkingHoursChoice) => void;
  customValue: ServiceHoursValue;
  onCustomChange: (value: ServiceHoursValue) => void;
  isRestaurant: boolean;
  primaryLocationName?: string | null;
  primaryConfirmedHours?: OperatingHours | null;
  error?: string | null;
  hideTitle?: boolean;
}

export const WorkingHoursSetupStep: React.FC<WorkingHoursSetupStepProps> = ({
  choice,
  onChoiceChange,
  customValue,
  onCustomChange,
  isRestaurant,
  primaryLocationName = null,
  primaryConfirmedHours = null,
  error = null,
  hideTitle = false,
}) => {
  const { t } = useTranslation();

  const hasPrimaryPrefill = Boolean(primaryConfirmedHours);
  const primarySummary = primaryConfirmedHours
    ? formatOperatingHoursSummary(primaryConfirmedHours, (key, fallback) =>
        t(key, fallback)
      )
    : '';

  const presets: Array<{
    key: 'mon_sat' | 'every_day' | 'custom';
    icon: React.ReactNode;
    title: string;
    subtitle: string;
  }> = [
    {
      key: 'mon_sat',
      icon: <CalendarMonthOutlinedIcon fontSize="small" />,
      title: t(
        'locationSetup.workingHours.presetMonSatTitle',
        'Mon–Sat · 8:00–19:00'
      ),
      subtitle: t(
        'locationSetup.workingHours.presetMonSatSubtitle',
        'Closed on Sunday'
      ),
    },
    {
      key: 'every_day',
      icon: <AccessTimeOutlinedIcon fontSize="small" />,
      title: t(
        'locationSetup.workingHours.presetEveryDayTitle',
        'Every day · 9:00–21:00'
      ),
      subtitle: t(
        'locationSetup.workingHours.presetEveryDaySubtitle',
        'Open seven days a week'
      ),
    },
    {
      key: 'custom',
      icon: <TuneOutlinedIcon fontSize="small" />,
      title: t('locationSetup.workingHours.customTitle', 'Customize hours'),
      subtitle: t(
        'locationSetup.workingHours.customSubtitle',
        'Set hours for each day'
      ),
    },
  ];

  return (
    <Stack spacing={2} data-testid="working-hours-setup-step">
      {!hideTitle && (
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            {t(
              'locationSetup.workingHours.title',
              'What are your working hours?'
            )}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t(
              'locationSetup.workingHours.subtitle',
              'Let customers know when they can visit or order from you.'
            )}
          </Typography>
        </Box>
      )}

      {error ? <Alert severity="error">{error}</Alert> : null}

      {hasPrimaryPrefill ? (
        <Paper
          variant="outlined"
          data-testid="hours-prefill-banner"
          sx={{
            px: 1.5,
            py: 1,
            borderRadius: 1.5,
            bgcolor: 'rgba(25, 118, 210, 0.06)',
            borderColor: 'rgba(25, 118, 210, 0.25)',
          }}
        >
          <Stack direction="row" spacing={1} alignItems="flex-start">
            <ContentCopyOutlinedIcon
              fontSize="small"
              color="primary"
              sx={{ mt: 0.2, flexShrink: 0 }}
            />
            <Box>
              <Typography
                variant="body2"
                sx={{ fontWeight: 600, color: 'primary.dark' }}
              >
                {t(
                  'locationSetup.prefillBanner',
                  'Prefilled from your primary location — change if needed'
                )}
              </Typography>
              {primaryLocationName ? (
                <Typography variant="caption" color="text.secondary">
                  {primaryLocationName}
                </Typography>
              ) : null}
            </Box>
          </Stack>
        </Paper>
      ) : null}

      <Stack
        spacing={1.25}
        role="radiogroup"
        aria-label={t(
          'locationSetup.workingHours.title',
          'What are your working hours?'
        )}
      >
        {hasPrimaryPrefill ? (
          <>
            <Paper
              variant="outlined"
              data-testid="working-hours-option-same_as_primary"
              onClick={() => onChoiceChange('same_as_primary')}
              sx={{
                p: 1.75,
                borderRadius: 2,
                borderWidth: choice === 'same_as_primary' ? 2 : 1,
                borderColor:
                  choice === 'same_as_primary' ? 'primary.main' : 'divider',
                bgcolor:
                  choice === 'same_as_primary'
                    ? 'rgba(25, 118, 210, 0.04)'
                    : 'background.paper',
                cursor: 'pointer',
              }}
            >
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Box
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: 1.5,
                    bgcolor:
                      choice === 'same_as_primary'
                        ? 'primary.light'
                        : 'action.hover',
                    color:
                      choice === 'same_as_primary'
                        ? 'primary.contrastText'
                        : 'text.secondary',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <ContentCopyOutlinedIcon fontSize="small" />
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    {t(
                      'locationSetup.workingHours.sameAsPrimaryTitle',
                      'Same as primary location'
                    )}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {primarySummary}
                  </Typography>
                </Box>
                <Radio
                  checked={choice === 'same_as_primary'}
                  value="same_as_primary"
                  onChange={() => onChoiceChange('same_as_primary')}
                  inputProps={
                    {
                      'aria-label': t(
                        'locationSetup.workingHours.sameAsPrimaryTitle',
                        'Same as primary location'
                      ),
                      'data-testid': 'working-hours-radio-same_as_primary',
                    } as React.InputHTMLAttributes<HTMLInputElement>
                  }
                  sx={{ p: 0.5 }}
                />
              </Stack>
            </Paper>

            <Divider>
              <Typography variant="caption" color="text.secondary">
                {t(
                  'locationSetup.workingHours.orChooseDifferent',
                  'or choose different hours'
                )}
              </Typography>
            </Divider>
          </>
        ) : null}

        {presets.map((preset) => {
          const selected = choice === preset.key;
          return (
            <Paper
              key={preset.key}
              variant="outlined"
              data-testid={`working-hours-option-${preset.key}`}
              onClick={() => onChoiceChange(preset.key)}
              sx={{
                p: 1.75,
                borderRadius: 2,
                borderWidth: selected ? 2 : 1,
                borderColor: selected ? 'primary.main' : 'divider',
                bgcolor: selected
                  ? 'rgba(25, 118, 210, 0.04)'
                  : 'background.paper',
                cursor: 'pointer',
              }}
            >
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Box
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: 1.5,
                    bgcolor: selected ? 'primary.light' : 'action.hover',
                    color: selected ? 'primary.contrastText' : 'text.secondary',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {preset.icon}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    {preset.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {preset.subtitle}
                  </Typography>
                </Box>
                <Radio
                  checked={selected}
                  value={preset.key}
                  onChange={() => onChoiceChange(preset.key)}
                  inputProps={
                    {
                      'aria-label': preset.title,
                      'data-testid': `working-hours-radio-${preset.key}`,
                    } as React.InputHTMLAttributes<HTMLInputElement>
                  }
                  sx={{ p: 0.5 }}
                />
              </Stack>

              {preset.key === 'custom' && selected ? (
                <Box
                  sx={{ mt: 2, pt: 1.5, borderTop: 1, borderColor: 'divider' }}
                  onClick={(e) => e.stopPropagation()}
                  data-testid="working-hours-custom-editor"
                >
                  <ServiceHoursEditor
                    value={customValue}
                    onChange={onCustomChange}
                    embedded
                    offDayLabel={t('common.closed', 'Closed')}
                  />
                </Box>
              ) : null}
            </Paper>
          );
        })}
      </Stack>

      <Stack spacing={0.5}>
        <Stack direction="row" spacing={1} alignItems="center">
          <InfoOutlinedIcon
            fontSize="small"
            sx={{ color: 'text.secondary', flexShrink: 0 }}
          />
          <Typography variant="caption" color="text.secondary">
            {t(
              'locationSetup.workingHours.localTimeNote',
              'These are local times at your location.'
            )}
          </Typography>
        </Stack>
        {isRestaurant ? (
          <Typography
            variant="caption"
            color="text.secondary"
            data-testid="working-hours-restaurant-note"
            sx={{ pl: 3.5 }}
          >
            {t(
              'locationSetup.workingHours.restaurantConfirmNote',
              'Restaurants must confirm their hours before taking orders.'
            )}
          </Typography>
        ) : null}
      </Stack>
    </Stack>
  );
};

export default WorkingHoursSetupStep;
