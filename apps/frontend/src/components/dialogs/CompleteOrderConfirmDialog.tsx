import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';

type Props = {
  open: boolean;
  loading?: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

/**
 * Completing a pickup is final, so the client confirms once. The gold button is the
 * same "now" action as the Complete order button that opened this dialog.
 */
const CompleteOrderConfirmDialog: React.FC<Props> = ({
  open,
  loading = false,
  onClose,
  onConfirm,
}) => {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={loading ? undefined : onClose}
      fullWidth
      maxWidth="xs"
      aria-labelledby="complete-order-confirm-title"
    >
      <DialogTitle id="complete-order-confirm-title">
        {t('orders.completeOrder.confirmTitle', 'Complete this order?')}
      </DialogTitle>
      <DialogContent>
        <DialogContentText>
          {t(
            'orders.completeOrder.confirmBody',
            'Only complete it once you have your order in hand.'
          )}
        </DialogContentText>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1, flexWrap: 'wrap' }}>
        <Button onClick={onClose} disabled={loading} variant="outlined">
          {t('orders.completeOrder.confirmNo', 'Not yet')}
        </Button>
        <Button
          onClick={onConfirm}
          disabled={loading}
          variant="contained"
          color="accent"
          autoFocus
        >
          {t('orders.completeOrder.confirmYes', 'Yes, complete order')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default CompleteOrderConfirmDialog;
