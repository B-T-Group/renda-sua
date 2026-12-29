import {
  Business as BusinessIcon,
  DirectionsBike as DirectionsBikeIcon,
  PersonOutline as PersonOutlineIcon,
  StorefrontOutlined as StorefrontOutlinedIcon,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  InputAdornment,
  Radio,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';
import LanguageIcon from '@mui/icons-material/Language';
import { looksLikeWebsite } from '../../../utils/businessWebsite';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PERSONA_HEADER_COLORS } from '../../../constants/personaTheme';
import AgentReferralCodeField from '../../common/AgentReferralCodeField';
import type { PersonaId, SignupFormValues } from '../wizard/types';

const PERSONA_OPTIONS: Array<{
  id: PersonaId;
  titleKey: string;
  titleDefault: string;
  taglineDefault: string;
  Icon: typeof PersonOutlineIcon;
}> = [
  {
    id: 'client',
    titleKey: 'signupPage.personas.client.title',
    titleDefault: 'Client',
    taglineDefault: 'Shop nearby · track every order',
    Icon: PersonOutlineIcon,
  },
  {
    id: 'agent',
    titleKey: 'signupPage.personas.agent.title',
    titleDefault: 'Agent',
    taglineDefault: 'Deliver on your schedule · get paid',
    Icon: DirectionsBikeIcon,
  },
  {
    id: 'business',
    titleKey: 'signupPage.personas.business.title',
    titleDefault: 'Business',
    taglineDefault: 'List products · manage orders',
    Icon: StorefrontOutlinedIcon,
  },
];

export const PersonasStep: React.FC = () => {
  const { t } = useTranslation();
  const {
    control,
    setValue,
    formState: { errors },
  } = useFormContext<SignupFormValues>();
  const personas = useWatch({ control, name: 'personas' }) ?? [];
  const referralCode = useWatch({ control, name: 'business.referralAgentCode' }) ?? '';
  const [referralExpanded, setReferralExpanded] = useState(
    () => referralCode.trim().length > 0
  );

  const togglePersona = (id: PersonaId) => {
    if (personas.length === 1 && personas[0] === id) return;
    setValue('personas', [id], { shouldDirty: true, shouldValidate: true });
  };

  const hasBusiness = personas.includes('business');

  return (
    <Stack spacing={1.5}>
      <Stack spacing={1}>
        {PERSONA_OPTIONS.map((opt) => {
          const selected = personas.includes(opt.id);
          const accent = PERSONA_HEADER_COLORS[opt.id].main;
          const IconComponent = opt.Icon;
          return (
            <Card
              key={opt.id}
              elevation={0}
              sx={{
                cursor: 'pointer',
                border: selected ? 2 : 1,
                borderLeft: `4px solid ${accent}`,
                borderColor: selected ? accent : 'divider',
                borderRadius: 0,
                bgcolor: selected ? `${accent}10` : 'background.paper',
                transition: 'border-color 0.15s ease, background-color 0.15s ease',
              }}
              onClick={() => togglePersona(opt.id)}
            >
              <CardContent
                sx={{
                  py: 1.25,
                  px: 1.5,
                  '&:last-child': { pb: 1.25 },
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                }}
              >
                <IconComponent sx={{ color: accent, fontSize: 24, flexShrink: 0 }} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle2" fontWeight={700} noWrap>
                    {t(opt.titleKey, opt.titleDefault)}
                  </Typography>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: 'block', lineHeight: 1.3 }}
                  >
                    {t(`signup.benefits.${opt.id}.tagline`, opt.taglineDefault)}
                  </Typography>
                </Box>
                <Radio
                  checked={selected}
                  size="small"
                  onChange={() => togglePersona(opt.id)}
                  onClick={(e) => e.stopPropagation()}
                  sx={{ p: 0.5 }}
                  inputProps={{ 'aria-label': t(opt.titleKey, opt.titleDefault) }}
                />
              </CardContent>
            </Card>
          );
        })}
      </Stack>

      {errors.personas && (
        <Alert severity="error" sx={{ borderRadius: 0 }}>
          {errors.personas.message ||
            t('signupPage.personasRequired', 'Select at least one persona.')}
        </Alert>
      )}

      {hasBusiness && (
        <Controller
          name="business.name"
          control={control}
          render={({ field }) => (
            <TextField
              {...field}
              fullWidth
              size="small"
              label={t('signupPage.businessName', 'Business name')}
              required
              autoComplete="organization"
              error={Boolean(errors.business?.name)}
              helperText={errors.business?.name?.message}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <BusinessIcon fontSize="small" color="action" />
                  </InputAdornment>
                ),
              }}
            />
          )}
        />
      )}

      {hasBusiness && (
        <Controller
          name="business.website"
          control={control}
          rules={{
            validate: (value: string) =>
              looksLikeWebsite(value ?? '') ||
              t('signupPage.businessWebsiteInvalid', 'Enter a valid website, for example myremih.com'),
          }}
          render={({ field }) => (
            <TextField
              {...field}
              value={field.value ?? ''}
              fullWidth
              size="small"
              label={t('signupPage.businessWebsite', 'Website (optional)')}
              placeholder="myremih.com"
              autoComplete="url"
              inputProps={{ maxLength: 500, inputMode: 'url' }}
              error={Boolean(errors.business?.website)}
              helperText={
                errors.business?.website?.message ||
                t(
                  'signupPage.businessWebsiteHint',
                  'Optional. Shoppers can see it in your store info. You can add it later.'
                )
              }
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <LanguageIcon fontSize="small" color="action" />
                  </InputAdornment>
                ),
              }}
            />
          )}
        />
      )}

      {!referralExpanded ? (
        <Box>
          <Button
            type="button"
            size="small"
            color="primary"
            onClick={() => setReferralExpanded(true)}
            sx={{ textTransform: 'none', fontWeight: 600, px: 0 }}
          >
            {t('signupPage.haveReferralCode', 'Have a referral code?')}
          </Button>
        </Box>
      ) : (
        <Controller
          name="business.referralAgentCode"
          control={control}
          render={({ field }) => (
            <AgentReferralCodeField
              value={field.value}
              onChange={field.onChange}
              labelKey="referrals.referralCodeLabel"
              labelDefault="Referral code (optional)"
              helpKey="referrals.referralCodeHelp"
              helpDefault="Enter the 6-character code of the Rendasua agent who referred you."
            />
          )}
        />
      )}
    </Stack>
  );
};
