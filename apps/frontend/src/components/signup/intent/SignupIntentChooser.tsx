import SignupConsentNotice from '../../auth/SignupConsentNotice';
import { ArrowForward } from '@mui/icons-material';
import { Box, ButtonBase, Container, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import SocialAuthButtons from '../../auth/SocialAuthButtons';
import { Trail } from '../../common/Trail';
import { swiftRadius } from '../../../theme/themeUtils';
import { SIGNUP_INTENT_CHOICES, type SignupIntentChoice } from './signupIntentChoices';

type Props = {
  onChoose: (choice: SignupIntentChoice) => void;
  footer?: React.ReactNode;
};

/**
 * Short phone viewports (iPhone SE 1/2/3). 390×844 and larger keep the comfortable sizes.
 * Pair with max-width so a short, wide desktop window is not compacted.
 */
export const SIGNUP_INTENT_COMPACT_MQ = '@media (max-width: 600px) and (max-height: 700px)';

/** Buy, Sell, Restaurant, Rent, Agent: one big card per goal, then that role's intro slides, then signup. */
export const SignupIntentChooser: React.FC<Props> = ({ onChoose, footer }) => {
  const { t } = useTranslation();
  return (
    <Container
      maxWidth="md"
      sx={{
        py: { xs: 3, md: 8 },
        [SIGNUP_INTENT_COMPACT_MQ]: { py: 1 },
      }}
      data-testid="signup-intent-chooser"
    >
      <Box
        sx={{
          maxWidth: 560,
          mb: { xs: 3, md: 5 },
          [SIGNUP_INTENT_COMPACT_MQ]: { mb: 1 },
        }}
      >
        <Trail width={32} sx={{ mb: 1.5, [SIGNUP_INTENT_COMPACT_MQ]: { mb: 1, width: 22 } }} />
        <Typography
          component="h1"
          sx={{
            fontFamily: (theme) => theme.typography.h1.fontFamily,
            fontWeight: 700,
            fontSize: { xs: 30, md: 40 },
            lineHeight: 1.15,
            letterSpacing: '-0.02em',
            [SIGNUP_INTENT_COMPACT_MQ]: { fontSize: 22, lineHeight: 1.2 },
          }}
        >
          {t('signupIntent.title', 'What would you like to do today?')}
        </Typography>
        <Typography
          sx={{
            mt: 1.5,
            fontSize: { xs: 16, md: 18 },
            color: 'text.secondary',
            [SIGNUP_INTENT_COMPACT_MQ]: { mt: 0.5, fontSize: 14, lineHeight: 1.35 },
          }}
        >
          {t('signupIntent.subtitle', 'Pick one to see how Rendasua works for you.')}
        </Typography>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' },
          [SIGNUP_INTENT_COMPACT_MQ]: { gap: 1 },
        }}
      >
        {SIGNUP_INTENT_CHOICES.map((choice) => {
          const title = t(choice.titleKey, choice.titleDefault);
          const subtitle = t(choice.subtitleKey, choice.subtitleDefault);
          return (
            <ButtonBase
              key={choice.id}
              onClick={() => onChoose(choice)}
              aria-label={`${title}. ${subtitle}`}
              data-testid={`signup-intent-${choice.id}`}
              sx={(theme) => ({
                display: 'flex',
                alignItems: 'center',
                gap: 2,
                width: '100%',
                minHeight: 88,
                px: 2,
                py: 1.5,
                textAlign: 'left',
                borderRadius: swiftRadius.card,
                border: '1.5px solid',
                borderColor: 'divider',
                bgcolor: 'background.paper',
                boxShadow: '0px 1px 2px rgba(15, 23, 42, 0.04)',
                transition: 'border-color 120ms, background-color 120ms, box-shadow 120ms',
                '&:hover, &:focus-visible': {
                  borderColor: 'accent.main',
                  bgcolor: theme.palette.accent.tint,
                  boxShadow: '0px 4px 12px rgba(15, 23, 42, 0.06)',
                },
                '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 },
                [SIGNUP_INTENT_COMPACT_MQ]: {
                  minHeight: 56,
                  gap: 1.5,
                  px: 1.5,
                  py: 1,
                },
              })}
            >
              <Box
                sx={{
                  width: 56,
                  height: 56,
                  flexShrink: 0,
                  display: 'grid',
                  placeItems: 'center',
                  bgcolor: 'primary.main',
                  color: 'primary.contrastText',
                  borderRadius: swiftRadius.button,
                  [SIGNUP_INTENT_COMPACT_MQ]: { width: 40, height: 40 },
                }}
              >
                <choice.Icon sx={{ fontSize: 30, [SIGNUP_INTENT_COMPACT_MQ]: { fontSize: 22 } }} />
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography
                  sx={{
                    fontFamily: (theme) => theme.typography.h1.fontFamily,
                    fontWeight: 700,
                    fontSize: 20,
                    lineHeight: 1.2,
                    color: 'text.primary',
                    [SIGNUP_INTENT_COMPACT_MQ]: { fontSize: 18, lineHeight: 1.2 },
                  }}
                >
                  {title}
                </Typography>
                <Typography
                  sx={{
                    mt: 0.25,
                    fontSize: 15,
                    color: 'text.secondary',
                    [SIGNUP_INTENT_COMPACT_MQ]: { mt: 0, fontSize: 13, lineHeight: 1.25 },
                  }}
                >
                  {subtitle}
                </Typography>
              </Box>
              <ArrowForward sx={{ color: 'primary.main', [SIGNUP_INTENT_COMPACT_MQ]: { fontSize: 20 } }} />
            </ButtonBase>
          );
        })}
      </Box>
      <Box sx={{ maxWidth: 420, mx: 'auto', mt: 3 }}>
        <SocialAuthButtons surface="signup" />
        <SignupConsentNotice />
      </Box>
      {footer ? <Box sx={{ mt: 3, [SIGNUP_INTENT_COMPACT_MQ]: { mt: 1 } }}>{footer}</Box> : null}
    </Container>
  );
};

export default SignupIntentChooser;

