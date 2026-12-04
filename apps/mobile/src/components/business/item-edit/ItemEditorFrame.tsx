import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from '@/components/layout/KeyboardAwareScrollView';
import { useTheme } from '@/contexts/ThemeContext';

type Props = {
  title: string;
  onClose: () => void;
  /** Omit for editors that save each change themselves. */
  onSave?: () => void;
  saveLabel?: string;
  saving?: boolean;
  saveDisabled?: boolean;
  /** Shown above the buttons, e.g. "Saving sends this item back for review." */
  note?: string | null;
  error?: string | null;
  /** `pane` sits inside the tablet two-pane layout (no safe-area padding). */
  presentation?: 'screen' | 'pane';
  children: ReactNode;
  testID?: string;
};

/** Shared shell for every item section editor: title, body, Cancel + Save. */
export function ItemEditorFrame({
  title,
  onClose,
  onSave,
  saveLabel,
  saving = false,
  saveDisabled = false,
  note,
  error,
  presentation = 'screen',
  children,
  testID,
}: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = presentation === 'screen' ? Math.max(insets.bottom, spacing.md) : spacing.md;

  return (
    <View style={[styles.root, { backgroundColor: colors.surfaceModal }]} testID={testID}>
      <View style={[styles.header, { paddingHorizontal: spacing.md, paddingTop: spacing.md }]}>
        <Text variant="titleLarge" accessibilityRole="header" style={[styles.title, { color: colors.text.primary }]}>
          {title}
        </Text>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.close', 'Close')}
          hitSlop={8}
          style={styles.close}
          testID="item-editor-close"
        >
          <MaterialCommunityIcons name="close" size={22} color={colors.text.secondary} />
        </Pressable>
      </View>
      <KeyboardAwareScrollView
        avoidingViewStyle={styles.root}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.lg }}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </KeyboardAwareScrollView>
      <View
        style={[
          styles.footer,
          {
            borderTopColor: colors.divider,
            paddingHorizontal: spacing.md,
            paddingTop: spacing.sm,
            paddingBottom: bottom,
            gap: spacing.xs,
          },
        ]}
      >
        {error ? (
          <Text variant="bodySmall" style={{ color: colors.error.main }} testID="item-editor-error">
            {error}
          </Text>
        ) : null}
        {note ? (
          <View style={[styles.note, { backgroundColor: colors.warningTint, borderRadius: borderRadius.md, padding: spacing.sm }]}>
            <MaterialCommunityIcons name="information-outline" size={16} color={colors.warning.main} />
            <Text variant="bodySmall" style={{ color: colors.text.primary, flex: 1 }} testID="item-editor-note">
              {note}
            </Text>
          </View>
        ) : null}
        <View style={[styles.buttons, { gap: spacing.sm }]}>
          <Button mode="outlined" onPress={onClose} style={styles.cancel} disabled={saving} testID="item-editor-cancel">
            {onSave ? t('common.cancel', 'Cancel') : t('common.done', 'Done')}
          </Button>
          {onSave ? (
            <Button
              mode="contained"
              onPress={onSave}
              loading={saving}
              disabled={saving || saveDisabled}
              style={styles.save}
              testID="item-editor-save"
            >
              {saveLabel ?? t('common.save', 'Save')}
            </Button>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, fontWeight: '700' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth },
  note: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  buttons: { flexDirection: 'row' },
  cancel: { flex: 1 },
  save: { flex: 2 },
});
