import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AgentFocus } from '../../../utils/agentFocus';
import { FocusOptionList } from './AgentEarnChoice';

interface Props {
  open: boolean;
  current: AgentFocus;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (focus: AgentFocus) => void;
}

export const AgentFocusSwitchDialog: React.FC<Props> = ({
  open,
  current,
  saving,
  error,
  onClose,
  onSave,
}) => {
  const { t } = useTranslation();
  const [value, setValue] = useState<AgentFocus>(current);
  useEffect(() => {
    if (open) setValue(current);
  }, [open, current]);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="xs"
      data-testid="focus-switch-dialog"
    >
      <DialogTitle sx={{ fontWeight: 700 }}>
        {t('agent.earnHome.switchSheet.title')}
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t('agent.earnHome.switchSheet.subtitle')}
        </Typography>
        <FocusOptionList value={value} onChange={setValue} disabled={saving} />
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
          disabled={saving || value === current}
          onClick={() => onSave(value)}
          sx={{ py: 1.2, fontWeight: 700 }}
        >
          {t('agent.earnHome.switchSheet.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default AgentFocusSwitchDialog;
