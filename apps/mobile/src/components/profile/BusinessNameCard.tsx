import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text, TextInput } from 'react-native-paper';
import { useTheme } from '@/contexts/ThemeContext';
import { businessApi } from '@/services/businessApi';
import {
  BUSINESS_NAME_MAX_LENGTH,
  checkBusinessName,
  type BusinessNameProblem,
} from '@/utils/businessName';

type Props = {
  /** Current `businesses.name` from `me.business.name`. */
  name: string;
  /** Called after the rename saved, so the caller can reload the profile. */
  onSaved: () => void | Promise<void>;
};

/** "Business name" with an Edit button: the owner can rename the business here. */
export function BusinessNameCard({ name, onSaved }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, shadows, borderRadius } = useTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<BusinessNameProblem | 'save_failed' | null>(null);

  const startEditing = useCallback(() => {
    setDraft(name);
    setProblem(null);
    setEditing(true);
  }, [name]);

  const stopEditing = useCallback(() => {
    setEditing(false);
    setProblem(null);
  }, []);

  const save = useCallback(async () => {
    const check = checkBusinessName(draft);
    if (!check.ok) {
      setProblem(check.problem);
      return;
    }
    if (check.name === name.trim()) {
      stopEditing();
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      const res = await businessApi.name.update(check.name);
      if (!res.success) throw new Error('save_failed');
      await onSaved();
      setEditing(false);
    } catch {
      setProblem('save_failed');
    } finally {
      setSaving(false);
    }
  }, [draft, name, onSaved, stopEditing]);

  const problemText =
    problem === 'save_failed'
      ? t('profile.businessName.saveFailed', 'Could not save the name. Please try again.')
      : problem
        ? t(`profile.businessName.${problem}`, 'Enter a name of 2 to 80 characters.')
        : null;

  return (
    <View
      testID="business-name-card"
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
          {t('profile.businessName.label', 'Business name').toUpperCase()}
        </Text>
        <Button
          mode={editing ? 'text' : 'outlined'}
          compact
          icon={editing ? 'close' : 'pencil-outline'}
          onPress={editing ? stopEditing : startEditing}
          disabled={saving}
          contentStyle={{ height: 36 }}
        >
          {editing ? t('common.cancel') : t('common.edit')}
        </Button>
      </View>

      {editing ? (
        <View style={{ gap: spacing.sm }}>
          <TextInput
            mode="outlined"
            label={t('profile.businessName.label', 'Business name')}
            value={draft}
            onChangeText={(v) => {
              setDraft(v);
              if (problem) setProblem(null);
            }}
            maxLength={BUSINESS_NAME_MAX_LENGTH}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => void save()}
            error={Boolean(problemText)}
            testID="business-name-input"
          />
          {problemText ? (
            <Text variant="bodySmall" style={{ color: colors.error.main }}>
              {problemText}
            </Text>
          ) : (
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {t(
                'profile.businessName.hint',
                'Customers see this name on your store, items and orders.'
              )}
            </Text>
          )}
          <Button
            mode="contained"
            onPress={() => void save()}
            loading={saving}
            disabled={saving}
          >
            {t('common.save')}
          </Button>
        </View>
      ) : (
        <Text
          variant="titleMedium"
          style={{ color: colors.text.primary, fontWeight: '600' }}
          testID="business-name-value"
        >
          {name.trim() || '—'}
        </Text>
      )}
    </View>
  );
}
