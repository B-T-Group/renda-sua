import { Chip, type ChipProps } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  exportOrderStatusColor,
  exportOrderStatusLabel,
} from '../../utils/exportOrders/exportOrderStatus';
import { exportOrderSellerStatus } from '../../utils/exportOrders/exportOrderManageStep';

interface ExportOrderStatusChipProps {
  status: string;
  size?: ChipProps['size'];
  sx?: ChipProps['sx'];
  /** Seller/admin wording and highlight instead of the buyer's. */
  sellerView?: boolean;
}

export const ExportOrderStatusChip: React.FC<ExportOrderStatusChipProps> = ({
  status,
  size,
  sx,
  sellerView,
}) => {
  const { t } = useTranslation();
  const buyerLabel = exportOrderStatusLabel(t, status);
  const buyerColor = exportOrderStatusColor(status);
  const { label, color } = sellerView
    ? exportOrderSellerStatus(t, status, buyerLabel, buyerColor)
    : { label: buyerLabel, color: buyerColor };
  return <Chip size={size} sx={sx} color={color} label={label} />;
};
