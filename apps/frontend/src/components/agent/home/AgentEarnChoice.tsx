import {
  CheckCircle,
  LocalShipping,
  Storefront,
  SwapHoriz,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  Stack,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AgentFocus } from '../../../utils/agentFocus';
import { swiftRadius } from '../../../theme/themeUtils';

const OPTIONS: Array<{
  value: AgentFocus;
  icon: React.ReactNode;
  key: string;
}> = [
  { value: 'delivery', icon: <LocalShipping />, key: 'delivery' },
  { value: 'commercial', icon: <Storefront />, key: 'commercial' },
  { value: 'both', icon: <SwapHoriz />, key: 'both' },
];

export interface FocusOptionListProps {
  value: AgentFocus | null;
  onChange: (value: AgentFocus) => void;
  disabled?: boolean;
}

/** The three earn options, shared by the choice screen and the switch dialog. */
export const FocusOptionList: React.FC<FocusOptionListProps> = ({
  value,
  onChange,
  disabled,
}) => {
  const { t } = useTranslation();
  return (
    <Stack spacing={1.5} role="radiogroup">
      {OPTIONS.map((opt) => {
        const selected = value === opt.value;
        return (
          <Card
            key={opt.value}
            variant="outlined"
            data-testid={`earn-choice-${opt.value}`}
            sx={{
              borderWidth: 2,
              borderColor: selected ? 'primary.main' : 'divider',
              bgcolor: selected ? 'rgba(10,79,181,0.06)' : 'background.paper',
              borderRadius: swiftRadius.card,
            }}
          >
            <CardActionArea
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => onChange(opt.value)}
              sx={{ p: 2, display: 'flex', alignItems: 'flex-start', gap: 1.5 }}
            >
              <Box
                sx={{
                  width: 44,
                  height: 44,
                  borderRadius: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: 'rgba(10,79,181,0.1)',
                  color: 'primary.main',
                  flexShrink: 0,
                }}
              >
                {opt.icon}
              </Box>
              <Box sx={{ flex: 1 }}>
                <Typography variant="subtitle1" fontWeight={700}>
                  {t(`agent.earnHome.choice.${opt.key}Title`)}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {t(`agent.earnHome.choice.${opt.key}Body`)}
                </Typography>
              </Box>
              {selected ? <CheckCircle color="primary" /> : null}
            </CardActionArea>
          </Card>
        );
      })}
    </Stack>
  );
};

interface Props {
  saving: boolean;
  error: string | null;
  onContinue: (focus: AgentFocus) => void;
}

/** One-time screen for agents who never confirmed how they want to earn. */
export const AgentEarnChoice: React.FC<Props> = ({
  saving,
  error,
  onContinue,
}) => {
  const { t } = useTranslation();
  const [value, setValue] = useState<AgentFocus | null>(null);
  return (
    <Box
      data-testid="earn-choice"
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: 1300,
        bgcolor: 'background.default',
        display: 'flex',
        flexDirection: 'column',
        pt: 'max(16px, env(safe-area-inset-top, 0px))',
      }}
    >
      <Box
        sx={{
          flex: 1,
          overflow: 'auto',
          maxWidth: 520,
          width: '100%',
          mx: 'auto',
          px: 2,
          py: 3,
        }}
      >
        <Typography variant="caption" color="text.secondary" component="div" sx={{ textAlign: 'right', mb: 1, fontWeight: 600 }}>
          {t('presignup.stepOf', 'Step {{current}} of {{total}}', { current: 2, total: 2 })}
        </Typography>
        <Typography variant="h5" fontWeight={700}>
          {t('agent.earnHome.choice.title')}
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          {t('agent.earnHome.choice.subtitle')}
        </Typography>
        <FocusOptionList value={value} onChange={setValue} disabled={saving} />
        {error ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        ) : null}
      </Box>
      <Box
        sx={{
          maxWidth: 520,
          width: '100%',
          mx: 'auto',
          px: 2,
          pt: 1,
          pb: 'max(16px, env(safe-area-inset-bottom, 0px))',
        }}
      >
        <Button
          fullWidth
          variant="contained"
          size="large"
          data-testid="earn-choice-continue"
          disabled={!value || saving}
          onClick={() => value && onContinue(value)}
          sx={{ py: 1.5, fontWeight: 700 }}
        >
          {t('agent.earnHome.choice.continue')}
        </Button>
        <Typography
          variant="body2"
          color="text.secondary"
          textAlign="center"
          sx={{ mt: 1.5, mb: 1 }}
        >
          {t('agent.earnHome.choice.footer')}
        </Typography>
      </Box>
    </Box>
  );
};

export default AgentEarnChoice;
