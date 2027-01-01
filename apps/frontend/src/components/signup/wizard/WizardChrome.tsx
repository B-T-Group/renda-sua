import {
  Box,
  Button,
  CircularProgress,
  LinearProgress,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { WizardStepDefinition } from './stepRegistry';

export interface WizardChromeProps {
  steps: WizardStepDefinition[];
  activeIndex: number;
  isFirst: boolean;
  isLast: boolean;
  saving?: boolean;
  nextDisabled?: boolean;
  onBack: () => void;
  onNext: () => void;
  onCreate: () => void;
  onLoginClick?: () => void;
  children: React.ReactNode;
  hideProgress?: boolean;
  primaryOnly?: {
    label: string;
    onClick: () => void;
    loading?: boolean;
  };
  secondaryFooterAction?: {
    label: string;
    helperText?: string;
    onClick: () => void;
    disabled?: boolean;
  };
}

export const WizardChrome: React.FC<WizardChromeProps> = ({
  steps,
  activeIndex,
  isFirst,
  isLast,
  saving,
  nextDisabled,
  onBack,
  onNext,
  onCreate,
  onLoginClick,
  children,
  hideProgress,
  primaryOnly,
  secondaryFooterAction,
}) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const activeStep = steps[activeIndex];
  const stepTitle = activeStep
    ? t(activeStep.labelKey, activeStep.labelDefault)
    : '';
  const stepSubtitle =
    activeStep && activeStep.subtitleDefault
      ? t(activeStep.subtitleKey, activeStep.subtitleDefault)
      : '';
  const stepProgressPercent =
    ((activeIndex + 1) / Math.max(steps.length, 1)) * 100;

  return (
    <Stack spacing={2} sx={{ flex: 1 }}>
      {!hideProgress && (
        <Box>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            spacing={1}
            sx={{ mb: 1 }}
          >
            <Box
              component="span"
              sx={{
                typography: 'caption',
                color: 'text.secondary',
                fontWeight: 700,
              }}
            >
              {t('signupPage.stepProgress', 'Step {{current}} of {{total}}', {
                current: activeIndex + 1,
                total: steps.length,
              })}
            </Box>
            {isFirst && onLoginClick ? (
              <Button
                size="small"
                color="primary"
                onClick={onLoginClick}
                disabled={saving}
                sx={{
                  textTransform: 'none',
                  fontWeight: 700,
                  minHeight: 28,
                  py: 0,
                  px: 0.5,
                }}
              >
                {t('signupPage.logIn', 'Log in')}
              </Button>
            ) : null}
          </Stack>
          <LinearProgress
            variant="determinate"
            value={stepProgressPercent}
            sx={{
              height: 5,
              borderRadius: 0,
              bgcolor: alpha(theme.palette.primary.main, 0.12),
              '& .MuiLinearProgress-bar': { borderRadius: 0 },
            }}
          />
        </Box>
      )}

      {/* Centre the white step card between the progress bar and the CTA. */}
      <Box
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          py: { xs: 1, sm: 2 },
        }}
      >
      <Box
        data-testid="signup-step-card"
        sx={{
          bgcolor: '#FFFFFF',
          borderRadius: '20px',
          border: '1px solid #E3E8F0',
          boxShadow: '0 8px 28px rgba(11, 46, 111, 0.08)',
          px: { xs: 2.25, sm: 3.5 },
          pt: { xs: 2.25, sm: 3 },
          pb: { xs: 2.5, sm: 3 },
        }}
      >
      <Box sx={{ mb: 2 }}>
        <Typography
          variant="h6"
          component="h1"
          sx={{ fontWeight: 700, lineHeight: 1.25 }}
        >
          {stepTitle}
        </Typography>
        {stepSubtitle ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mt: 0.5, lineHeight: 1.4 }}
          >
            {stepSubtitle}
          </Typography>
        ) : null}
      </Box>

      {children}
      </Box>
      </Box>

      <Box
        sx={{
          position: { xs: 'sticky', sm: 'static' },
          bottom: 0,
          zIndex: 8,
          mx: { xs: -2, sm: 0 },
          pt: { xs: 1.5, sm: 0.5 },
          pb: {
            xs: 'max(10px, env(safe-area-inset-bottom, 0px))',
            sm: 0,
          },
          px: { xs: 2, sm: 0 },
          bgcolor: { xs: '#F2F6FC', sm: 'transparent' },
        }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center">
          {primaryOnly ? (
            <Button
              variant="contained"
              size="large"
              fullWidth
              onClick={primaryOnly.onClick}
              disabled={primaryOnly.loading}
              startIcon={
                primaryOnly.loading ? (
                  <CircularProgress size={20} color="inherit" />
                ) : undefined
              }
              sx={{ py: 1.25, borderRadius: '12px', fontWeight: 700 }}
            >
              {primaryOnly.label}
            </Button>
          ) : (
            <>
              {!isFirst && (
                <Button
                  variant="outlined"
                  size="large"
                  onClick={onBack}
                  disabled={saving}
                  sx={{
                    minWidth: { xs: 96, sm: 112 },
                    flexShrink: 0,
                    py: 1.15,
                    borderRadius: '12px',
                  }}
                >
                  {t('signupPage.back', 'Back')}
                </Button>
              )}
              {!isLast ? (
                <Button
                  variant="contained"
                  size="large"
                  fullWidth
                  onClick={onNext}
                  disabled={nextDisabled || saving}
                  sx={{
                    py: 1.15,
                    borderRadius: '12px',
                    fontWeight: 700,
                    '&.Mui-disabled': { boxShadow: 'none' },
                  }}
                >
                  {t('signupPage.next', 'Next')}
                </Button>
              ) : (
                <Button
                  variant="contained"
                  size="large"
                  fullWidth
                  onClick={onCreate}
                  disabled={nextDisabled || saving}
                  startIcon={
                    saving ? (
                      <CircularProgress size={20} color="inherit" />
                    ) : undefined
                  }
                  sx={{ py: 1.15, borderRadius: '12px', fontWeight: 700 }}
                >
                  {saving
                    ? t('signupPage.creating', 'Creating...')
                    : t('signupPage.createAccount', 'Create account')}
                </Button>
              )}
            </>
          )}
        </Stack>
        {secondaryFooterAction ? (
          <Stack spacing={0.5} sx={{ mt: 1.25 }}>
            <Button
              variant="outlined"
              size="large"
              fullWidth
              onClick={secondaryFooterAction.onClick}
              disabled={secondaryFooterAction.disabled || saving}
              data-testid="wizard-secondary-footer-btn"
              sx={{
                py: 1,
                borderRadius: '12px',
                fontWeight: 600,
                bgcolor: '#FFFFFF',
              }}
            >
              {secondaryFooterAction.label}
            </Button>
            {secondaryFooterAction.helperText ? (
              <Typography
                variant="caption"
                color="text.secondary"
                align="center"
              >
                {secondaryFooterAction.helperText}
              </Typography>
            ) : null}
          </Stack>
        ) : null}
      </Box>
    </Stack>
  );
};
