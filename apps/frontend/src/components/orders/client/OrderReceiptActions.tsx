import DownloadIcon from '@mui/icons-material/Download';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { Button, Link, Stack } from '@mui/material';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../../hooks/useApiClient';

type Props = {
  orderId: string;
  paymentSource?: string | null;
  stripeReceiptUrl?: string | null;
  onError?: (message: string) => void;
};

/**
 * Paid-order receipt actions: the itemized Rendasua PDF receipt and, for card
 * payments only, the receipt Stripe hosts. Mobile Money has no Stripe receipt.
 */
export const OrderReceiptActions: React.FC<Props> = ({
  orderId,
  paymentSource,
  stripeReceiptUrl,
  onError,
}) => {
  const { t } = useTranslation();
  const apiClient = useApiClient();
  const [loading, setLoading] = useState(false);
  const stripeUrl = paymentSource === 'credit_card' && stripeReceiptUrl ? stripeReceiptUrl : null;

  const openReceipt = useCallback(async () => {
    if (!apiClient) return;
    // Open the tab synchronously so pop-up blockers allow it, then point it at the PDF.
    const win = window.open('', '_blank');
    setLoading(true);
    try {
      const { data } = await apiClient.post<{ uploadRecord?: { id?: string } }>(
        `/pdf/receipts/${encodeURIComponent(orderId)}`
      );
      const uploadId = data.uploadRecord?.id;
      const view = uploadId
        ? await apiClient.get<{ presigned_url?: string }>(`/uploads/${uploadId}/view`)
        : null;
      const url = view?.data.presigned_url;
      if (!url) throw new Error('no receipt url');
      if (win) win.location.href = url;
      else window.open(url, '_blank');
    } catch {
      win?.close();
      onError?.(t('orders.receipt.error', 'Could not open the receipt. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, [apiClient, onError, orderId, t]);

  return (
    <Stack direction="row" spacing={2} alignItems="center" justifyContent="flex-end" flexWrap="wrap">
      {stripeUrl ? (
        <Link href={stripeUrl} target="_blank" rel="noopener noreferrer" underline="hover" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
          {t('orders.receipt.viewStripe', 'View Stripe receipt')}
          <OpenInNewIcon fontSize="inherit" />
        </Link>
      ) : null}
      <Button variant="outlined" startIcon={<DownloadIcon />} onClick={() => void openReceipt()} disabled={loading}>
        {t('orders.receipt.download', 'Download receipt')}
      </Button>
    </Stack>
  );
};

export default OrderReceiptActions;
