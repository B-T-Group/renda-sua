import { Box, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';

export interface UrlImportStepBarProps {
  currentStep: 1 | 2 | 3;
}

const UrlImportStepBar: React.FC<UrlImportStepBarProps> = ({ currentStep }) => {
  const { t } = useTranslation();

  const steps: Array<{ num: 1 | 2 | 3; label: string }> = [
    {
      num: 1,
      label: t('business.urlImport.steps.pasteLink', '1. Paste link'),
    },
    {
      num: 2,
      label: t('business.urlImport.steps.chooseProducts', '2. Choose products'),
    },
    {
      num: 3,
      label: t(
        'business.urlImport.steps.reviewPublish',
        '3. Review and publish'
      ),
    },
  ];

  return (
    <Box sx={{ mb: 2.5 }} data-testid="url-import-step-bar">
      <Stack direction="row" spacing={0.75} sx={{ mb: 0.75 }}>
        {steps.map((s) => (
          <Box
            key={s.num}
            sx={{
              flex: 1,
              height: 4,
              borderRadius: 2,
              bgcolor: s.num <= currentStep ? 'primary.main' : 'action.hover',
              transition: 'background-color 0.2s ease',
            }}
          />
        ))}
      </Stack>
      <Stack direction="row" justifyContent="space-between" spacing={1}>
        {steps.map((s) => (
          <Typography
            key={s.num}
            variant="caption"
            sx={{
              fontWeight: s.num === currentStep ? 700 : 500,
              color:
                s.num === currentStep
                  ? 'primary.main'
                  : s.num < currentStep
                    ? 'text.primary'
                    : 'text.secondary',
            }}
          >
            {s.label}
          </Typography>
        ))}
      </Stack>
    </Box>
  );
};

export default UrlImportStepBar;
