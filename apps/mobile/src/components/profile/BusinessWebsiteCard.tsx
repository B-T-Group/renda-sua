import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text, TextInput } from 'react-native-paper';
import { useTheme } from '@/contexts/ThemeContext';
import { businessApi } from '@/services/businessApi';
import {
  BUSINESS_WEBSITE_MAX_LENGTH,
  looksLikeWebsite,
  websiteDisplayDomain,
} from '@/utils/businessWebsite';

type Props = {
  /** Open straight in edit mode (from the "Add your website" to-do). */
  startEditing?: boolean;
  onSaved?: () => void | Promise<void>;
};

/** Optional business website: add, change or remove it from the profile. */
export function BusinessWebsiteCard({ startEditing = false, onSaved }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, shadows, borderRadius } = useTheme();
  const [website, setWebsite] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(startEditing);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    businessApi.website
      .get()
      .then((res) => {
        if (!alive) return;
        setWebsite(res.website ?? null);
        setDraft(res.website ?? '');
      })
      .catch(() => undefined)
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  const save = useCallback(
    async (value: string | null) => {
      if (value && !looksLikeWebsite(value)) {
        setError(t('profile.businessWebsite.invalid', 'Enter a valid website, for example myremih.com'));
        return;
      }
      setSaving(true);
      setError(null);
      try {
        const res = await businessApi.website.update(value);
        if (!res.success) throw new Error('save_failed');
        setWebsite(res.website ?? null);
        setDraft(res.website ?? '');
        setEditing(false);
        await onSaved?.();
      } catch {
        setError(t('profile.businessWebsite.saveFailed', 'Could not save the website. Check it and try again.'));
      } finally {
        setSaving(false);
      }
    },
    [onSaved, t]
  );

  const domain = websiteDisplayDomain(website);

  return (
    <View
      testID="business-website-card"
      style={[
        shadows.sm,
        {
          backgroundColor: colors.surface,
          borderRadius: borderRadius.md,
          borderWidth: 1,
          borderColor: colors.divider,
          padding: spacing.md,
          marginBottom: spacing.md,
          gap: spacing.sm,
        },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="labelSmall" style={{ color: colors.text.secondary, letterSpacing: 0.6 }}>
          {t('profile.businessWebsite.label', 'Website').toUpperCase()}
        </Text>
        <Button
          mode={editing ? 'text' : 'outlined'}
          compact
          icon={editing ? 'close' : website ? 'pencil-outline' : 'plus'}
          onPress={() => {
            setError(null);
            if (editing) {
              setDraft(website ?? '');
              setEditing(false);
            } else {
              setDraft(website ?? '');
              setEditing(true);
            }
          }}
          disabled={saving || !loaded}
          contentStyle={{ height: 36 }}
        >
          {editing ? t('common.cancel', 'Cancel') : website ? t('common.edit', 'Edit') : t('common.add', 'Add')}
        </Button>
      </View>

      {editing ? (
        <View style={{ gap: spacing.sm }}>
          <TextInput
            mode="outlined"
            label={t('profile.businessWebsite.label', 'Website')}
            placeholder="myremih.com"
            value={draft}
            onChangeText={(v) => {
              setDraft(v);
              if (error) setError(null);
            }}
            maxLength={BUSINESS_WEBSITE_MAX_LENGTH}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => void save(draft.trim() || null)}
            error={Boolean(error)}
            testID="business-website-input"
          />
          <Text variant="bodySmall" style={{ color: error ? colors.error.main : colors.text.secondary }}>
            {error ?? t('profile.businessWebsite.hint', 'Optional. Shoppers see it in your store info.')}
          </Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button mode="contained" onPress={() => void save(draft.trim() || null)} loading={saving} disabled={saving} style={{ flex: 1 }}>
              {t('common.save', 'Save')}
            </Button>
            {website ? (
              <Button mode="text" onPress={() => void save(null)} disabled={saving}>
                {t('profile.businessWebsite.remove', 'Remove')}
              </Button>
            ) : null}
          </View>
        </View>
      ) : (
        <Text variant="titleMedium" style={{ color: domain ? colors.text.primary : colors.text.secondary, fontWeight: '600' }} testID="business-website-value">
          {loaded ? domain ?? t('profile.businessWebsite.none', 'No website yet') : '…'}
        </Text>
      )}
    </View>
  );
}
