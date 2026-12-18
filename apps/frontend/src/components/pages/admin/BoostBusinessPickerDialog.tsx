import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAdminBusinessOptions } from '../../../hooks/useAdminBusinessOptions';

/**
 * Superuser: pick the business to boost. Loads one page of GET /admin/businesses (50) when opened,
 * then one per debounced search. Picking a business opens its boosts.
 */
const BoostBusinessPickerDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const { options, loading, error } = useAdminBusinessOptions(open, search);

  const pick = (b: { id: string }) => {
    onClose();
    navigate('/business/boosts?businessId=' + encodeURIComponent(b.id));
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" data-testid="boost-business-picker">
      <DialogTitle>{t('admin.boostBusiness.dialogTitle', 'Boost a business')}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {t('admin.boostBusiness.pickerHint', 'Choose the business you want to boost.')}
        </Typography>
        <TextField
          autoFocus
          fullWidth
          size="small"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          label={t('admin.boostBusiness.searchPlaceholder', 'Search businesses by name')}
          inputProps={{ 'data-testid': 'boost-business-search' }}
        />
        <Box sx={{ mt: 1.5, minHeight: 160 }}>
          {loading ? (
            <Stack alignItems="center" sx={{ py: 4 }}>
              <CircularProgress size={28} />
            </Stack>
          ) : error ? (
            <Typography color="error" sx={{ py: 2 }}>
              {t('business.boosts.error', 'Something went wrong. Please try again.')}
            </Typography>
          ) : options.length === 0 ? (
            <Typography color="text.secondary" sx={{ py: 2 }}>
              {t('admin.boostBusiness.empty', 'No businesses found.')}
            </Typography>
          ) : (
            <List dense disablePadding data-testid="boost-business-list" sx={{ maxHeight: 360, overflowY: 'auto' }}>
              {options.map((b) => (
                <ListItemButton key={b.id} data-testid={'boost-business-' + b.id} onClick={() => pick(b)} sx={{ borderRadius: 1 }}>
                  <CampaignOutlinedIcon fontSize="small" sx={{ mr: 1.5, color: 'primary.main' }} />
                  <ListItemText primary={b.name} />
                  <ChevronRightIcon fontSize="small" color="action" />
                </ListItemButton>
              ))}
            </List>
          )}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel', 'Cancel')}</Button>
      </DialogActions>
    </Dialog>
  );
};

export default BoostBusinessPickerDialog;
