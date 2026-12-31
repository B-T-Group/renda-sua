import { Key, Storefront, SwapHoriz } from '@mui/icons-material';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BusinessFocus } from '../../../utils/businessFocus';
import { BusinessChoiceCard } from './BusinessChoiceCard';

const OPTIONS: Array<{ value: BusinessFocus; icon: React.ReactNode; key: 'sell' | 'rent' | 'both' }> = [
  { value: 'sell_items', icon: <Storefront />, key: 'sell' },
  { value: 'rent_items', icon: <Key />, key: 'rent' },
  { value: 'both', icon: <SwapHoriz />, key: 'both' },
];

export interface BusinessFocusOptionListProps {
  value: BusinessFocus | null;
  onChange: (value: BusinessFocus) => void;
  disabled?: boolean;
  testIdPrefix?: string;
}

/** Sell / Rent / Both, shared by the choice screen and the switch dialog. */
export const BusinessFocusOptionList: React.FC<BusinessFocusOptionListProps> = ({
  value,
  onChange,
  disabled,
  testIdPrefix = 'business-focus-choice',
}) => {
  const { t } = useTranslation();
  return (
    <Stack spacing={1.5} role="radiogroup">
      {OPTIONS.map((opt) => {
        const selected = value === opt.value;
        return (
          <BusinessChoiceCard
            key={opt.value}
            testId={`${testIdPrefix}-${opt.value}`}
            icon={opt.icon}
            title={t(`business.focus.choice.${opt.key}Title`)}
            description={t(`business.focus.choice.${opt.key}Body`)}
            selected={selected}
            disabled={disabled}
            onClick={() => onChange(opt.value)}
          />
        );
      })}
    </Stack>
  );
};

interface Props {
  /** Pre-selected option (Both when the business already has items and rentals). */
  initial: BusinessFocus | null;
  saving: boolean;
  error: string | null;
  onContinue: (focus: BusinessFocus) => void;
}

/** One-time full-screen choice for businesses that never confirmed what they do. */
export const BusinessFocusChoice: React.FC<Props> = ({ initial, saving, error, onContinue }) => {
  const { t } = useTranslation();
  // Follows the pre-selection (it can change once the catalog counts load) until the user picks.
  const [touched, setTouched] = useState<BusinessFocus | null>(null);
  const value = touched ?? initial;
  return (
    <Box
      data-testid="business-focus-choice"
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: 1300,
        bgcolor: 'background.default',
        display: 'flex',
        flexDirection: 'column',
        pt: 'max(16px, env(safe-area-inset-top, 0px))',
      }}
    >
      <Box sx={{ flex: 1, overflow: 'auto', maxWidth: 520, width: '100%', mx: 'auto', px: 2, py: 3 }}>
        <Typography variant="h5" fontWeight={700}>
          {t('business.focus.choice.title')}
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          {t('business.focus.choice.subtitle')}
        </Typography>
        <BusinessFocusOptionList value={value} onChange={setTouched} disabled={saving} />
        {error ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        ) : null}
      </Box>
      <Box
        sx={{
          maxWidth: 520,
          width: '100%',
          mx: 'auto',
          px: 2,
          pt: 1,
          pb: 'max(16px, env(safe-area-inset-bottom, 0px))',
        }}
      >
        <Button
          fullWidth
          variant="contained"
          size="large"
          data-testid="business-focus-choice-continue"
          disabled={!value || saving}
          onClick={() => value && onContinue(value)}
          sx={{ py: 1.5, fontWeight: 700 }}
        >
          {t('business.focus.choice.continue')}
        </Button>
        <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ mt: 1.5, mb: 1 }}>
          {t('business.focus.choice.footer')}
        </Typography>
      </Box>
    </Box>
  );
};

export default BusinessFocusChoice;
