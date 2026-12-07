import {
  Alert,
  Box,
  Button,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  fetchFailedDeliveryReturn,
  setFailedDeliveryReturn,
} from '../../../hooks/useFailedDeliveryReturn';
import { useApiClient } from '../../../hooks/useApiClient';
import {
  afterHandover,
  agentReturnKind,
  canSendHandover,
  returnStoreAddress,
  returnStoreName,
  type FailedDeliveryHandoverBody,
  type FailedDeliveryHandoverResponse,
  type FailedDeliveryReturn,
} from '../../../utils/failedDeliveryReturn';

interface AgentReturnCardProps {
  order: Parameters<typeof returnStoreName>[0] &
    Parameters<typeof returnStoreAddress>[0] & { id: string };
  ret: FailedDeliveryReturn;
}

/**
 * The agent's "I brought it back" card on a failed order. One main button: the store is the
 * default; a hub is a quiet second choice that asks for the hub's name.
 */
const AgentReturnCard: React.FC<AgentReturnCardProps> = ({ order, ret }) => {
  const { t } = useTranslation();
  const api = useApiClient();
  const kind = agentReturnKind(ret);
  const [destination, setDestination] = useState<'store' | 'hub'>('store');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const store = returnStoreName(order);
  const address = returnStoreAddress(order);
  const hub = ret.handover_reference?.trim() || '';

  if (kind === 'none') return null;
  if (kind === 'waiting_store') {
    return (
      <Alert severity="info" sx={{ mb: 2 }}>
        {store
          ? t('failedReturn.agent.waiting', { store })
          : t('failedReturn.agent.waitingNoStore')}
      </Alert>
    );
  }
  if (kind === 'at_hub') {
    return (
      <Alert severity="info" sx={{ mb: 2 }}>
        {store
          ? t('failedReturn.agent.atHub', { hub, store })
          : t('failedReturn.agent.atHubNoStore', { hub })}
      </Alert>
    );
  }
  if (kind === 'checking') {
    return (
      <Alert severity="info" sx={{ mb: 2 }}>
        {t('failedReturn.agent.checking')}
      </Alert>
    );
  }

  const toHub = destination === 'hub';

  const submit = async () => {
    if (saving || !canSendHandover(destination, reference)) return;
    setSaving(true);
    setFailed(false);
    try {
      const body: FailedDeliveryHandoverBody = {
        destination,
        ...(toHub ? { reference: reference.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      };
      const res = await api.post<FailedDeliveryHandoverResponse>(
        `/failed-delivery-returns/order/${order.id}/handover`,
        body
      );
      setFailedDeliveryReturn(
        order.id,
        afterHandover(ret, destination, reference, res.data.state)
      );
    } catch {
      setFailed(true);
      // If the state moved on meanwhile (store or ops already answered), the card follows it.
      void fetchFailedDeliveryReturn(api, order.id, { force: true }).catch(
        () => undefined
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper
      variant="outlined"
      sx={{
        mb: 2,
        p: 2,
        borderLeft: 4,
        borderLeftColor: 'primary.main',
      }}
    >
      <Stack spacing={1.5}>
        <Typography variant="h6" component="h2">
          {store
            ? t('failedReturn.agent.title', { store })
            : t('failedReturn.agent.titleNoStore')}
        </Typography>
        {toHub ? (
          <TextField
            autoFocus
            size="small"
            fullWidth
            label={t('failedReturn.agent.hubLabel')}
            placeholder={t('failedReturn.agent.hubPlaceholder')}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            disabled={saving}
            inputProps={{ maxLength: 120 }}
          />
        ) : (
          <Typography variant="body2" color="text.secondary">
            {address
              ? t('failedReturn.agent.lead', { address })
              : t('failedReturn.agent.leadNoAddress')}
          </Typography>
        )}
        {noteOpen ? (
          <TextField
            size="small"
            fullWidth
            label={t('failedReturn.agent.notePlaceholder')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={saving}
            inputProps={{ maxLength: 300 }}
          />
        ) : (
          <Box>
            <Button
              size="small"
              onClick={() => setNoteOpen(true)}
              disabled={saving}
            >
              {t('failedReturn.agent.addNote')}
            </Button>
          </Box>
        )}
        {failed ? (
          <Typography variant="body2" color="error" role="alert">
            {t('failedReturn.agent.error')}
          </Typography>
        ) : null}
        <Button
          variant="contained"
          onClick={() => void submit()}
          disabled={saving || !canSendHandover(destination, reference)}
        >
          {toHub
            ? t('failedReturn.agent.hubConfirm')
            : t('failedReturn.agent.confirm')}
        </Button>
        <Box>
          <Button
            size="small"
            onClick={() => setDestination(toHub ? 'store' : 'hub')}
            disabled={saving}
          >
            {toHub
              ? t('failedReturn.agent.storeInstead')
              : t('failedReturn.agent.hubInstead')}
          </Button>
        </Box>
      </Stack>
    </Paper>
  );
};

export default AgentReturnCard;
