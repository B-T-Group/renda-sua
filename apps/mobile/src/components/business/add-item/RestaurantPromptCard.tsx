import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import type { RestaurantPromptState } from '../../../hooks/business/useRestaurantPrompt';

export interface RestaurantPromptCardProps {
  state: RestaurantPromptState;
  locationName?: string;
  saving: boolean;
  onAccept: () => void;
  onDismiss: () => void;
}

/** Add-item success: "Show this location in Food?" Owner decides; nothing is automatic. */
export function RestaurantPromptCard({
  state,
  locationName,
  saving,
  onAccept,
  onDismiss,
}: RestaurantPromptCardProps) {
  const { t } = useTranslation();
  const { colors, swiftRadius } = useTheme();
  if (state === 'hidden') return null;
  const place = locationName?.trim() || t('business.restaurantPrompt.thisLocation', 'this location');

  if (state === 'done') {
    return (
      <View
        style={[styles.card, swiftRadius.card, { backgroundColor: colors.cta.soft }]}
        testID="restaurant-prompt-done"
        accessibilityLiveRegion="polite"
      >
        <View style={styles.row}>
          <MaterialCommunityIcons name="check-circle" size={22} color={colors.cta.main} />
          <Text style={[styles.title, { color: colors.text.primary, flex: 1 }]}>
            {t('business.restaurantPrompt.done', '{{place}} now shows in Food as a restaurant.', { place })}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.card,
        swiftRadius.card,
        { backgroundColor: colors.accent.tint, borderColor: colors.accent.main },
      ]}
      testID="restaurant-prompt"
    >
      <View style={styles.row}>
        <MaterialCommunityIcons name="silverware-fork-knife" size={22} color={colors.accent.text} />
        <Text style={[styles.title, { color: colors.text.primary, flex: 1 }]}>
          {t('business.restaurantPrompt.title', 'Show {{place}} in Food?', { place })}
        </Text>
      </View>
      <Text style={[styles.body, { color: colors.text.secondary }]}>
        {t(
          'business.restaurantPrompt.body',
          'You added a cooked dish. Mark this location as a restaurant and customers find your menu in Food, grouped under your restaurant. You can change this later in the location settings.'
        )}
      </Text>
      {state === 'error' ? (
        <Text style={[styles.body, { color: colors.error.main }]}>
          {t('business.restaurantPrompt.error', 'We couldn’t save this. Only the business owner can change it.')}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button mode="text" onPress={onDismiss} disabled={saving} textColor={colors.text.secondary}>
          {t('business.restaurantPrompt.notNow', 'Not now')}
        </Button>
        <Button
          mode="contained"
          onPress={onAccept}
          loading={saving}
          disabled={saving}
          buttonColor={colors.primary.main}
          testID="restaurant-prompt-accept"
        >
          {t('business.restaurantPrompt.accept', 'Yes, it’s a restaurant')}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 8, borderWidth: 1, borderColor: 'transparent' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: fontFamily.bold, fontSize: 16 },
  body: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', marginTop: 4 },
});
