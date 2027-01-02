import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import type { OrderFulfillment } from './PlaceOrderFulfillmentChoice';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export interface FulfillmentCardLine {
  icon: IconName;
  text: string;
  tone?: 'warning' | 'payment';
}

export interface FulfillmentCard {
  key: string;
  method: OrderFulfillment;
  icon: IconName;
  title: string;
  benefit: string;
  price?: string;
  priceIsProminent?: boolean;
  free?: boolean;
  loading?: boolean;
  lines: FulfillmentCardLine[];
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}

/** Prominent receive-method cards for the single-item Place order screen. */
export function PlaceOrderFulfillmentCards({
  cards,
}: {
  cards: FulfillmentCard[];
}) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, typography, isDark } = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= 1.4;
  const title = t(
    'client.placeOrder.fulfillmentCards.title',
    'Pickup or delivery?'
  );
  const selectedText = isDark ? colors.primary.light : colors.primary.dark;

  const renderCard = (card: FulfillmentCard, fullWidth = false) => {
    const label = [
      card.title,
      card.benefit,
      card.price,
      ...card.lines.map((line) => line.text),
    ]
      .filter(Boolean)
      .join('. ');
    return (
      <Pressable
        key={card.key}
        testID={'fulfillment-card-' + card.key}
        onPress={card.disabled ? undefined : card.onPress}
        disabled={card.disabled}
        accessible
        accessibilityRole="radio"
        accessibilityLabel={label}
        accessibilityState={{
          checked: card.selected,
          selected: card.selected,
          disabled: !!card.disabled,
        }}
        aria-checked={card.selected}
        style={({ pressed }) => [
          styles.card,
          {
            borderRadius: borderRadius.card,
            padding: spacing.sm,
            borderColor: card.selected
              ? colors.primary.main
              : colors.borderStrong,
            backgroundColor: card.disabled
              ? colors.pageBackground
              : card.selected
              ? colors.primaryTint
              : colors.surface,
            opacity: pressed ? 0.85 : 1,
          },
          fullWidth || stacked ? styles.fullWidth : styles.half,
        ]}
      >
        <View style={styles.top}>
          <View
            style={[
              styles.icon,
              {
                borderRadius: borderRadius.icon,
                backgroundColor: card.selected
                  ? colors.primary.main
                  : colors.pageBackground,
              },
            ]}
          >
            <MaterialCommunityIcons
              name={card.icon}
              size={24}
              color={
                card.disabled
                  ? colors.disabledText
                  : card.selected
                  ? colors.primary.contrast
                  : colors.primary.main
              }
            />
          </View>
          <View
            style={[
              styles.radio,
              {
                borderColor: card.selected
                  ? colors.primary.main
                  : colors.text.secondary,
                backgroundColor: card.selected
                  ? colors.primary.main
                  : colors.surface,
              },
            ]}
          >
            {card.selected ? (
              <MaterialCommunityIcons
                name="check"
                size={14}
                color={colors.primary.contrast}
              />
            ) : null}
          </View>
        </View>

        <View style={{ marginTop: spacing.xs, marginBottom: spacing.sm }}>
          <Text
            style={[
              typography.subtitle1,
              {
                fontWeight: '700',
                color: card.selected ? selectedText : colors.text.primary,
              },
            ]}
          >
            {card.title}
          </Text>
          <Text style={[typography.caption, { color: colors.text.secondary }]}>
            {card.benefit}
          </Text>
        </View>

        <View
          style={[
            styles.facts,
            { borderTopColor: colors.divider, paddingTop: spacing.xs },
          ]}
        >
          {card.loading ? (
            <View style={styles.line}>
              <ActivityIndicator size={14} color={colors.primary.main} />
              <Text
                style={[
                  typography.caption,
                  styles.flex,
                  { color: colors.text.secondary },
                ]}
              >
                {card.price}
              </Text>
            </View>
          ) : card.price ? (
            <Text
              style={[
                typography.caption,
                {
                  fontWeight: card.priceIsProminent ? '700' : '500',
                  color: card.disabled
                    ? colors.text.secondary
                    : card.free
                    ? isDark
                      ? colors.cta.light
                      : colors.cta.dark
                    : card.priceIsProminent
                    ? colors.text.primary
                    : colors.text.secondary,
                },
              ]}
            >
              {card.price}
            </Text>
          ) : null}
          {card.lines.map((line) => (
            <View key={line.icon + line.text} style={styles.line}>
              <View style={styles.lineIcon}>
                <MaterialCommunityIcons
                  name={line.icon}
                  size={14}
                  color={
                    line.tone === 'warning'
                      ? colors.warning.main
                      : line.tone === 'payment'
                      ? selectedText
                      : colors.text.secondary
                  }
                />
              </View>
              <Text
                style={[
                  typography.caption,
                  styles.flex,
                  {
                    color:
                      line.tone === 'warning'
                        ? isDark
                          ? colors.warning.main
                          : colors.accent.text
                        : line.tone === 'payment'
                        ? selectedText
                        : colors.text.secondary,
                    fontWeight: line.tone === 'payment' ? '600' : '500',
                  },
                ]}
              >
                {line.text}
              </Text>
            </View>
          ))}
        </View>
      </Pressable>
    );
  };

  return (
    <View
      testID="place-order-fulfillment-cards"
      style={{
        backgroundColor: colors.surface,
        borderRadius: borderRadius.card,
        borderWidth: 1,
        borderColor: colors.divider,
        padding: spacing.sm,
      }}
    >
      <Text
        accessibilityRole="header"
        style={[
          typography.h3,
          { color: colors.text.primary, fontWeight: '700' },
        ]}
      >
        {title}
      </Text>
      <Text
        style={[
          typography.caption,
          { color: colors.text.secondary, marginTop: spacing.xxs },
        ]}
      >
        {t(
          'client.placeOrder.fulfillmentCards.subtitle',
          'Compare cost and timing before you continue.'
        )}
      </Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={title}
        style={{ gap: spacing.xs, marginTop: spacing.sm }}
      >
        {stacked ? (
          cards.map((card) => renderCard(card, true))
        ) : (
          <>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'stretch',
                gap: spacing.xs,
              }}
            >
              {cards.slice(0, 2).map((card) => renderCard(card))}
            </View>
            {cards.slice(2).map((card) => renderCard(card, true))}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { minHeight: 150, minWidth: 0, borderWidth: 2 },
  half: { flex: 1, flexBasis: 0 },
  fullWidth: { alignSelf: 'stretch' },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 4,
  },
  icon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  facts: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 0,
    gap: 6,
  },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  lineIcon: { paddingTop: 1 },
  flex: { flex: 1 },
});
