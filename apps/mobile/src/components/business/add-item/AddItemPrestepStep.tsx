import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Switch, Text, TextInput } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import { moneyParts } from '../../../utils/money';
import { BuyerPriceHint } from '../BuyerPriceHint';
import { isPrestepPriceValid } from '../../../utils/addItemPrestep';
import { KeyboardAwareScrollView } from '../../layout/KeyboardAwareScrollView';

export interface AddItemPrestepStepProps {
  name: string;
  price: string;
  currency: string;
  isFoodItem: boolean;
  /** Cooked was switched on because the seller already sells cooked food. */
  cookedPreset: boolean;
  /** Anything entered: the button reads "Continue to photos" instead of "Skip". */
  hasValues: boolean;
  onNameChange: (name: string) => void;
  onPriceChange: (price: string) => void;
  onFoodItemChange: (value: boolean) => void;
  onContinue: () => void;
}

/**
 * Optional first step of "Add an item": a name, a price and the cooked switch.
 * Everything is optional; the name is sent to the AI as a hint and kept as typed.
 */
export function AddItemPrestepStep({
  name,
  price,
  currency,
  isFoodItem,
  cookedPreset,
  hasValues,
  onNameChange,
  onPriceChange,
  onFoodItemChange,
  onContinue,
}: AddItemPrestepStepProps) {
  const { t } = useTranslation();
  const { colors, spacing, swiftRadius, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const unit = moneyParts(0, currency).unit;
  const priceOk = isPrestepPriceValid(price);
  const hasName = !!name.trim();
  const hasPrice = !!price.trim();

  return (
    <View style={styles.flex}>
      <KeyboardAwareScrollView
        style={styles.flex}
        avoidingViewStyle={styles.flex}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xl }}
        wrapAvoidingView={false}
      >
        <Text
          variant="headlineSmall"
          style={{ color: colors.text.primary, fontFamily: fontFamily.displayBold }}
        >
          {t('business.addItem.prestep.title', 'What are you selling?')}
        </Text>
        <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginTop: 4 }}>
          {t(
            'business.addItem.prestep.subtitle',
            'Optional. A name helps us understand your photo.'
          )}
        </Text>

        <TextInput
          testID="prestep-name"
          mode="outlined"
          label={t('business.addItem.prestep.name', 'Name')}
          value={name}
          onChangeText={onNameChange}
          maxLength={120}
          returnKeyType="next"
          style={{ backgroundColor: colors.surface, marginTop: spacing.lg }}
        />
        <Text variant="bodySmall" style={[styles.help, { color: colors.text.secondary }]}>
          {hasName
            ? t(
                'business.addItem.prestep.nameKept',
                'We’ll keep your name. You can change it later.'
              )
            : t(
                'business.addItem.prestep.nameExample',
                'For example: Ndolé au poisson, Samsung A15 128 Go'
              )}
        </Text>

        <TextInput
          testID="prestep-price"
          mode="outlined"
          label={t('business.addItem.prestep.price', 'Price')}
          value={price}
          onChangeText={(v) => onPriceChange(v.replace(/[^0-9.,]/g, ''))}
          keyboardType="decimal-pad"
          right={<TextInput.Affix text={unit} />}
          error={!priceOk}
          style={{ backgroundColor: colors.surface, marginTop: spacing.md }}
        />
        {!priceOk ? (
          <Text
            variant="bodySmall"
            style={[styles.help, { color: colors.error.main }]}
          >
            {t('business.onboarding.firstSale.create.priceInvalid', 'Must be a positive number')}
          </Text>
        ) : !hasPrice ? (
          <Text
            variant="bodySmall"
            style={[styles.help, { color: colors.text.secondary }]}
          >
            {t(
              'business.addItem.prestep.priceEmpty',
              'Leave empty and we’ll suggest a price.'
            )}
          </Text>
        ) : null}
        <BuyerPriceHint
          price={priceOk ? price : ''}
          currency={currency}
          style={{ marginTop: spacing.xs }}
          testID="prestep-buyer-price"
        />

        <View
          style={[
            styles.cookedCard,
            swiftRadius.card,
            shadows.sm,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              marginTop: spacing.lg,
              padding: spacing.md,
            },
          ]}
        >
          <View style={[styles.cookedIcon, { backgroundColor: colors.primaryTint }]}>
            <MaterialCommunityIcons name="pot-steam-outline" size={22} color={colors.primary.main} />
          </View>
          <View style={styles.cookedCopy}>
            <Text
              variant="bodyMedium"
              style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}
            >
              {t('business.items.isFoodItem', 'This is a cooked food item')}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
              {t(
                'business.addItem.prestep.cookedHelp',
                'Cooked dishes get serving hours and can be marked sold out for the day.'
              )}
            </Text>
            {cookedPreset && isFoodItem ? (
              <View
                testID="prestep-cooked-preset"
                style={[styles.goldPill, { backgroundColor: colors.accent.tint }]}
              >
                <MaterialCommunityIcons name="star-four-points" size={12} color={colors.accent.text} />
                <Text
                  variant="labelSmall"
                  style={{
                    color: colors.accent.text,
                    marginLeft: 4,
                    fontFamily: fontFamily.semibold,
                    flexShrink: 1,
                  }}
                >
                  {t(
                    'business.addItem.prestep.cookedPreset',
                    'On because you sold cooked food before'
                  )}
                </Text>
              </View>
            ) : null}
          </View>
          <Switch
            testID="prestep-cooked"
            value={isFoodItem}
            onValueChange={onFoodItemChange}
            color={colors.primary.main}
            accessibilityLabel={t('business.items.isFoodItem', 'This is a cooked food item')}
          />
        </View>

        <View
          style={[
            styles.note,
            { backgroundColor: colors.primaryTint, marginTop: spacing.md, padding: spacing.md },
          ]}
        >
          <MaterialCommunityIcons name="creation" size={18} color={colors.primary.main} />
          <Text variant="bodySmall" style={[styles.noteText, { color: colors.secondary.main }]}>
            {t(
              'business.addItem.prestep.note',
              'We’ll use what you enter to fill in the category, description and price from your photo.'
            )}
          </Text>
        </View>
      </KeyboardAwareScrollView>
      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.divider,
            padding: spacing.md,
            paddingBottom: Math.max(insets.bottom, spacing.sm) + spacing.sm,
          },
        ]}
      >
        <Button
          testID="prestep-continue"
          mode="contained"
          icon={hasValues ? 'arrow-right' : 'camera-outline'}
          disabled={!priceOk}
          onPress={onContinue}
          style={swiftRadius.button}
          contentStyle={[styles.btn, hasValues ? styles.btnIconRight : null]}
        >
          {hasValues
            ? t('business.addItem.prestep.continue', 'Continue to photos')
            : t('business.addItem.prestep.skip', 'Skip, take a photo')}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  help: { marginTop: 4, marginHorizontal: 12 },
  cookedCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1 },
  cookedIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cookedCopy: { flex: 1, minWidth: 0 },
  goldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 6,
  },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 12 },
  noteText: { flex: 1, lineHeight: 18 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth },
  btn: { minHeight: 52 },
  btnIconRight: { flexDirection: 'row-reverse' },
});
