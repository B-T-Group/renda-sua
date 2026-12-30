import {
  Add,
  Delete,
  Edit,
  FilterList,
  MapOutlined,
  Person,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Select,
  Stack,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useRecipients,
  useCreateRecipient,
  useUpdateRecipient,
  useDeleteRecipient,
  type SavedRecipient,
  type CreateRecipientDto,
  type UpdateRecipientDto,
} from '../../hooks/useRecipients';
import RecipientFormDialog, {
  recipientCountryOptions,
} from '../dialogs/RecipientFormDialog';
import { useSupportedCountries } from '../../hooks/useSupportedCountries';


const SavedRecipientsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [countryFilter, setCountryFilter] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const { countries } = useSupportedCountries();
  const countryOptions = recipientCountryOptions(countries);
  const countryLabel = (code: string, name: string) => {
    try {
      return (
        new Intl.DisplayNames([i18n.language], { type: 'region' }).of(code) ?? name
      );
    } catch {
      return name;
    }
  };
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedRecipient, setSelectedRecipient] = useState<SavedRecipient | null>(null);

  const { data: recipients, isLoading, error } = useRecipients(countryFilter || undefined);
  const createMutation = useCreateRecipient();
  const updateMutation = useUpdateRecipient();
  const deleteMutation = useDeleteRecipient();

  const handleAdd = () => {
    setSaveError(null);
    setSelectedRecipient(null);
    setFormDialogOpen(true);
  };

  const handleEdit = (recipient: SavedRecipient) => {
    setSaveError(null);
    setSelectedRecipient(recipient);
    setFormDialogOpen(true);
  };

  const handleDelete = (recipient: SavedRecipient) => {
    setSelectedRecipient(recipient);
    setDeleteDialogOpen(true);
  };

  const handleSave = async (data: CreateRecipientDto | UpdateRecipientDto) => {
    setSaveError(null);
    try {
      if (selectedRecipient) {
        await updateMutation.mutateAsync({
          id: selectedRecipient.id,
          data: data as UpdateRecipientDto,
        });
      } else {
        await createMutation.mutateAsync(data as CreateRecipientDto);
      }
      setFormDialogOpen(false);
    } catch (error) {
      console.error('Failed to save recipient:', error);
      setSaveError(
        t(
          'recipients.saveError',
          'We could not save this recipient. Check the details and try again.'
        )
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!selectedRecipient) return;
    try {
      await deleteMutation.mutateAsync(selectedRecipient.id);
      setDeleteDialogOpen(false);
    } catch (error) {
      console.error('Failed to delete recipient:', error);
    }
  };

  const handleClearAddress = async (recipient: SavedRecipient) => {
    try {
      await updateMutation.mutateAsync({
        id: recipient.id,
        data: { address_id: null },
      });
    } catch (error) {
      console.error('Failed to clear recipient address:', error);
    }
  };

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" mb={3}>
        <Box>
          <Typography variant="h4" fontWeight={600} gutterBottom>
            {t('recipients.title', 'Saved Recipients')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('recipients.subtitle', 'Manage the people who receive orders you send to them')}
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<Add />}
          onClick={handleAdd}
        >
          {t('recipients.addButton', 'Add Recipient')}
        </Button>
      </Stack>

      <Stack direction="row" alignItems="center" gap={2} mb={3}>
        <FilterList />
        <Select
          value={countryFilter}
          onChange={(e) => setCountryFilter(e.target.value)}
          size="small"
          sx={{ minWidth: 150 }}
        >
          <MenuItem value="">{t('recipients.allCountries', 'All countries')}</MenuItem>
          {countryOptions.map((c) => (
            <MenuItem key={c.code} value={c.code}>
              {countryLabel(c.code, c.name)}
            </MenuItem>
          ))}
        </Select>
      </Stack>

      {isLoading && (
        <Box display="flex" justifyContent="center" py={8}>
          <CircularProgress />
        </Box>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {t('recipients.loadError', 'Failed to load recipients')}
        </Alert>
      )}

      {!isLoading && !error && recipients && recipients.length === 0 && (
        <Card>
          <CardContent>
            <Box textAlign="center" py={4}>
              <Person sx={{ fontSize: 64, color: 'text.secondary', mb: 2 }} />
              <Typography variant="h6" gutterBottom>
                {t('recipients.empty', 'No saved recipients yet')}
              </Typography>
              <Typography variant="body2" color="text.secondary" mb={3}>
                {t('recipients.emptySubtitle', 'Add recipients to quickly fill checkout forms')}
              </Typography>
              <Button
                variant="contained"
                startIcon={<Add />}
                onClick={handleAdd}
              >
                {t('recipients.addFirst', 'Add Your First Recipient')}
              </Button>
            </Box>
          </CardContent>
        </Card>
      )}

      {!isLoading && !error && recipients && recipients.length > 0 && (
        <List>
          {recipients.map((recipient) => (
            <Card key={recipient.id} sx={{ mb: 2 }}>
              <ListItem
                secondaryAction={
                  <Stack direction="row" spacing={1}>
                    {recipient.address_id ? (
                      <IconButton
                        edge="end"
                        onClick={() => void handleClearAddress(recipient)}
                        aria-label={t(
                          'recipients.clearAddress',
                          'Clear linked address'
                        )}
                        disabled={updateMutation.isPending}
                      >
                        <MapOutlined />
                      </IconButton>
                    ) : null}
                    <IconButton
                      edge="end"
                      onClick={() => handleEdit(recipient)}
                      aria-label="edit"
                    >
                      <Edit />
                    </IconButton>
                    <IconButton
                      edge="end"
                      onClick={() => handleDelete(recipient)}
                      aria-label="delete"
                    >
                      <Delete />
                    </IconButton>
                  </Stack>
                }
              >
                <ListItemText
                  primary={
                    <Stack direction="row" alignItems="center" gap={1}>
                      <Typography variant="subtitle1" fontWeight={600}>
                        {recipient.name}
                      </Typography>
                      <Chip
                        label={recipient.country}
                        size="small"
                        variant="outlined"
                      />
                      {recipient.notify_whatsapp && (
                        <Chip
                          label={t('recipients.whatsappChip', 'WhatsApp')}
                          size="small"
                          color="primary"
                        />
                      )}
                      {recipient.address_id && (
                        <Chip
                          label={t('recipients.linkedAddressChip', 'Address linked')}
                          size="small"
                          color="success"
                          variant="outlined"
                        />
                      )}
                    </Stack>
                  }
                  secondary={recipient.phone}
                />
              </ListItem>
            </Card>
          ))}
        </List>
      )}

      <RecipientFormDialog
        open={formDialogOpen}
        onClose={() => {
          setFormDialogOpen(false);
          setSaveError(null);
        }}
        onSave={handleSave}
        recipient={selectedRecipient}
        loading={createMutation.isPending || updateMutation.isPending}
        errorMessage={saveError}
      />

      <Dialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
      >
        <DialogTitle>
          {t('recipients.deleteTitle', 'Delete Recipient?')}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t(
              'recipients.deleteConfirm',
              'Are you sure you want to delete {{name}}? This action cannot be undone.',
              { name: selectedRecipient?.name }
            )}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteDialogOpen(false)}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            onClick={handleConfirmDelete}
            color="error"
            disabled={deleteMutation.isPending}
          >
            {t('common.delete', 'Delete')}
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default SavedRecipientsPage;
