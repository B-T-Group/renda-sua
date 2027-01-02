import { Box, Button, Paper, Typography } from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { useOptionalUserProfileContext } from '../../contexts/UserProfileContext';
import { useApiClient } from '../../hooks/useApiClient';
import { readStoredActivePersona } from '../../utils/activePersonaStorage';

export const CameroonAgreementTerms: React.FC = () => {
  const profile = useOptionalUserProfileContext()?.profile;
  const stored = readStoredActivePersona();
  const businessId = profile?.business?.id;
  if (
    !businessId ||
    (stored &&
      (stored.kind === 'delegation' ||
        (stored.persona && stored.persona !== 'business')))
  ) {
    return null;
  }
  return <BusinessCameroonAgreementTerms key={businessId} />;
};

const BusinessCameroonAgreementTerms: React.FC = () => {
  const { t } = useTranslation();
  const apiClient = useApiClient();
  const [html, setHtml] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!apiClient) return;
    let active = true;
    apiClient
      .get<{
        success: boolean;
        data: { html: string; version: string };
      }>('/business-verification/merchant-agreement')
      .then((res) => {
        if (
          active &&
          res.data.success &&
          res.data.data?.version === '2027-01-1-cm'
        ) {
          setHtml(res.data.data.html);
        }
      })
      .catch(() => {
        // The general Terms remain available if the merchant agreement cannot load.
      });
    return () => {
      active = false;
    };
  }, [apiClient]);

  if (!html) return null;

  return (
    <Box sx={{ mb: 4 }}>
      <Typography
        variant="h5"
        component="h2"
        gutterBottom
        sx={{ fontWeight: 600, mb: 2 }}
      >
        {t(
          'business.contract.cmTermsTitle',
          'Merchant partnership agreement — Cameroon'
        )}
      </Typography>
      <Typography variant="body1" paragraph>
        {t(
          'business.contract.cmTermsBody',
          'Your partnership with Rendasua is governed by the merchant partnership agreement for Cameroon.'
        )}
      </Typography>
      <Button
        variant="outlined"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open
          ? t('business.contract.cmTermsHide', 'Hide the Cameroon agreement')
          : t('business.contract.cmTermsView', 'Read the Cameroon agreement')}
      </Button>
      <Button
        component={RouterLink}
        to="/business/merchant-agreement"
        sx={{ ml: 1 }}
      >
        {t('business.contract.cmTermsOpen', 'Open my merchant agreement')}
      </Button>
      {open ? (
        <Paper
          variant="outlined"
          sx={{
            p: 2,
            mt: 2,
            '& h1': { fontSize: '1.375rem' },
            '& h2': { fontSize: '1.125rem', mt: 2 },
            '& table': { width: '100%', borderCollapse: 'collapse' },
            '& th, & td': {
              border: '1px solid',
              borderColor: 'divider',
              p: 1,
              textAlign: 'left',
              verticalAlign: 'top',
            },
          }}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : null}
    </Box>
  );
};
