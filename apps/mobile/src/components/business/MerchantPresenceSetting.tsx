import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Switch, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { businessApi } from '../../services/businessApi';

/** Owner switch for showing activity to customers. Value comes from /business/reliability. */
export function MerchantPresenceSetting({
  visible,
  onChange,
}: {
  visible: boolean;
  onChange: (visible: boolean) => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const title = t('merchantPresence.settingTitle', 'Show my activity to customers');

  const toggle = async (next: boolean) => {
    setSaving(true);
    setFailed(false);
    onChange(next);
    try {
      const res = await businessApi.orders.setPresenceVisible(next);
      onChange(res.presence_visible);
    } catch {
      onChange(!next);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.wrap, { borderTopColor: colors.divider, paddingTop: spacing.sm }]}>
      <View style={styles.row}>
        <View style={styles.body}>
          <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
            {title}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {t(
              'merchantPresence.settingHelp',
              'Customers may see roughly when you were last active. This doesn’t change whether you accept orders.'
            )}
          </Text>
        </View>
        <Switch
          value={visible}
          disabled={saving}
          onValueChange={(next) => void toggle(next)}
          accessibilityLabel={title}
          testID="merchant-presence-switch"
        />
      </View>
      {failed ? (
        <Text variant="bodySmall" style={{ color: colors.error.main }} accessibilityRole="alert">
          {t('merchantPresence.settingError', 'Couldn’t save this setting. Please try again.')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderTopWidth: 1, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  body: { flex: 1, gap: 2 },
});
