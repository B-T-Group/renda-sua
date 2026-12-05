import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import SendIcon from '@mui/icons-material/Send';
import { Box, Button, Card, LinearProgress, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { ItemReadiness, ReadinessKey } from '../../../utils/items/itemEditModel';
import { readinessLabel } from './itemEditCopy';

type Props = {
  readiness: ItemReadiness;
  /** Drafts show progress and Publish; live items show the checklist only. */
  draft: boolean;
  publishing?: boolean;
  onPublish: () => void;
  onOpen: (key: ReadinessKey) => void;
};

export function ItemReadinessPanel({ readiness, draft, publishing = false, onPublish, onOpen }: Props) {
  const { t } = useTranslation();
  return (
    <Card variant="outlined" sx={{ p: 2, borderRadius: 2 }} data-testid="item-readiness">
      <Stack direction="row" alignItems="baseline" spacing={1}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, flex: 1 }}>
          {draft
            ? t('business.itemEdit.readiness.title', 'Finish to start selling')
            : t('business.itemEdit.readiness.readyTitle', 'Ready to sell')}
        </Typography>
        {draft ? (
          <Typography variant="subtitle2" color="primary" sx={{ fontWeight: 700 }} data-testid="item-readiness-count">
            {t('business.itemEdit.readiness.count', '{{done}} of {{total}}', {
              done: readiness.doneCount,
              total: readiness.total,
            })}
          </Typography>
        ) : null}
      </Stack>
      {draft ? (
        <LinearProgress
          variant="determinate"
          value={(readiness.doneCount / readiness.total) * 100}
          sx={{ my: 1.5, height: 6, borderRadius: 3 }}
        />
      ) : null}
      <Stack spacing={0.5} sx={{ mt: draft ? 0 : 1 }}>
        {readiness.steps.map((step) => (
          <Box
            key={step.key}
            component="button"
            type="button"
            onClick={() => onOpen(step.key)}
            data-testid={`item-readiness-${step.key}`}
            sx={{
              all: 'unset',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              py: 0.5,
              borderRadius: 1,
              '&:hover': { bgcolor: 'action.hover' },
              '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
            }}
          >
            {step.done ? (
              <CheckCircleIcon fontSize="small" color="success" />
            ) : (
              <RadioButtonUncheckedIcon fontSize="small" color="warning" />
            )}
            <Typography variant="body2" color={step.done ? 'text.secondary' : 'text.primary'}>
              {readinessLabel(t, step.key)}
            </Typography>
          </Box>
        ))}
      </Stack>
      {draft ? (
        <>
          <Button
            fullWidth
            variant="contained"
            startIcon={<SendIcon />}
            disabled={!readiness.canPublish || publishing}
            onClick={onPublish}
            sx={{ mt: 2 }}
            data-testid="item-publish"
          >
            {t('business.itemEdit.readiness.publish', 'Publish')}
          </Button>
          {!readiness.canPublish ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1, textAlign: 'center' }}>
              {t('business.itemEdit.readiness.publishHint', 'Add a price and stock to publish.')}
            </Typography>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
