import {
  Box,
  Button,
  CircularProgress,
  Stack,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { useExportOrderManage } from '../../hooks/useExportOrderManage';
import { useExportOrders } from '../../hooks/useExportOrders';
import { ExportOrderStatusChip } from '../common/ExportOrderStatusChip';
import {
  ExportOrderManagePanel,
  ExportOrderManageSummary,
} from '../export-orders/ExportOrderManagePanel';
import { ExportOrderProgress } from '../export-orders/ExportOrderProgress';

export default function BusinessExportOrderDetailPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { getBusinessOne } = useExportOrders();
  const handlers = useExportOrderManage('business', id);
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const reload = useCallback(async () => {
    setOrder(await getBusinessOne(id));
  }, [getBusinessOne, id]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await reload();
      } catch {
        if (!cancelled) setLoadFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reload]);

  if (loadFailed) {
    return (
      <Box sx={{ p: 3 }}>
        <Typography color="error">
          {t('exportOrders.loadError', 'Could not load your export orders')}
        </Typography>
      </Box>
    );
  }
  if (loading || !order) {
    return (
      <Box sx={{ p: 3, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 800, mx: 'auto' }}>
      <Button
        component={RouterLink}
        to="/business/export-orders"
        startIcon={<ArrowBackIcon />}
        sx={{ mb: 1 }}
      >
        {t('exportOrders.manage.sellerTitle')}
      </Button>
      <Stack
        direction="row"
        spacing={1}
        alignItems="center"
        sx={{ mb: 2 }}
        flexWrap="wrap"
      >
        <Typography variant="h4" sx={{ fontFamily: 'Georgia, serif' }}>
          {order.bc_number}
        </Typography>
        <ExportOrderStatusChip status={order.status} sellerView />
      </Stack>
      <ExportOrderManagePanel
        key={order.status}
        order={order}
        handlers={handlers}
        onChanged={reload}
      />
      <ExportOrderManageSummary order={order} />
      <ExportOrderProgress status={order.status} />
    </Box>
  );
}
