import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BusinessFocus } from '../../../utils/businessFocus';
import { BusinessFocusOptionList } from './BusinessFocusChoice';

interface Props {
  open: boolean;
  current: BusinessFocus;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (focus: BusinessFocus) => void;
}

/** "Change what my business does" from Home. Nothing in the catalog changes. */
export const BusinessFocusSwitchDialog: React.FC<Props> = ({ open, current, saving, error, onClose, onSave }) => {
  const { t } = useTranslation();
  const [value, setValue] = useState<BusinessFocus>(current);
  useEffect(() => {
    if (open) setValue(current);
  }, [open, current]);
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" data-testid="business-focus-switch-dialog">
      <DialogTitle sx={{ fontWeight: 700 }}>{t('business.focus.switchSheet.title')}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t('business.focus.switchSheet.subtitle')}
        </Typography>
        <BusinessFocusOptionList
          value={value}
          onChange={setValue}
          disabled={saving}
          testIdPrefix="business-focus-switch"
        />
        {error ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button
          fullWidth
          variant="contained"
          data-testid="business-focus-switch-save"
          disabled={saving || value === current}
          onClick={() => onSave(value)}
          sx={{ py: 1.2, fontWeight: 700 }}
        >
          {t('business.focus.switchSheet.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default BusinessFocusSwitchDialog;
