import CloseIcon from '@mui/icons-material/Close';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { Alert, Box, Button, Drawer, IconButton, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';

type Props = {
  open: boolean;
  title: string;
  onClose: () => void;
  /** Omit for read-through sections that save as you go (only a Done button). */
  onSave?: () => void;
  saving?: boolean;
  saveDisabled?: boolean;
  /** Amber note above the buttons, e.g. "Saving sends this item back for review." */
  note?: string | null;
  error?: string | null;
  wide?: boolean;
  children: React.ReactNode;
  testId?: string;
};

/** Right-hand drawer that hosts one section editor of the item page. */
export function ItemEditDrawer({
  open,
  title,
  onClose,
  onSave,
  saving = false,
  saveDisabled = false,
  note,
  error,
  wide = false,
  children,
  testId,
}: Props) {
  const { t } = useTranslation();
  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={saving ? undefined : onClose}
      PaperProps={{
        sx: { width: { xs: '100%', sm: wide ? 720 : 480 }, display: 'flex', flexDirection: 'column' },
        'data-testid': testId ?? 'item-edit-drawer',
      } as object}
    >
      <Stack direction="row" alignItems="center" sx={{ px: 3, py: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Typography variant="h6" component="h2" sx={{ fontWeight: 700, flex: 1 }}>
          {title}
        </Typography>
        <IconButton
          aria-label={t('business.itemEdit.close', 'Close')}
          onClick={onClose}
          disabled={saving}
          data-testid="item-edit-close"
        >
          <CloseIcon />
        </IconButton>
      </Stack>
      <Box sx={{ flex: 1, overflowY: 'auto', px: 3, py: 2 }}>{children}</Box>
      <Box sx={{ px: 3, py: 2, borderTop: 1, borderColor: 'divider' }}>
        {note ? (
          <Alert
            severity="warning"
            icon={<InfoOutlinedIcon fontSize="small" />}
            sx={{ mb: 1.5, py: 0 }}
            data-testid="item-edit-note"
          >
            {note}
          </Alert>
        ) : null}
        {error ? (
          <Alert severity="error" sx={{ mb: 1.5, py: 0 }} data-testid="item-edit-error">
            {error}
          </Alert>
        ) : null}
        <Stack direction="row" spacing={1.5} justifyContent="flex-end">
          {onSave ? (
            <>
              <Button variant="outlined" onClick={onClose} disabled={saving} data-testid="item-edit-cancel" sx={{ minWidth: 110 }}>
                {t('business.itemEdit.cancel', 'Cancel')}
              </Button>
              <Button
                variant="contained"
                onClick={onSave}
                disabled={saving || saveDisabled}
                data-testid="item-edit-save"
                sx={{ minWidth: 140 }}
              >
                {t('business.itemEdit.save', 'Save')}
              </Button>
            </>
          ) : (
            <Button variant="contained" onClick={onClose} data-testid="item-edit-done" sx={{ minWidth: 140 }}>
              {t('business.itemEdit.done', 'Done')}
            </Button>
          )}
        </Stack>
      </Box>
    </Drawer>
  );
}
