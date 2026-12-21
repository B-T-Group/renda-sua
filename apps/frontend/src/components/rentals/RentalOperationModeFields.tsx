import {
  Alert,
  Checkbox,
  FormControl,
  FormControlLabel,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';

export type RentalOperationMode = 'business_operated' | 'take_home';

interface Props {
  mode: RentalOperationMode;
  acknowledged: boolean;
  disabled?: boolean;
  onModeChange: (mode: RentalOperationMode) => void;
  onAcknowledgedChange: (value: boolean) => void;
}

export function RentalOperationModeFields({
  mode,
  acknowledged,
  disabled,
  onModeChange,
  onAcknowledgedChange,
}: Props) {
  const { t } = useTranslation();
  return (
    <Stack spacing={1.5}>
      <FormControl disabled={disabled}>
        <FormLabel>{t('business.rentals.modes.label', 'How does this rental work?')}</FormLabel>
        <RadioGroup
          value={mode}
          onChange={(event) => onModeChange(event.target.value as RentalOperationMode)}
        >
          <FormControlLabel
            value="business_operated"
            control={<Radio />}
            label={t('business.rentals.modes.operatedTitle', 'With an operator')}
          />
          <FormControlLabel
            value="take_home"
            control={<Radio />}
            label={t('business.rentals.modes.takeHomeTitle', 'Take-home')}
          />
        </RadioGroup>
      </FormControl>
      {mode === 'take_home' ? (
        <>
          <Alert severity="warning">
            <Typography variant="body2">
              {t(
                'business.rentals.takeHomeDisclaimer',
                'Only list items you’re comfortable letting someone take away and use without you. Choose safe, working items that are easy to replace. If the item needs a trained operator, choose “With an operator.” Payment does not guarantee compensation for loss or damage.'
              )}
            </Typography>
          </Alert>
          <FormControlLabel
            control={
              <Checkbox
                checked={acknowledged}
                onChange={(_, checked) => onAcknowledgedChange(checked)}
                disabled={disabled}
              />
            }
            label={t(
              'business.rentals.takeHomeConfirm',
              'I understand and want to list this item as take-home.'
            )}
          />
        </>
      ) : null}
    </Stack>
  );
}
