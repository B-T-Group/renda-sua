import { Alert } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ItemEditDrawer } from './ItemEditDrawer';

type Props = { open: boolean; title: string; onClose: () => void; children: React.ReactNode; testId: string };

/** Price & options and Stock reuse today's editors (they save as you go) until W3/W4. */
export function ItemHubLegacyDrawer({ open, title, onClose, children, testId }: Props) {
  const { t } = useTranslation();
  return (
    <ItemEditDrawer open={open} title={title} onClose={onClose} wide testId={testId}>
      <Alert severity="info" sx={{ mb: 2 }}>
        {t('business.itemEdit.legacy.note', 'This section gets a simpler editor soon. Changes here save right away.')}
      </Alert>
      {children}
    </ItemEditDrawer>
  );
}
