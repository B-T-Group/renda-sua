import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Switch, Text, TextInput } from 'react-native-paper';
import { useTheme } from '@/contexts/ThemeContext';
import { businessApi, type BusinessTaxProfile } from '@/services/businessApi';
import { useKeyboardFieldNavigation } from '../../hooks/useKeyboardFieldNavigation';

/** Tax settings for the business: exempt toggle and optional GST/QST registration numbers. */
export function BusinessTaxProfileCard() {
  const keyboard = useKeyboardFieldNavigation([
    { name: 'gst' },
    { name: 'qst' },
  ]);

  const { t } = useTranslation();
  const { colors, spacing, shadows, borderRadius } = useTheme();
  const [loaded, setLoaded] = useState<BusinessTaxProfile | null>(null);
  const [exempt, setExempt] = useState(false);
  const [gst, setGst] = useState('');
  const [qst, setQst] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<'saved' | 'failed' | null>(null);

  const apply = useCallback((p: BusinessTaxProfile) => {
    setLoaded(p);
    setExempt(p.is_tax_exempt);
    setGst(p.gst_number ?? '');
    setQst(p.qst_number ?? '');
  }, []);

  useEffect(() => {
    let live = true;
    void businessApi.taxProfile
      .get()
      .then((res) => {
        if (live && res.success && res.taxProfile) apply(res.taxProfile);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [apply]);

  const dirty =
    loaded != null &&
    (exempt !== loaded.is_tax_exempt ||
      gst.trim() !== (loaded.gst_number ?? '') ||
      qst.trim() !== (loaded.qst_number ?? ''));

  const save = useCallback(async () => {
    setSaving(true);
    setStatus(null);
    try {
      const res = await businessApi.taxProfile.update({
        is_tax_exempt: exempt,
        gst_number: gst.trim(),
        qst_number: qst.trim(),
      });
      if (!res.success || !res.taxProfile) throw new Error('save_failed');
      apply(res.taxProfile);
      setStatus('saved');
    } catch {
      setStatus('failed');
    } finally {
      setSaving(false);
    }
  }, [apply, exempt, gst, qst]);

  if (!loaded) return null;

  return (
    <View
      testID="business-tax-profile-card"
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
      <Text variant="labelSmall" style={{ color: colors.text.secondary, letterSpacing: 0.6 }}>
        {t('profile.taxProfile.title', 'Sales tax').toUpperCase()}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '600' }}>
            {t('profile.taxProfile.exempt', 'Tax exempt')}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
            {t(
              'profile.taxProfile.exemptHint',
              "Turn on if you don't charge sales tax on your items. Buyers won't pay item tax and you earn only your price. Rendasua's own fees are still taxed."
            )}
          </Text>
        </View>
        <Switch
          value={exempt}
          onValueChange={(v) => {
            setExempt(v);
            setStatus(null);
          }}
          color={colors.primary.main}
          testID="tax-exempt-switch"
        />
      </View>
      <TextInput
        {...keyboard('gst')}
        mode="outlined"
        label={t('profile.taxProfile.gst', 'GST number (optional)')}
        value={gst}
        onChangeText={(v) => {
          setGst(v);
          setStatus(null);
        }}
        maxLength={30}
        autoCapitalize="characters"
        testID="gst-number-input"
      />
      <TextInput
        {...keyboard('qst')}
        mode="outlined"
        label={t('profile.taxProfile.qst', 'QST number (optional)')}
        value={qst}
        onChangeText={(v) => {
          setQst(v);
          setStatus(null);
        }}
        maxLength={30}
        autoCapitalize="characters"
        testID="qst-number-input"
      />
      <Text
        variant="bodySmall"
        style={{ color: status === 'failed' ? colors.error.main : colors.text.secondary }}
      >
        {status === 'failed'
          ? t('profile.taxProfile.saveFailed', 'Could not save. Please try again.')
          : status === 'saved'
            ? t('profile.taxProfile.saved', 'Saved. New orders will use these settings.')
            : t(
                'profile.taxProfile.numbersHint',
                'Numbers are printed on your buyer receipts and order statements. Changes apply to new orders.'
              )}
      </Text>
      <Button mode="contained" onPress={() => void save()} loading={saving} disabled={saving || !dirty}>
        {t('common.save')}
      </Button>
    </View>
  );
}
