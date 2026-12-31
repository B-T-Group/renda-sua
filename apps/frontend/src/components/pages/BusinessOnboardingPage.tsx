import { rememberOnboardingBusinessFocus } from '../../utils/onboardingBusinessFocus';
import { BusinessChoiceCard } from '../business/home/BusinessChoiceCard';
import { isoToFlagEmoji } from '../../types/market';
import {
  ArrowBack,
  ArrowForward,
  CheckCircleOutline,
  KeyOutlined,
  RestaurantOutlined,
  StorefrontOutlined,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useMarket } from '../../contexts/MarketContext';
import { useOptionalUserProfileContext } from '../../contexts/UserProfileContext';
import { useApiClient } from '../../hooks/useApiClient';
import {
  fetchBusinessOnboardingStatus,
  saveBusinessOnboardingActivities,
  saveBusinessOnboardingAddress,
  saveBusinessOnboardingName,
  type BusinessOnboardingStep,
  type OnboardingLocationSummary,
} from '../../utils/signupDraftApi';
import { PreSignupAddressStep } from '../signup/presignup/PreSignupAddressStep';
import type {
  BusinessActivity,
  PresignupStoreLocation,
} from '../signup/presignup/presignupStorage';

type Step = Exclude<BusinessOnboardingStep, 'done'> | 'success';

const COUNTRIES = [
  { code: 'CM', labelEn: 'Cameroon', labelFr: 'Cameroun' },
  { code: 'GA', labelEn: 'Gabon', labelFr: 'Gabon' },
  { code: 'CA', labelEn: 'Canada', labelFr: 'Canada' },
  { code: 'US', labelEn: 'United States', labelFr: 'États-Unis' },
  { code: 'FR', labelEn: 'France', labelFr: 'France' },
  { code: 'CD', labelEn: 'DR Congo', labelFr: 'RD Congo' },
  { code: 'CI', labelEn: 'Côte d’Ivoire', labelFr: 'Côte d’Ivoire' },
  { code: 'SN', labelEn: 'Senegal', labelFr: 'Sénégal' },
];

const ACTIVITIES: Array<{
  id: BusinessActivity;
  titleEn: string;
  titleFr: string;
  subEn: string;
  subFr: string;
  Icon: typeof StorefrontOutlined;
}> = [
  {
    id: 'store',
    titleEn: 'Store items',
    titleFr: 'Articles en boutique',
    subEn:
      'Add your products, receive orders and hand them over for delivery or pickup.',
    subFr:
      'Ajoutez vos produits, recevez des commandes et remettez-les pour la livraison ou le retrait.',
    Icon: StorefrontOutlined,
  },
  {
    id: 'restaurant',
    titleEn: 'Restaurant or meals',
    titleFr: 'Restaurant ou repas',
    subEn: 'Prepared meals, for takeaway or delivery.',
    subFr: 'Plats préparés, à emporter ou livrés.',
    Icon: RestaurantOutlined,
  },
  {
    id: 'rentals',
    titleEn: 'Item rentals',
    titleFr: 'Location d’articles',
    subEn: 'List the items you rent out and track handovers and returns.',
    subFr: 'Proposez ce que vous louez et suivez les remises et retours.',
    Icon: KeyOutlined,
  },
];

function extractErrorMessage(err: unknown, fallback: string): string {
  const e = err as {
    response?: { data?: { error?: string; message?: string } };
    message?: string;
  };
  return e?.response?.data?.error || e?.response?.data?.message || e?.message || fallback;
}

export const BusinessOnboardingPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isFr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
  const navigate = useNavigate();
  const apiClient = useApiClient();
  const userProfileCtx = useOptionalUserProfileContext();
  const { selectedMarket } = useMarket();

  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<Step>('activities');
  const [activities, setActivities] = useState<BusinessActivity[]>([]);
  const [businessName, setBusinessName] = useState('');
  const [country, setCountry] = useState(selectedMarket?.countryCode || 'CM');
  const [storeLocation, setStoreLocation] = useState<PresignupStoreLocation>({
    street: '',
    city: '',
    region: '',
    postal_code: '',
  });
  const [createdLocations, setCreatedLocations] = useState<OnboardingLocationSummary[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasDualLocations = useMemo(
    () =>
      activities.includes('restaurant') &&
      (activities.includes('store') || activities.includes('rentals')),
    [activities]
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchBusinessOnboardingStatus(apiClient)
      .then((status) => {
        if (!active) return;
        if (status.hasLocations && status.nextStep === 'done') {
          navigate('/app', { replace: true });
          return;
        }
        if (status.activities.length > 0) setActivities(status.activities);
        if (status.businessName) setBusinessName(status.businessName);
        if (status.country) setCountry(status.country);
        // A social sign-in from Login can create a named business before any
        // activity was chosen. Ask for activities first so restaurant/store
        // locations are not defaulted to a single store.
        const startAtActivities =
          !status.hasLocations && status.activities.length === 0;
        setStep(
          startAtActivities || status.nextStep === 'done'
            ? 'activities'
            : status.nextStep
        );
      })
      .catch((err) => {
        if (!active) return;
        setError(
          extractErrorMessage(
            err,
            isFr
              ? 'Impossible de charger votre progression.'
              : 'Could not load your business setup progress.'
          )
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiClient, isFr, navigate]);

  const toggleActivity = (id: BusinessActivity) => {
    setError(null);
    setActivities((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSaveActivities = async () => {
    if (activities.length === 0) {
      setError(
        isFr
          ? 'Sélectionnez au moins une activité.'
          : 'Please select at least one activity.'
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await saveBusinessOnboardingActivities(apiClient, {
        activities,
      });
      rememberOnboardingBusinessFocus(
        saved?.businessId,
        saved?.activities?.length ? saved.activities : activities
      );
      setStep('name');
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          isFr
            ? 'Impossible d’enregistrer vos activités. Réessayez.'
            : 'Could not save your activities. Please try again.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = businessName.trim();
    if (trimmed.length < 2) {
      setError(
        isFr
          ? 'Saisissez le nom de votre entreprise (au moins 2 caractères).'
          : 'Please enter your business name (at least 2 characters).'
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveBusinessOnboardingName(apiClient, { name: trimmed });
      setStep('address');
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          isFr
            ? 'Impossible d’enregistrer le nom. Réessayez.'
            : 'Could not save your business name. Please try again.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAddress = async () => {
    if (
      !storeLocation.street?.trim() ||
      !storeLocation.city?.trim() ||
      !storeLocation.region?.trim()
    ) {
      setError(
        isFr
          ? 'Saisissez la rue, la région et la ville.'
          : 'Please enter your street address, region, and city.'
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await saveBusinessOnboardingAddress(apiClient, {
        country: country.toUpperCase(),
        street: storeLocation.street.trim(),
        city: storeLocation.city.trim(),
        region: storeLocation.region.trim(),
        postal_code: storeLocation.postal_code?.trim() || undefined,
        latitude: storeLocation.latitude,
        longitude: storeLocation.longitude,
        name: businessName.trim() || undefined,
      });
      rememberOnboardingBusinessFocus(res.businessId, activities);
      setCreatedLocations(res.locations);
      void userProfileCtx?.refetch().catch(() => undefined);
      setStep('success');
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          isFr
            ? 'Impossible d’enregistrer votre adresse. Réessayez.'
            : 'Could not save your store address. Please try again.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const stepIndex =
    step === 'activities' ? 2 : step === 'name' ? 3 : 4;

  if (loading) {
    return (
      <Container maxWidth="sm" sx={{ py: 8, textAlign: 'center' }}>
        <CircularProgress />
      </Container>
    );
  }

  return (
    <Container
      maxWidth="sm"
      sx={{
        py: { xs: step === 'activities' ? 1.5 : 3, sm: 5 },
        ...(step === 'activities' ? { px: { xs: 1, sm: 3 } } : {}),
      }}
    >
      <Paper
        elevation={0}
        variant="outlined"
        sx={{
          p: { xs: step === 'activities' ? 2 : 2.5, sm: 4 },
          borderRadius: 4,
        }}
      >
        {step !== 'success' && (
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            sx={{ mb: 2 }}
          >
            {step !== 'activities' ? (
              <IconButton
                aria-label={isFr ? 'Retour' : 'Back'}
                disabled={saving}
                onClick={() => {
                  setError(null);
                  setStep(step === 'address' ? 'name' : 'activities');
                }}
              >
                <ArrowBack />
              </IconButton>
            ) : (
              <Box sx={{ width: 40 }} />
            )}
            <Typography variant="caption" color="text.secondary" fontWeight={600}>
              {isFr ? `Étape ${stepIndex} sur 4` : `Step ${stepIndex} of 4`}
            </Typography>
            <Box sx={{ width: 40 }} />
          </Stack>
        )}

        {error && (
          <Alert severity="error" sx={{ mb: 2.5 }} data-testid="business-onboarding-error">
            {error}
          </Alert>
        )}

        {step === 'activities' && (
          <Stack
            spacing={2.5}
            data-testid="business-onboarding-step-activities"
            sx={{ minHeight: { xs: 'calc(100dvh - 126px)', sm: 'auto' } }}
          >
            <Box>
              <Typography variant="h5" fontWeight={700} gutterBottom>
                {isFr ? 'Que proposez-vous ?' : 'What do you offer?'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {isFr
                  ? 'Sélectionnez une ou plusieurs options.'
                  : 'Select one or more options.'}
              </Typography>
            </Box>

            <Stack spacing={1.5} role="group">
              {ACTIVITIES.map((item) => {
                const IconComp = item.Icon;
                return (
                  <BusinessChoiceCard
                    key={item.id}
                    testId={`onboarding-activity-${item.id}`}
                    icon={<IconComp />}
                    title={isFr ? item.titleFr : item.titleEn}
                    description={isFr ? item.subFr : item.subEn}
                    selected={activities.includes(item.id)}
                    disabled={saving}
                    onClick={() => toggleActivity(item.id)}
                    multiple
                  />
                );
              })}
            </Stack>

            <Box
              data-testid="business-onboarding-activities-footer"
              sx={{
                position: 'sticky',
                bottom: 0,
                zIndex: 1,
                mt: 'auto !important',
                pt: 1.5,
                pb: 'env(safe-area-inset-bottom, 0px)',
                bgcolor: 'background.paper',
              }}
            >
              <Button
                fullWidth
                variant="contained"
                size="large"
                disabled={saving || activities.length === 0}
                onClick={() => void handleSaveActivities()}
                data-testid="business-onboarding-activities-next"
                sx={{ py: 1.5, textTransform: 'none', fontWeight: 700 }}
              >
                {isFr ? 'Continuer' : 'Continue'}
              </Button>
              <Typography
                variant="body2"
                color="text.secondary"
                textAlign="center"
                sx={{ mt: 1.5 }}
              >
                {isFr
                  ? 'Vous pourrez changer plus tard depuis l’accueil.'
                  : 'You can change this later from home.'}
              </Typography>
            </Box>
          </Stack>
        )}

        {step === 'name' && (
          <Box
            component="form"
            onSubmit={(e) => void handleSaveName(e)}
            data-testid="business-onboarding-step-name"
          >
            <Stack spacing={2.5}>
              <Box>
                <Typography variant="h5" fontWeight={700} gutterBottom>
                  {isFr
                    ? 'Quel est le nom de votre entreprise ?'
                    : 'What is your business name?'}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {hasDualLocations
                    ? isFr
                      ? 'Ce nom et la même adresse seront utilisés pour votre boutique et votre restaurant.'
                      : 'Both your Store and Restaurant locations will use this name and the same address.'
                    : isFr
                    ? 'Les clients verront ce nom sur Rendasua.'
                    : 'Customers will see this name on Rendasua.'}
                </Typography>
              </Box>

              <TextField
                fullWidth
                autoFocus
                label={isFr ? 'Nom de l’entreprise' : 'Business name'}
                value={businessName}
                onChange={(e) => {
                  setBusinessName(e.target.value);
                  setError(null);
                }}
                inputProps={{ 'data-testid': 'business-onboarding-name-input' }}
              />

              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={saving || businessName.trim().length < 2}
                endIcon={<ArrowForward />}
                data-testid="business-onboarding-name-next"
                sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2.5 }}
              >
                {isFr ? 'Continuer' : 'Continue'}
              </Button>
            </Stack>
          </Box>
        )}

        {step === 'address' && (
          <Stack spacing={2.5} data-testid="business-onboarding-step-address">
            <Box>
              <Typography variant="h5" fontWeight={700} gutterBottom>
                {isFr
                  ? 'Où se trouve votre boutique ?'
                  : 'Where is your store located?'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {hasDualLocations
                  ? isFr
                    ? 'Cette adresse sera utilisée pour votre boutique et votre restaurant.'
                    : 'This address will be used for both your Store and Restaurant.'
                  : isFr
                  ? 'Cette adresse permet d’afficher votre boutique aux clients proches.'
                  : 'This helps nearby shoppers find your store and arrange delivery.'}
              </Typography>
            </Box>

            <FormControl fullWidth size="small">
              <InputLabel>{isFr ? 'Pays' : 'Country'}</InputLabel>
              <Select
                label={isFr ? 'Pays' : 'Country'}
                value={country}
                onChange={(e) => setCountry(String(e.target.value))}
              >
                {COUNTRIES.map((c) => (
                  <MenuItem key={c.code} value={c.code}>
                    <Box component="span" aria-hidden="true" sx={{ mr: 1 }}>
                      {isoToFlagEmoji(c.code)}
                    </Box>
                    {isFr ? c.labelFr : c.labelEn}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <PreSignupAddressStep
              country={country}
              value={storeLocation}
              onChange={(next) => {
                setStoreLocation(next);
                setError(null);
              }}
            />

            <Button
              variant="contained"
              size="large"
              disabled={saving}
              endIcon={<ArrowForward />}
              onClick={() => void handleSaveAddress()}
              data-testid="business-onboarding-address-submit"
              sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2.5 }}
            >
              {saving
                ? isFr
                  ? 'Création…'
                  : 'Creating…'
                : isFr
                ? 'Créer ma boutique'
                : hasDualLocations
                ? 'Create my stores'
                : 'Create my store'}
            </Button>
          </Stack>
        )}

        {step === 'success' && (
          <Stack
            spacing={3}
            alignItems="center"
            textAlign="center"
            data-testid="business-onboarding-success"
          >
            <CheckCircleOutline color="success" sx={{ fontSize: 64 }} />
            <Box>
              <Typography variant="h4" fontWeight={700} gutterBottom>
                {createdLocations.length > 1
                  ? isFr
                    ? 'Vos boutiques sont prêtes'
                    : 'Your stores are ready'
                  : isFr
                  ? 'Votre boutique est prête'
                  : 'Your store is ready'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {isFr
                  ? 'Ajoutez vos horaires et vos paramètres de tarification pour commencer à publier.'
                  : 'Set your hours and pricing model to start publishing items.'}
              </Typography>
            </Box>

            <Stack spacing={1.5} sx={{ width: '100%', textAlign: 'left' }}>
              {createdLocations.map((loc) => {
                const addrParts = [
                  loc.address?.street,
                  loc.address?.city,
                  loc.address?.region,
                ].filter(Boolean);
                return (
                  <Paper
                    key={loc.id}
                    variant="outlined"
                    data-testid={`onboarding-created-location-${loc.isRestaurant ? 'restaurant' : 'store'}`}
                    sx={{ p: 2, borderRadius: 2.5 }}
                  >
                    <Stack
                      direction="row"
                      alignItems="center"
                      justifyContent="space-between"
                      spacing={1}
                    >
                      <Typography variant="subtitle1" fontWeight={700}>
                        {loc.name}
                      </Typography>
                      <Chip
                        size="small"
                        color={loc.isRestaurant ? 'warning' : 'primary'}
                        variant="outlined"
                        label={
                          loc.isRestaurant
                            ? 'Restaurant'
                            : isFr
                            ? 'Boutique'
                            : 'Store'
                        }
                      />
                    </Stack>
                    {addrParts.length > 0 && (
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                        {addrParts.join(', ')}
                      </Typography>
                    )}
                  </Paper>
                );
              })}
            </Stack>

            <Stack spacing={1.5} sx={{ width: '100%' }}>
              <Button
                variant="contained"
                size="large"
                onClick={() => navigate('/dashboard?open_setup=1', { replace: true })}
                data-testid="business-onboarding-finish-store-cta"
                sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2.5 }}
              >
                {isFr ? 'Finaliser votre boutique' : 'Finish your store'}
              </Button>
              <Button
                variant="text"
                onClick={() => navigate('/app', { replace: true })}
                data-testid="business-onboarding-dashboard-cta"
                sx={{ textTransform: 'none', fontWeight: 600 }}
              >
                {isFr ? 'Aller au tableau de bord' : 'Go to dashboard'}
              </Button>
            </Stack>
          </Stack>
        )}
      </Paper>
    </Container>
  );
};

export default BusinessOnboardingPage;
