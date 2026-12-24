import React, { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import type { PersonaIntent } from '../../constants/onboarding';
import { Trail } from '../common/Trail';
import { isChooserCompact } from './chooserLayout';
import { PersonaIntentCard } from './PersonaIntentCard';

type Props = {
  onSelect: (intent: PersonaIntent) => void;
};

type IntentIcon =
  | 'shopping-outline'
  | 'storefront-outline'
  | 'silverware-fork-knife'
  | 'key-variant'
  | 'moped';

/** Buy or rent, Sell, Restaurant, Rent out, Agent. `deliver` is the Agent goal (deliveries and referring businesses). */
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
    titleDefault: 'Buy or rent',
    subtitleKey: 'ftue.intent.buySubtitle',
    subtitleDefault: 'Shop or rent items near you',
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
    intent: 'restaurant',
    icon: 'silverware-fork-knife',
    titleKey: 'ftue.intent.restaurant',
    titleDefault: 'Restaurant',
    subtitleKey: 'ftue.intent.restaurantSubtitle',
    subtitleDefault: 'Put your menu online',
  },
  {
    intent: 'rent',
    icon: 'key-variant',
    titleKey: 'ftue.intent.rent',
    titleDefault: 'Rent out',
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
  const { height } = useWindowDimensions();
  const compact = isChooserCompact(height);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, []);

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        {
          paddingHorizontal: compact ? spacing.md : spacing.lg,
          paddingTop: compact ? spacing.xs : spacing.md,
          paddingBottom: compact ? spacing.xs : spacing.md,
          gap: compact ? spacing.xs : spacing.sm,
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ marginBottom: compact ? 0 : spacing.xs }}>
        <Trail
          width={compact ? 22 : 28}
          color={colors.primary.main}
          style={{ marginBottom: compact ? spacing.xs : spacing.sm }}
        />
        <Text
          accessibilityRole="header"
          style={[
            compact ? typography.h1 : typography.display,
            compact ? styles.compactTitle : null,
            { color: colors.text.primary },
          ]}
        >
          {t('ftue.intent.title', 'What would you like to do today?')}
        </Text>
        <Text
          style={[
            compact ? typography.bodySmall : typography.body,
            { color: colors.text.secondary, marginTop: compact ? spacing.xxs : spacing.xs },
          ]}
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
          compact={compact}
          onPress={() => onSelect(c.intent)}
        />
      ))}
      <Button
        mode="text"
        onPress={() => onSelect('explore')}
        style={styles.explore}
        compact={compact}
        labelStyle={[typography.subheading, { color: colors.primary.main }]}
        contentStyle={styles.exploreHit}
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
  compactTitle: { fontSize: 22, lineHeight: 26, letterSpacing: -0.4 },
  explore: { alignSelf: 'center', marginTop: 0 },
  exploreHit: { minHeight: 44 },
});
