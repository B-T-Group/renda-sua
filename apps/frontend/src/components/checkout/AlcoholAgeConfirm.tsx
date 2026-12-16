import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import React from 'react';
import { useTranslation } from 'react-i18next';

export interface AlcoholAgeConfirmProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

/**
 * Shown at checkout only when the cart has alcohol. The order can't be placed until it is
 * ticked; the server checks it again.
 */
export const AlcoholAgeConfirm: React.FC<AlcoholAgeConfirmProps> = ({
  checked,
  onChange,
  disabled,
}) => {
  const { t } = useTranslation();
  return (
    <Paper
      variant="outlined"
      data-testid="checkout-alcohol-age-confirm"
      sx={{ p: 1.5, mt: 2, borderColor: checked ? 'primary.main' : 'divider' }}
    >
      <FormControlLabel
        control={
          <Checkbox
            checked={checked}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked)}
            inputProps={{ 'aria-describedby': 'alcohol-age-help' }}
          />
        }
        label={t('checkout.alcoholAge.confirm', 'I confirm I’m of legal drinking age')}
      />
      <Typography
        id="alcohol-age-help"
        variant="body2"
        color="text.secondary"
        sx={{ ml: 4 }}
      >
        {t('checkout.alcoholAge.help', 'Your order includes alcohol.')}
      </Typography>
    </Paper>
  );
};

export default AlcoholAgeConfirm;
