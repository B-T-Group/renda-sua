import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import type { PersonaIntent } from '../../constants/onboarding';
import { Trail } from '../common/Trail';
import { PersonaIntentCard } from './PersonaIntentCard';

type Props = {
  onSelect: (intent: PersonaIntent) => void;
};

type IntentIcon = 'shopping-outline' | 'storefront-outline' | 'key-variant' | 'moped';

/** Buy, Sell, Rent, Agent. `deliver` is the Agent goal (deliveries and referring businesses). */
const CARDS: Array<{
  intent: PersonaIntent;
  icon: IntentIcon;
  titleKey: string;
  titleDefault: string;
  subtitleKey: string;
  subtitleDefault: string;
}> = [
  {
    intent: 'buy',
    icon: 'shopping-outline',
    titleKey: 'ftue.intent.buy',
    titleDefault: 'Buy',
    subtitleKey: 'ftue.intent.buySubtitle',
    subtitleDefault: 'Shop local products near you',
  },
  {
    intent: 'sell',
    icon: 'storefront-outline',
    titleKey: 'ftue.intent.sell',
    titleDefault: 'Sell',
    subtitleKey: 'ftue.intent.sellSubtitle',
    subtitleDefault: 'Open your store in minutes',
  },
  {
    intent: 'rent',
    icon: 'key-variant',
    titleKey: 'ftue.intent.rent',
    titleDefault: 'Rent',
    subtitleKey: 'ftue.intent.rentSubtitle',
    subtitleDefault: 'Rent out your items',
  },
  {
    intent: 'deliver',
    icon: 'moped',
    titleKey: 'ftue.intent.agent',
    titleDefault: 'Agent',
    subtitleKey: 'ftue.intent.agentSubtitle',
    subtitleDefault: 'Delivery and business agent',
  },
];

export function PersonaIntentPane({ onSelect }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, typography } = useTheme();

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md, gap: spacing.sm },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ marginBottom: spacing.xs }}>
        <Trail width={28} color={colors.primary.main} style={{ marginBottom: spacing.sm }} />
        <Text
          accessibilityRole="header"
          style={[typography.display, { color: colors.text.primary }]}
        >
          {t('ftue.intent.title', 'What would you like to do today?')}
        </Text>
        <Text
          style={[typography.body, { color: colors.text.secondary, marginTop: spacing.xs }]}
        >
          {t('ftue.intent.subtitle', 'Pick one to see how Rendasua works for you.')}
        </Text>
      </View>
      {CARDS.map((c) => (
        <PersonaIntentCard
          key={c.intent}
          intent={c.intent}
          icon={c.icon}
          title={t(c.titleKey, c.titleDefault)}
          subtitle={t(c.subtitleKey, c.subtitleDefault)}
          onPress={() => onSelect(c.intent)}
        />
      ))}
      <Button
        mode="text"
        onPress={() => onSelect('explore')}
        style={styles.explore}
        labelStyle={[typography.subheading, { color: colors.primary.main }]}
        testID="intent-explore"
      >
        {t('ftue.intent.explore', 'Explore without an account')}
      </Button>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { flexGrow: 1 },
  explore: { alignSelf: 'center', marginTop: 4 },
});
