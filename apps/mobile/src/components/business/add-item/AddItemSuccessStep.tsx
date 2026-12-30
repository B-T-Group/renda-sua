import React, { useEffect, useRef } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import LottieView, { type AnimationObject } from 'lottie-react-native';
import type { CreatedSaleItemSummary } from '../../../types/business/items';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import { isPublishApproved } from '../../../utils/draftSuggestions';
import { formatMoney } from '../../../utils/money';
import { resolveDonePrice } from '../../../utils/addItemDonePrice';
import { reelAiTokenCost } from '../../../utils/reelAiTokenCost';
import { ProductEnrichmentNudge } from './ProductEnrichmentNudge';

const PRODUCT_SUCCESS =
  require('../../../../assets/animations/product-success.json') as AnimationObject;
const ANIMATION_SIZE = 120;

export interface AddItemSuccessStepProps {
  item: CreatedSaleItemSummary;
  /** Commission rate already loaded by the wizard; the Done screen never fetches it. */
  commissionRate?: number | null;
  businessId?: string;
  businessName?: string;
  locationName?: string;
  photoUri?: string | null;
  savedAsDraft?: boolean;
  photoCount?: number;
  onBackToItems: () => void;
  onBackToDashboard: () => void;
  onViewItem: () => void;
  onAddAnother?: () => void;
  /** Opens the existing AI reel generator with this item picked. */
  onMakeReel?: () => void;
  onPhotoAdded?: () => void;
  onEnrichmentError?: (message: string) => void;
  /** Shown under the item card, e.g. the "show this location in Food?" prompt. */
  promptSlot?: React.ReactNode;
}

/** The moment after Publish: the item as buyers will see it, then the next useful step. */
export function AddItemSuccessStep({
  item,
  commissionRate = null,
  businessId,
  businessName,
  locationName,
  photoUri,
  savedAsDraft = false,
  photoCount = 1,
  onBackToItems,
  onBackToDashboard,
  onViewItem,
  onAddAnother,
  onMakeReel,
  onPhotoAdded,
  onEnrichmentError,
  promptSlot,
}: AddItemSuccessStepProps) {
  const { t } = useTranslation();
  const { colors, spacing, swiftRadius, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const lottieRef = useRef<LottieView>(null);

  const displayPrice = resolveDonePrice(item, commissionRate);
  const formattedPrice =
    displayPrice != null && item.currency
      ? formatMoney(displayPrice.amount, item.currency)
      : null;
  const storeLine = [businessName, locationName].filter(Boolean).join(' · ');

  useEffect(() => {
    lottieRef.current?.reset();
    lottieRef.current?.play();
  }, [item.id, savedAsDraft]);

  const isLiveNow = !savedAsDraft && isPublishApproved(item.moderationStatus);
  const heroLabel = savedAsDraft
    ? t('business.onboarding.firstSale.success.draftTitle', 'Draft saved')
    : isLiveNow
      ? t('business.addItem.done.liveTitle', 'Live now')
      : t('business.addItem.done.title', 'In review');

  return (
    <ScrollView
      contentContainerStyle={[
        styles.scroll,
        { paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.md },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View
        style={styles.hero}
        accessibilityRole="image"
        accessibilityLabel={heroLabel}
      >
        <LottieView
          ref={lottieRef}
          source={PRODUCT_SUCCESS}
          autoPlay
          loop={false}
          style={{ width: ANIMATION_SIZE, height: ANIMATION_SIZE }}
        />
      </View>
      <Text
        variant="headlineSmall"
        style={[
          styles.center,
          { color: colors.text.primary, fontFamily: fontFamily.displayBold },
        ]}
      >
        {heroLabel}
      </Text>
      <Text
        variant="bodyLarge"
        style={[styles.center, { color: colors.text.secondary, marginTop: 6 }]}
      >
        {savedAsDraft
          ? t(
              'business.addItem.done.draftBody',
              'Resume it from Home anytime, or find it in Items › Drafts when you’re ready to publish.'
            )
          : isLiveNow
            ? t(
                'business.addItem.done.liveBody',
                'Buyers can see and order it right away.'
              )
            : t(
                'business.addItem.done.body',
                'We’ll email you when it’s approved.'
              )}
      </Text>

      <View
        testID="add-item-store-card"
        style={[
          styles.storeCard,
          shadows.md,
          swiftRadius.card,
          { backgroundColor: colors.primary.main, marginTop: spacing.lg },
        ]}
      >
        {photoUri ? (
          <Image source={{ uri: photoUri }} style={styles.storeImage} />
        ) : (
          <View
            style={[
              styles.storeImage,
              { backgroundColor: colors.primary.dark },
            ]}
          />
        )}
        <View style={{ padding: spacing.md }}>
          {storeLine ? (
            <View style={styles.inline}>
              <MaterialCommunityIcons
                name="storefront-outline"
                size={14}
                color="#FFFFFFCC"
              />
              <Text
                variant="labelMedium"
                numberOfLines={1}
                style={styles.storeLine}
              >
                {storeLine}
              </Text>
            </View>
          ) : null}
          <Text
            variant="titleLarge"
            numberOfLines={2}
            style={{
              color: '#FFFFFF',
              fontFamily: fontFamily.display,
              marginTop: 2,
            }}
          >
            {item.name}
          </Text>
          {formattedPrice && displayPrice ? (
            <>
              <Text
                variant="labelMedium"
                style={{ color: '#FFFFFF', marginTop: 8 }}
              >
                {displayPrice.kind === 'buyer'
                  ? t(
                      'business.itemEdit.price.buyerSeesLabel',
                      'Price shown to buyers'
                    )
                  : t(
                      'business.addItem.done.enteredPriceLabel',
                      'Price you entered'
                    )}
              </Text>
              <Text
                variant="titleMedium"
                style={{
                  color: colors.accent.main,
                  fontFamily: fontFamily.bold,
                  marginTop: 4,
                }}
              >
                {formattedPrice}
              </Text>
            </>
          ) : null}
        </View>
      </View>

      {promptSlot ? <View style={{ marginTop: spacing.lg }}>{promptSlot}</View> : null}

      <View style={[styles.actions, { marginTop: spacing.lg }]}>
        {!savedAsDraft && onMakeReel ? (
          <>
            <Button
              testID="add-item-make-reel"
              mode="contained"
              icon="movie-open-play-outline"
              onPress={onMakeReel}
              buttonColor={colors.accent.main}
              textColor={colors.accent.ink}
              style={swiftRadius.button}
              contentStyle={styles.btn}
            >
              {t(
                'business.addItem.done.makeReel',
                'Make a reel from this photo'
              )}
            </Button>
            <Text
              variant="bodySmall"
              style={[styles.center, { color: colors.text.secondary }]}
            >
              {t(
                'business.addItem.done.reelCost',
                'A short video for your store. Uses {{count}} AI reel token.',
                {
                  count: reelAiTokenCost('fast'),
                }
              )}
            </Text>
          </>
        ) : null}
        {savedAsDraft ? (
          <Button
            testID="add-item-open-draft"
            mode="contained"
            icon="file-document-edit-outline"
            onPress={onViewItem}
            style={swiftRadius.button}
            contentStyle={styles.btn}
          >
            {t('business.addItem.done.openDraft', 'Open draft')}
          </Button>
        ) : null}
        {onAddAnother ? (
          <Button
            mode={!savedAsDraft && !onMakeReel ? 'contained' : 'outlined'}
            icon="plus"
            onPress={onAddAnother}
            style={swiftRadius.button}
            contentStyle={styles.btn}
          >
            {t('business.addItem.done.addAnother', 'Add another item')}
          </Button>
        ) : null}
        {!savedAsDraft ? (
          <Button
            mode="outlined"
            icon="package-variant-closed"
            onPress={onViewItem}
            style={swiftRadius.button}
            contentStyle={styles.btn}
          >
            {t(
              'business.onboarding.firstSale.success.openDetails',
              'Open product details'
            )}
          </Button>
        ) : null}
        <View style={styles.inlineButtons}>
          <Button mode="text" onPress={onBackToDashboard}>
            {t('business.addItem.done.home', 'Back to Home')}
          </Button>
          <Button mode="text" onPress={onBackToItems}>
            {t(
              'business.onboarding.firstSale.success.backToItems',
              'Back to items'
            )}
          </Button>
        </View>
      </View>

      {!savedAsDraft ? (
        <ProductEnrichmentNudge
          itemId={item.id}
          businessId={businessId}
          photoCount={photoCount}
          visible
          onPhotoAdded={onPhotoAdded}
          onError={onEnrichmentError}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 8 },
  hero: { alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  storeCard: {
    overflow: 'hidden',
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  storeImage: { width: '100%', aspectRatio: 1.5, resizeMode: 'cover' },
  storeLine: { color: '#FFFFFFCC', flexShrink: 1 },
  actions: { gap: 10, width: '100%', maxWidth: 400, alignSelf: 'center' },
  inlineButtons: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  btn: { minHeight: 52 },
});
