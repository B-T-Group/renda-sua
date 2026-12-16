import {
  Box,
  ButtonBase,
  Chip,
  CircularProgress,
  Stack,
  Typography,
} from '@mui/material';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useExportOrders } from '../../hooks/useExportOrders';
import { exportOrderManagerMustAct } from '../../utils/exportOrders/exportOrderManageStep';
import { ExportOrderStatusChip } from '../common/ExportOrderStatusChip';

function itemSummary(row: any): string {
  const lines = row.lines ?? [];
  if (!lines.length) return '';
  return `${lines[0].quantity} × ${lines[0].product_name}`;
}

export default function BusinessExportOrdersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { listBusiness } = useExportOrders();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await listBusiness(1, 50);
        if (!cancelled) setItems(data?.items ?? []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [listBusiness]);

  if (loading) {
    return (
      <Box sx={{ p: 3, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 900, mx: 'auto' }}>
      <Typography variant="h4" sx={{ mb: 0.5, fontFamily: 'Georgia, serif' }}>
        {t('exportOrders.manage.sellerTitle')}
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        {t('exportOrders.manage.sellerHint')}
      </Typography>
      <Stack spacing={1}>
        {items.map((row) => {
          const mustAct = exportOrderManagerMustAct(row.status);
          return (
            <ButtonBase
              key={row.id}
              data-testid={`business-export-row-${row.id}`}
              onClick={() => navigate(`/business/export-orders/${row.id}`)}
              sx={{
                p: 2,
                borderRadius: 2,
                border: '1px solid',
                borderColor: mustAct ? 'warning.main' : 'divider',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 2,
                textAlign: 'left',
                width: '100%',
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography fontWeight={600}>{row.bc_number}</Typography>
                <Typography variant="body2" color="text.secondary" noWrap>
                  {itemSummary(row)}
                  {row.country_code ? ` · ${row.country_code}` : ''}
                </Typography>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ mt: 0.75 }}
                  flexWrap="wrap"
                  useFlexGap
                >
                  <ExportOrderStatusChip
                    size="small"
                    status={row.status}
                    sellerView
                  />
                  {mustAct && (
                    <Chip
                      size="small"
                      color="warning"
                      label={t('exportOrders.manage.needsYou')}
                    />
                  )}
                </Stack>
              </Box>
              <ChevronRightIcon color="action" />
            </ButtonBase>
          );
        })}
        {items.length === 0 && (
          <Typography color="text.secondary">
            {t('exportOrders.empty', 'No export orders yet.')}
          </Typography>
        )}
      </Stack>
    </Box>
  );
}
