import { Button, Paper, Stack, TextField, Typography } from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SUPPORTED_IMAGE_ACCEPT,
  isSupportedImageFile,
} from '../../../constants/supportedImageFormats';
import { useAws } from '../../../hooks/useAws';
import { presignUploadLibraryImage } from '../onboarding/onboardingPresignedUpload';
import AddressDialog, { AddressFormData } from '../../dialogs/AddressDialog';
import AddressForm from '../../addresses/AddressForm';
import SettingsSection from './SettingsSection';
import { LocationSectionActions } from './sectionTypes';
import { useLocationEditorDirty } from '../../../contexts/LocationEditorDirtyContext';

const BasicsSection: React.FC<
  LocationSectionActions & {
    startEditing?: boolean;
    mode?: 'all' | 'identity' | 'address';
    onSaved?: () => void;
  }
> = ({
  location,
  businessId,
  updateLocation,
  startEditing = false,
  mode = 'all',
  onSaved,
}) => {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const { generateImageUploadUrl } = useAws();
  const { setDirty } = useLocationEditorDirty();
  const [editing, setEditing] = useState(startEditing || mode === 'identity');
  useEffect(() => {
    if (!startEditing && mode !== 'identity') return;
    setEditing(true);
    document.getElementById('location-basics')?.scrollIntoView({ block: 'start' });
  }, [startEditing, mode]);
  const [name, setName] = useState(location.name);
  const [email, setEmail] = useState(location.email ?? '');
  const [logoUrl, setLogoUrl] = useState(location.logo_url ?? '');
  const [showLogoUrl, setShowLogoUrl] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [addressOpen, setAddressOpen] = useState(false);
  const [addressSaving, setAddressSaving] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [address, setAddress] = useState<AddressFormData>(toForm(location));
  const identityDirty =
    name !== location.name ||
    email !== (location.email ?? '') ||
    logoUrl !== (location.logo_url ?? '');
  const addressDirty = JSON.stringify(address) !== JSON.stringify(toForm(location));
  useEffect(() => {
    setDirty(
      (mode === 'identity' && identityDirty) || (mode === 'address' && addressDirty)
    );
    return () => setDirty(false);
  }, [addressDirty, identityDirty, mode, setDirty]);

  const save = async () => {
    if (!name.trim()) {
      setNameError(t('business.locations.basics.nameRequired', 'Enter a name.'));
      return;
    }
    setSaving(true);
    setNameError(null);
    setError(null);
    try {
      await updateLocation(location.id, {
        name: name.trim(),
        email: email.trim(),
        logo_url: logoUrl.trim() || null,
      });
      setEditing(false);
      enqueueSnackbar(
        t('business.locations.locationUpdated', 'Location updated successfully'),
        { variant: 'success' }
      );
      onSaved?.();
    } catch {
      setError(
        t(
          'business.locations.basics.saveFailed',
          "Couldn't save this location's name. Please try again."
        )
      );
    } finally {
      setSaving(false);
    }
  };

  if (mode === 'address') {
    return (
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          <AddressForm addressData={address} onAddressChange={setAddress} loading={addressSaving} />
          {addressError ? (
            <Typography variant="body2" color="error" role="alert">
              {addressError}
            </Typography>
          ) : null}
          <Stack direction="row" justifyContent="flex-end" spacing={1}>
            <Button variant="text" onClick={() => onSaved?.()} disabled={addressSaving}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button
              variant="contained"
              disabled={addressSaving}
              onClick={() =>
                void saveAddress(location.id, address, updateLocation, {
                  setAddressOpen,
                  setAddressSaving,
                  setAddressError,
                  notify: (message) =>
                    enqueueSnackbar(message, { variant: 'success' }),
                  t,
                }).then((ok) => {
                  if (ok) onSaved?.();
                })
              }
            >
              {t('common.save', 'Save')}
            </Button>
          </Stack>
        </Stack>
      </Paper>
    );
  }

  return (
    <>
      <SettingsSection
        id="location-basics"
        title={
          mode === 'identity'
            ? t('business.locations.hub.identity', 'Name & logo')
            : t('business.locations.basics.title', 'Name, logo & address')
        }
        focused={mode === 'identity'}
        summary={<BasicsSummary location={location} />}
        editing={editing}
        onEdit={() => setEditing(true)}
        onCancel={() => {
          if (mode === 'identity') onSaved?.();
          cancelBasics(location, {
            setEditing,
            setName,
            setEmail,
            setLogoUrl,
            setShowLogoUrl,
            setNameError,
            setError,
          });
        }}
        onSave={() => void save()}
        saveLabel={t('business.locations.basics.save', 'Save details')}
        saving={saving}
        error={error || nameError}
      >
        <TextField
          label={t('business.locations.locationName', 'Location name')}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={!!nameError}
          helperText={nameError || nameHint(!!logoUrl.trim(), t)}
          fullWidth
        />
        <Typography variant="body2">
          {t('business.locations.basics.logo', 'Logo')}
        </Typography>
        <Button variant="contained" component="label">
          {t('business.locations.basics.uploadLogo', 'Upload a logo')}
          <input
            hidden
            type="file"
            accept={SUPPORTED_IMAGE_ACCEPT}
            onChange={(event) =>
              void uploadLogo(event, {
                businessId,
                generateImageUploadUrl,
                setLogoUrl,
                notify: (message) =>
                  enqueueSnackbar(message, { variant: 'error' }),
                t,
              })
            }
          />
        </Button>
        <Button variant="text" onClick={() => setShowLogoUrl(true)}>
          {t('business.locations.basics.useLink', 'Use an image link instead')}
        </Button>
        {showLogoUrl ? (
          <TextField
            label={t('business.locations.logoUrl', 'Logo image URL')}
            value={logoUrl}
            onChange={(event) => setLogoUrl(event.target.value)}
            fullWidth
          />
        ) : null}
        {logoUrl ? (
          <Button variant="text" color="inherit" onClick={() => setLogoUrl('')}>
            {t('business.locations.logoClear', 'Remove logo')}
          </Button>
        ) : null}
        <Typography variant="body2" color="text.secondary">
          {t(
            'business.locations.basics.logoHelp',
            'Shown to customers next to this location.'
          )}
        </Typography>
        <TextField
          label={t('business.locations.basics.email', 'Contact email (optional)')}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          helperText={t(
            'business.locations.basics.emailHelp',
            'For messages about this location.'
          )}
          fullWidth
        />
        {mode === 'all' ? (
        <Button variant="text" onClick={() => setAddressOpen(true)}>
          {t('business.locations.editAddress', 'Edit address')}
        </Button>
        ) : null}
      </SettingsSection>
      <AddressDialog
        open={addressOpen}
        onClose={() => closeAddressDialog(setAddressOpen, setAddressError)}
        addressData={address}
        onAddressChange={setAddress}
        loading={addressSaving}
        error={addressError}
        onSave={() =>
          void saveAddress(location.id, address, updateLocation, {
            setAddressOpen,
            setAddressSaving,
            setAddressError,
            notify: (message) =>
              enqueueSnackbar(message, { variant: 'success' }),
            t,
          })
        }
        title={t('business.locations.editLocationAddress', 'Edit location address')}
      />
    </>
  );
};

async function uploadLogo(
  event: React.ChangeEvent<HTMLInputElement>,
  ctx: {
    businessId?: string;
    generateImageUploadUrl: ReturnType<typeof useAws>['generateImageUploadUrl'];
    setLogoUrl: (url: string) => void;
    notify: (message: string) => void;
    t: (key: string, fallback: string) => string;
  }
) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || !ctx.businessId) return;
  if (!isSupportedImageFile(file)) {
    ctx.notify(ctx.t('business.locations.logoUploadError', 'Failed to upload logo'));
    return;
  }
  const bucket = process.env.REACT_APP_S3_BUCKET_NAME || 'rendasua-uploads';
  try {
    const { image_url } = await presignUploadLibraryImage(
      file,
      bucket,
      `businesses/${ctx.businessId}/location-logos`,
      ctx.generateImageUploadUrl,
      ctx.t('business.locations.logoUploadError', 'Failed to upload logo')
    );
    ctx.setLogoUrl(image_url);
  } catch (err: unknown) {
    ctx.notify(
      err instanceof Error
        ? err.message
        : ctx.t('business.locations.logoUploadError', 'Failed to upload logo')
    );
  }
}

async function saveAddress(
  locationId: string,
  address: AddressFormData,
  updateLocation: LocationSectionActions['updateLocation'],
  ui: {
    setAddressOpen: (open: boolean) => void;
    setAddressSaving: (saving: boolean) => void;
    setAddressError: (message: string | null) => void;
    notify: (message: string) => void;
    t: (key: string, fallback: string) => string;
  }
) {
  ui.setAddressSaving(true);
  ui.setAddressError(null);
  try {
    await updateLocation(locationId, { address });
    ui.setAddressOpen(false);
    ui.notify(ui.t('business.locations.locationUpdated', 'Location updated successfully'));
    return true;
  } catch {
    ui.setAddressError(
      ui.t(
        'business.locations.basics.addressSaveFailed',
        "Couldn't save this address. Please try again."
      )
    );
    return false;
  } finally {
    ui.setAddressSaving(false);
  }
}

function closeAddressDialog(
  setOpen: (open: boolean) => void,
  setError: (message: string | null) => void
) {
  setOpen(false);
  setError(null);
}

function cancelBasics(
  location: LocationSectionActions['location'],
  ui: {
    setEditing: (editing: boolean) => void;
    setName: (name: string) => void;
    setEmail: (email: string) => void;
    setLogoUrl: (url: string) => void;
    setShowLogoUrl: (show: boolean) => void;
    setNameError: (message: string | null) => void;
    setError: (message: string | null) => void;
  }
) {
  ui.setName(location.name);
  ui.setEmail(location.email ?? '');
  ui.setLogoUrl(location.logo_url ?? '');
  ui.setShowLogoUrl(false);
  ui.setNameError(null);
  ui.setError(null);
  ui.setEditing(false);
}

function BasicsSummary({
  location,
}: {
  location: LocationSectionActions['location'];
}) {
  const { t } = useTranslation();
  const line = [
    location.address?.address_line_1,
    location.address?.city,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Typography variant="body2" color="text.secondary">
      {location.name}
      {line ? ` · ${line}` : ''}
      {location.email
        ? ` · ${t('business.locations.email', 'Email')}: ${location.email}`
        : ''}
    </Typography>
  );
}

function nameHint(
  hasLogo: boolean,
  t: (key: string, fallback: string) => string
): string {
  return hasLogo
    ? t(
        'business.locations.locationNameHintWithLogo',
        'Enter only the city (your logo already shows your business name)'
      )
    : t(
        'business.locations.locationNameHintWithoutLogo',
        'Enter your shop name and the city, e.g. Rendasua – Akwa'
      );
}

function toForm(location: LocationSectionActions['location']): AddressFormData {
  return {
    address_line_1: location.address?.address_line_1 ?? '',
    address_line_2: location.address?.address_line_2 ?? '',
    city: location.address?.city ?? '',
    state: location.address?.state ?? '',
    postal_code: location.address?.postal_code ?? '',
    country: location.address?.country ?? '',
    instructions: location.address?.instructions ?? '',
  };
}

export default BasicsSection;
