import { Alert, AlertTitle } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';

/** The client's "late" state on an order that is still on its way: additive, no new actions. */
const DeliveryOverdueAlert: React.FC = () => {
  const { t } = useTranslation();
  return (
    <Alert severity="warning" sx={{ mb: 2 }}>
      <AlertTitle>{t('deliveryOverdue.badge')}</AlertTitle>
      {t('deliveryOverdue.line')}
    </Alert>
  );
};

export default DeliveryOverdueAlert;
