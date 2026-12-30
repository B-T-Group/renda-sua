import { useMarketingCta } from '../../hooks/useMarketingCta';
import { ArrowForward } from '@mui/icons-material';
import { Button, Stack } from '@mui/material';
import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useForBusinessTracking } from '../../hooks/useForBusinessTracking';
import {
  FB_ACCENT,
  FB_ACCENT_DARK,
  SIGNUP_RENT,
  SIGNUP_RESTAURANT,
} from './forBusinessTheme';

interface SectionCTAProps {
  primaryLabel: string;
  /** Where on the page this CTA sits, sent as metadata.cta_location. */
  ctaLocation: string;
  secondaryLabel?: string;
  secondaryTo?: string;
  tertiaryLabel?: string;
  tertiaryTo?: string;
  compact?: boolean;
}

function attributedHref(
  to: string,
  signupHref: (intent?: string) => string
): string {
  if (to === SIGNUP_RENT) return signupHref('business_rent');
  if (to === SIGNUP_RESTAURANT) return signupHref('business_restaurant');
  return to;
}

const outlinedSx = {
  borderColor: FB_ACCENT,
  color: FB_ACCENT,
  fontWeight: 600,
  borderWidth: 2,
  '&:hover': { borderWidth: 2, borderColor: FB_ACCENT_DARK },
};

const SectionCTA: React.FC<SectionCTAProps> = ({
  primaryLabel,
  ctaLocation,
  secondaryLabel,
  secondaryTo,
  tertiaryLabel,
  tertiaryTo,
  compact = false,
}) => {
  const { signupHref, trackCtaClick } = useForBusinessTracking();
  const marketingCta = useMarketingCta();
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={1.5}
      justifyContent="center"
      alignItems="center"
      sx={{ mt: compact ? 3 : 5 }}
    >
      <Button
        component={RouterLink}
        to={marketingCta.business?.to ?? signupHref()}
        onClick={() => trackCtaClick(ctaLocation)}
        variant="contained"
        size={compact ? 'medium' : 'large'}
        endIcon={<ArrowForward />}
        sx={{
          bgcolor: FB_ACCENT,
          fontWeight: 700,
          px: compact ? 3 : 4,
          '&:hover': { bgcolor: FB_ACCENT_DARK },
        }}
      >
        {marketingCta.business?.label ?? primaryLabel}
      </Button>
      {secondaryLabel &&
      secondaryTo &&
      !(marketingCta.isAuthenticated && secondaryTo.startsWith('/signup')) ? (
        <Button
          component={RouterLink}
          to={attributedHref(secondaryTo, signupHref)}
          variant="outlined"
          size={compact ? 'medium' : 'large'}
          sx={outlinedSx}
        >
          {secondaryLabel}
        </Button>
      ) : null}
      {tertiaryLabel &&
      tertiaryTo &&
      !(marketingCta.isAuthenticated && tertiaryTo.startsWith('/signup')) ? (
        <Button
          component={RouterLink}
          to={attributedHref(tertiaryTo, signupHref)}
          onClick={() => trackCtaClick(`${ctaLocation}_restaurant`)}
          variant="outlined"
          size={compact ? 'medium' : 'large'}
          data-testid="for-business-restaurant-cta"
          sx={outlinedSx}
        >
          {tertiaryLabel}
        </Button>
      ) : null}
    </Stack>
  );
};

export default SectionCTA;
