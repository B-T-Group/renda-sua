import LanguageIcon from '@mui/icons-material/Language';
import {
  Box,
  Button,
  Card,
  CardContent,
  Link,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { useApiClient } from '../../hooks/useApiClient';
import {
  BUSINESS_WEBSITE_MAX_LENGTH,
  looksLikeWebsite,
  safeWebsiteHref,
  websiteDisplayDomain,
} from '../../utils/businessWebsite';

/** Optional business website: add, change or remove it from the profile. */
export const BusinessWebsiteCard: React.FC = () => {
  const { t } = useTranslation();
  const apiClient = useApiClient();
  const [searchParams] = useSearchParams();
  const [website, setWebsite] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(searchParams.get('editWebsite') === '1');
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!apiClient) return;
    let live = true;
    apiClient
      .get<{ website?: string | null }>('/businesses/me/website')
      .then(({ data }) => {
        if (!live) return;
        setWebsite(data.website ?? null);
        setDraft(data.website ?? '');
      })
      .catch(() => undefined)
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [apiClient]);

  const save = useCallback(
    async (value: string | null) => {
      if (!apiClient) return;
      if (value && !looksLikeWebsite(value)) {
        setError(t('profile.businessWebsite.invalid', 'Enter a valid website, for example myremih.com'));
        return;
      }
      setSaving(true);
      setError(null);
      try {
        const { data } = await apiClient.patch<{ website?: string | null }>(
          '/businesses/me/website',
          { website: value }
        );
        setWebsite(data.website ?? null);
        setDraft(data.website ?? '');
        setEditing(false);
      } catch {
        setError(
          t('profile.businessWebsite.saveFailed', 'Could not save the website. Check it and try again.')
        );
      } finally {
        setSaving(false);
      }
    },
    [apiClient, t]
  );

  const href = safeWebsiteHref(website);
  const domain = websiteDisplayDomain(website);

  return (
    <Card variant="outlined" data-testid="business-website-card">
      <CardContent>
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
            {t('profile.businessWebsite.label', 'Website')}
          </Typography>
          <Button
            size="small"
            onClick={() => {
              setError(null);
              setDraft(website ?? '');
              setEditing((v) => !v);
            }}
            disabled={saving || !loaded}
          >
            {editing
              ? t('common.cancel', 'Cancel')
              : website
                ? t('common.edit', 'Edit')
                : t('common.add', 'Add')}
          </Button>
        </Stack>
        {editing ? (
          <Stack spacing={1.5}>
            <TextField
              size="small"
              fullWidth
              label={t('profile.businessWebsite.label', 'Website')}
              placeholder="myremih.com"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (error) setError(null);
              }}
              inputProps={{ maxLength: BUSINESS_WEBSITE_MAX_LENGTH, inputMode: 'url' }}
              error={Boolean(error)}
              helperText={
                error ?? t('profile.businessWebsite.hint', 'Optional. Shoppers see it in your store info.')
              }
              autoFocus
            />
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button
                variant="contained"
                size="small"
                onClick={() => void save(draft.trim() || null)}
                disabled={saving}
              >
                {t('common.save', 'Save')}
              </Button>
              {website ? (
                <Button size="small" color="inherit" onClick={() => void save(null)} disabled={saving}>
                  {t('profile.businessWebsite.remove', 'Remove')}
                </Button>
              ) : null}
            </Box>
          </Stack>
        ) : href && domain ? (
          <Link href={href} target="_blank" rel="noopener noreferrer" sx={{ display: 'inline-flex', gap: 0.5, alignItems: 'center' }}>
            <LanguageIcon sx={{ fontSize: 18 }} />
            {domain}
          </Link>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {loaded ? t('profile.businessWebsite.none', 'No website yet') : '…'}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
};

export default BusinessWebsiteCard;
