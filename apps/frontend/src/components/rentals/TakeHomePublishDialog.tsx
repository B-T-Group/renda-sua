import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function TakeHomePublishDialog({ open, onClose, onConfirm }: Props) {
  const { t } = useTranslation();
  const [ack, setAck] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        {t('business.rentals.takeHomePublishTitle', 'Publish this take-home listing?')}
      </DialogTitle>
      <DialogContent>
        <Alert severity="warning" sx={{ mb: 2 }}>
          <Typography variant="body2">
            {t(
              'business.rentals.takeHomeDisclaimer',
              'Only list items you’re comfortable letting someone take away and use without you. Choose safe, working items that are easy to replace. If the item needs a trained operator, choose “With an operator.” Payment does not guarantee compensation for loss or damage.'
            )}
          </Typography>
        </Alert>
        <FormControlLabel
          control={<Checkbox checked={ack} onChange={(_, checked) => setAck(checked)} />}
          label={t(
            'business.rentals.takeHomeConfirm',
            'I understand and want to list this item as take-home.'
          )}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel', 'Cancel')}</Button>
        <Button variant="contained" disabled={!ack} onClick={onConfirm}>
          {t('business.rentals.publishListing', 'Publish listing')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
