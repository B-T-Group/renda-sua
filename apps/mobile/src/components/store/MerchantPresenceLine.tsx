import React, { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle, type TextStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import {
  PRESENCE_TICK_MS,
  checkoutDelayNotes,
  type CheckoutPresenceGroup,
  mayDelayConfirmation,
  presenceCopy,
  presenceLabel,
  visiblePresence,
  type MerchantPresence,
  type PresenceCopy,
  type MerchantPresenceSurface,
} from '../../utils/merchantPresence';

export function usePresenceCopy() {
  const { t } = useTranslation();
  return (copy: PresenceCopy): string => t(copy.key, copy.fallback, copy.options) as string;
}

/** Current presence for a surface, aged once a minute on the device. */
export function useMerchantPresence(
  raw: MerchantPresence | null | undefined,
  surface: MerchantPresenceSurface = 'store'
): { state: MerchantPresence['state']; label: string } | null {
  const copy = usePresenceCopy();
  const [, setTick] = useState(0);
  const present = Boolean(raw);
  useEffect(() => {
    if (!present) return undefined;
    const id = setInterval(() => setTick((n) => n + 1), PRESENCE_TICK_MS);
    return () => clearInterval(id);
  }, [present]);
  const presence = visiblePresence(raw, surface);
  return presence ? { state: presence.state, label: copy(presenceLabel(presence)) } : null;
}

/** Secondary line under open/closed. The dot is decorative; the text carries the meaning. */
export function MerchantPresenceLine({
  presence,
  surface = 'store',
  style,
}: {
  presence: MerchantPresence | null | undefined;
  surface?: MerchantPresenceSurface;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const current = useMerchantPresence(presence, surface);
  if (!current) return null;
  return (
    <View style={[styles.row, style]} testID="merchant-presence">
      <View
        testID="merchant-presence-dot"
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[styles.dot, { backgroundColor: current.state === 'online' ? colors.success.main : colors.text.muted }]}
      />
      <Text style={[styles.text, { color: colors.text.secondary }]}>{current.label}</Text>
    </View>
  );
}

/** Soft heads-up for long-inactive stores. Never blocks ordering. */
export function MerchantDelayNote({
  source,
  style,
}: {
  source: { may_delay_confirmation?: boolean | null } | null | undefined;
  style?: StyleProp<TextStyle>;
}) {
  const { colors } = useTheme();
  const copy = usePresenceCopy();
  if (!mayDelayConfirmation(source)) return null;
  return (
    <Text style={[styles.note, { color: colors.text.secondary }, style]} testID="merchant-delay-note">
      {copy(presenceCopy('delayNote'))}
    </Text>
  );
}

export function CheckoutDelayNotes({
  groups,
  style,
}: {
  groups: CheckoutPresenceGroup[] | null | undefined;
  style?: StyleProp<TextStyle>;
}) {
  const { colors } = useTheme();
  const copy = usePresenceCopy();
  const notes = checkoutDelayNotes(groups);
  if (!notes.length) return null;
  const text = copy(presenceCopy('delayNote'));
  return (
    <>
      {notes.map((n, i) => (
        <Text key={i} style={[styles.note, { color: colors.text.secondary }, style]} testID="merchant-delay-note">
          {n.storeName ? `${n.storeName} · ${text}` : text}
        </Text>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  text: { fontFamily: fontFamily.regular, fontSize: 12, lineHeight: 16, flexShrink: 1 },
  note: { fontFamily: fontFamily.regular, fontSize: 12.5, lineHeight: 18 },
});
