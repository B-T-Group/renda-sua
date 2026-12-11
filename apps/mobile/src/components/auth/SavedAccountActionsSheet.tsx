import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Divider, Text, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import type { SavedAccount } from '../../types/savedAccount';

type Step = 'menu' | 'rename' | 'confirmRemove';

export interface SavedAccountActionsSheetProps {
  /** The account the "⋯" was tapped on; null hides the sheet. */
  account: SavedAccount | null;
  /** True when this is the signed-in account (removing it signs you out). */
  isActive?: boolean;
  /** Open straight on a step (used by the manage screen's Rename / Remove buttons). */
  initialStep?: Step;
  onRename: (account: SavedAccount, label: string) => Promise<void>;
  onRemove: (account: SavedAccount) => Promise<void>;
  onDismiss: () => void;
}

/** Bottom sheet for one saved account: Rename, or Remove from this device (with a confirm step). */
export function SavedAccountActionsSheet({
  account,
  isActive,
  initialStep = 'menu',
  onRename,
  onRemove,
  onDismiss,
}: SavedAccountActionsSheetProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const [step, setStep] = useState<Step>(initialStep);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const name = account ? account.label?.trim() || account.displayName : '';

  useEffect(() => {
    if (!account) return;
    setStep(initialStep);
    setDraft(account.label?.trim() || account.displayName);
    setBusy(false);
  }, [account, initialStep]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      onDismiss();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={!!account}
      transparent
      animationType="fade"
      onRequestClose={busy ? undefined : onDismiss}
      statusBarTranslucent
    >
      <Pressable style={styles.scrim} onPress={busy ? undefined : onDismiss}>
        <Pressable
          style={[
            styles.sheet,
            shadows.md,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: borderRadius.xl,
              borderTopRightRadius: borderRadius.xl,
              paddingBottom: Math.max(insets.bottom, spacing.md),
              maxHeight: screenHeight * 0.85,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <Text variant="titleLarge" style={[styles.title, { color: colors.text.primary }]}>
            {step === 'rename'
              ? t('savedAccounts.menu.renameTitle', 'Rename account')
              : step === 'confirmRemove'
                ? t('savedAccounts.menu.confirmTitle', 'Remove {{name}}?', { name })
                : name}
          </Text>

          {step === 'menu' ? (
            <View>
              <Divider />
              <Pressable
                onPress={() => setStep('rename')}
                accessibilityRole="button"
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.primaryTint }]}
              >
                <Text variant="bodyLarge" style={{ color: colors.text.primary, fontWeight: '600' }}>
                  {t('savedAccounts.menu.rename', 'Rename')}
                </Text>
              </Pressable>
              <Divider />
              <Pressable
                onPress={() => setStep('confirmRemove')}
                accessibilityRole="button"
                accessibilityHint={t(
                  'savedAccounts.menu.removeHint',
                  'You’ll need a code to sign in again.'
                )}
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.errorTint }]}
              >
                <Text variant="bodyLarge" style={{ color: colors.error.main, fontWeight: '600' }}>
                  {t('savedAccounts.menu.remove', 'Remove from this device')}
                </Text>
                <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
                  {isActive
                    ? t('savedAccounts.menu.removeHintActive', 'This signs you out. You’ll need a code to sign in again.')
                    : t('savedAccounts.menu.removeHint', 'You’ll need a code to sign in again.')}
                </Text>
              </Pressable>
              <Button
                mode="outlined"
                onPress={onDismiss}
                style={{ marginTop: spacing.md }}
                contentStyle={styles.btn}
              >
                {t('common.cancel', 'Cancel')}
              </Button>
            </View>
          ) : null}

          {step === 'rename' && account ? (
            <View style={{ gap: spacing.sm }}>
              <TextInput
                mode="outlined"
                label={t('savedAccounts.management.renameLabel', 'Account label')}
                value={draft}
                onChangeText={setDraft}
                autoFocus
                maxLength={40}
                returnKeyType="done"
                onSubmitEditing={() => void run(() => onRename(account, draft.trim()))}
              />
              <Button
                mode="contained"
                loading={busy}
                disabled={busy}
                onPress={() => void run(() => onRename(account, draft.trim()))}
                contentStyle={styles.btn}
              >
                {t('common.save', 'Save')}
              </Button>
              <Button mode="text" onPress={onDismiss} disabled={busy} contentStyle={styles.btn}>
                {t('common.cancel', 'Cancel')}
              </Button>
            </View>
          ) : null}

          {step === 'confirmRemove' && account ? (
            <View style={{ gap: spacing.sm }}>
              <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginBottom: spacing.sm }}>
                {isActive
                  ? t(
                      'savedAccounts.menu.confirmBodyActive',
                      'This signs you out and removes the account from this device. You’ll need a code to sign in again.'
                    )
                  : t(
                      'savedAccounts.menu.confirmBody',
                      'The account stays open; it’s only removed from this device. You’ll need a code to sign in again.'
                    )}
              </Text>
              <Button
                mode="contained"
                buttonColor={colors.error.main}
                loading={busy}
                disabled={busy}
                onPress={() => void run(() => onRemove(account))}
                contentStyle={styles.btn}
              >
                {isActive
                  ? t('savedAccounts.menu.confirmRemoveActive', 'Sign out and remove')
                  : t('savedAccounts.menu.confirmRemove', 'Remove')}
              </Button>
              <Button mode="text" onPress={onDismiss} disabled={busy} contentStyle={styles.btn}>
                {t('common.cancel', 'Cancel')}
              </Button>
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  title: {
    fontWeight: '700',
    marginBottom: 12,
  },
  row: {
    minHeight: 56,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  btn: { minHeight: 44 },
});
