import CancelIcon from '@mui/icons-material/Cancel';
import EditIcon from '@mui/icons-material/Edit';
import {
  Button,
  Card,
  CardContent,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BUSINESS_NAME_MAX_LENGTH,
  checkBusinessName,
  type BusinessNameProblem,
} from '../../utils/businessName';

export interface BusinessNameCardProps {
  /** Current `businesses.name`. */
  name: string;
  /** Saves the new (already trimmed) name; throws when it could not be saved. */
  onRename: (name: string) => Promise<void>;
}

const PROBLEM_COPY: Record<BusinessNameProblem | 'save_failed', [string, string]> = {
  name_required: ['profile.businessName.name_required', 'Enter your business name.'],
  name_too_short: [
    'profile.businessName.name_too_short',
    'The name needs at least 2 characters.',
  ],
  name_too_long: [
    'profile.businessName.name_too_long',
    'The name can be up to 80 characters.',
  ],
  save_failed: [
    'profile.businessName.saveFailed',
    'Could not save the name. Please try again.',
  ],
};

/** "Business name" with an Edit button: the owner can rename the business here. */
export const BusinessNameCard: React.FC<BusinessNameCardProps> = ({
  name,
  onRename,
}) => {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<BusinessNameProblem | 'save_failed' | null>(
    null
  );

  const startEditing = useCallback(() => {
    setDraft(name);
    setProblem(null);
    setEditing(true);
  }, [name]);

  const stopEditing = useCallback(() => {
    setEditing(false);
    setProblem(null);
  }, []);

  const save = useCallback(async () => {
    const check = checkBusinessName(draft);
    if (!check.ok) {
      setProblem(check.problem);
      return;
    }
    if (check.name === name.trim()) {
      stopEditing();
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      await onRename(check.name);
      setEditing(false);
    } catch {
      setProblem('save_failed');
    } finally {
      setSaving(false);
    }
  }, [draft, name, onRename, stopEditing]);

  const problemText = problem ? t(...PROBLEM_COPY[problem]) : null;

  return (
    <Card variant="outlined" data-testid="business-name-card">
      <CardContent sx={{ p: 2 }}>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          sx={{ mb: editing ? 2 : 1 }}
        >
          <Typography
            variant="subtitle2"
            color="text.secondary"
            sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}
          >
            {t('profile.businessName.label', 'Business name')}
          </Typography>
          <Button
            size="small"
            startIcon={editing ? <CancelIcon /> : <EditIcon />}
            onClick={editing ? stopEditing : startEditing}
            color={editing ? 'inherit' : 'primary'}
            disabled={saving}
            sx={{ minHeight: 36 }}
          >
            {editing ? t('common.cancel') : t('common.edit')}
          </Button>
        </Stack>

        {editing ? (
          <Stack
            spacing={2}
            component="form"
            onSubmit={(e: React.FormEvent) => {
              e.preventDefault();
              void save();
            }}
          >
            <TextField
              fullWidth
              size="small"
              autoFocus
              label={t('profile.businessName.label', 'Business name')}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (problem) setProblem(null);
              }}
              inputProps={{ maxLength: BUSINESS_NAME_MAX_LENGTH }}
              error={Boolean(problemText)}
              helperText={
                problemText ??
                t(
                  'profile.businessName.hint',
                  'Customers see this name on your store, items and orders.'
                )
              }
            />
            <Button
              type="submit"
              variant="contained"
              disabled={saving}
              sx={{ alignSelf: 'flex-start', minHeight: 40 }}
            >
              {t('common.save')}
            </Button>
          </Stack>
        ) : (
          <Typography variant="h6" sx={{ fontWeight: 600 }} data-testid="business-name-value">
            {name.trim() || '—'}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
};
