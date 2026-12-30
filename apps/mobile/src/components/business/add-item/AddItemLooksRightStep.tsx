import { BuyerPriceHint } from '../BuyerPriceHint';
import { normalizeCommissionPricingMode } from '../../../utils/buyerPrice';
import React, { useCallback, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  ActivityIndicator,
  Button,
  Chip,
  IconButton,
  Menu,
  Switch,
  Text,
  TextInput,
} from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import { formatMoney, moneyParts } from '../../../utils/money';
import type { SimilarPriceHint } from '../../../utils/addItemPhotoFirst';
import type { KeptPill } from '../../../utils/addItemPrestep';
import type {
  DuplicateCandidate,
  ImageItemSuggestionConfidence,
} from '../../../types/business/items';
import type { BusinessLocation } from '../../../types/business/locations';
import type { ItemFormCategory } from '../../../types/business/itemForm';
import { fetchItemFormCategories } from '../../../services/businessItemFormService';
import { KeyboardAwareScrollView } from '../../layout/KeyboardAwareScrollView';
import { FOOD_CATEGORY_NAME, isFoodCategoryName } from '../../../utils/foodAvailability';
import {
  cookedDishSubcategory,
  DISH_SECTIONS,
  menuSectionLabel,
} from '../../../utils/restaurantMenuSections';
import { NoticeBanner } from '../../common/NoticeBanner';
import { ListingPreviewSheet } from '../ListingPreviewSheet';
import type { UseDraftSuggestionsResult } from '../../../hooks/business/useDraftSuggestions';
import { AddItemDraftSuggestionsCard } from './AddItemDraftSuggestionsCard';
import { PhotoQualityWarningCard, type PhotoQualityWarningCardProps } from './PhotoQualityWarningCard';
import type { PhotoQualityWarning } from '../../../utils/photoQuality';
import { deriveDraftSuggestionItems } from '../../../utils/draftSuggestions';
import { ItemFulfillmentMethods } from '../ItemFulfillmentMethods';
import {
  ItemFormOptionDialog,
  type FormOption,
} from '../item-form/ItemFormOptionDialog';
import type { AiReviewFormValues } from './addItemFormValues';
import { buildMoreDetailsPreview } from '../../../utils/addItemMoreDetailsPreview';
import { ProductTitleInput } from '@/components/common/ProductTitleInput';
import { isProductTitleBlocked } from '@/utils/productTitle';
import { useKeyboardFieldNavigation } from '../../../hooks/useKeyboardFieldNavigation';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export interface AddItemLooksRightStepProps {
  values: AiReviewFormValues;
  currency: string;
  previewImageUri?: string | null;
  aiLoading: boolean;
  aiFilled: boolean;
  aiFailed: boolean;
  confidence?: ImageItemSuggestionConfidence | null;
  duplicateCandidates?: DuplicateCandidate[];
  categoryAlternates?: string[];
  priceHint?: SimilarPriceHint | null;
  locations: BusinessLocation[];
  locationsLoading: boolean;
  isFoodItem: boolean;
  busy: boolean;
  onChange: (values: AiReviewFormValues) => void;
  onUseSuggestedPrice: () => void;
  onRetryAi: () => void;
  onAddStockToDuplicate?: (itemId: string) => void;
  onNewLocation: () => void;
  onPublish: () => void;
  onSaveForLater: () => void;
  /** AI name to offer when the seller typed their own (null: no chip). */
  nameSuggestion?: string | null;
  onUseNameSuggestion?: () => void;
  /** The seller's own name (and price) are still on the card. */
  sellerKept?: KeptPill;
  /** The price is the one the seller typed before the photo. */
  sellerPriceKept?: boolean;
  /** Pre-publish AI suggestions & ready cleaned photos for the draft. */
  draftSuggestions?: UseDraftSuggestionsResult;
  /** Retake / keep handlers for the server's photo-quality warnings. */
  photoQuality?: Omit<PhotoQualityWarningCardProps, 'view' | 'disabled'>;
  /** Captures only: open these sections. */
  initialOpen?: { delivery?: boolean; more?: boolean };
}

type Picker = 'category' | 'subCategory' | null;

/**
 * Photo-first review: everything the AI filled, on one card. Every line stays editable,
 * and Publish says what is missing instead of greying out.
 */
export function AddItemLooksRightStep({
  values,
  currency,
  previewImageUri,
  aiLoading,
  aiFilled,
  aiFailed,
  confidence,
  duplicateCandidates = [],
  categoryAlternates = [],
  priceHint,
  locations,
  locationsLoading,
  isFoodItem,
  busy,
  onChange,
  onUseSuggestedPrice,
  onRetryAi,
  onAddStockToDuplicate,
  onNewLocation,
  onPublish,
  onSaveForLater,
  nameSuggestion = null,
  onUseNameSuggestion,
  sellerKept = null,
  sellerPriceKept = false,
  draftSuggestions,
  photoQuality,
  initialOpen,
}: AddItemLooksRightStepProps) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, swiftRadius, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [deliveryOpen, setDeliveryOpen] = useState(
    initialOpen?.delivery ?? false
  );
  const [moreOpen, setMoreOpen] = useState(initialOpen?.more ?? false);

  const keyboard = useKeyboardFieldNavigation([
    { name: 'name', multiline: true },
    { name: 'price' },
    { name: 'brand', available: moreOpen },
    { name: 'description', available: moreOpen, multiline: true },
    { name: 'deposit', available: moreOpen && !isFoodItem && values.initialDepositEnabled },
  ]);
  const [locationMenu, setLocationMenu] = useState(false);
  const [picker, setPicker] = useState<Picker>(null);
  const [categories, setCategories] = useState<ItemFormCategory[] | null>(null);
  const [categoriesLoading, setCategoriesLoading] = useState(false);

  const patch = useCallback(
    (partial: Partial<AiReviewFormValues>) =>
      onChange({ ...values, ...partial }),
    [onChange, values]
  );

  const unit = moneyParts(0, currency).unit;
  const priceNum = Number.parseFloat(values.price.replace(',', '.'));
  const hasPrice = !Number.isNaN(priceNum) && priceNum > 0;
  const topDuplicate = duplicateCandidates[0];
  const location = locations.find((l) => l.id === values.locationId);
  const morePreview = buildMoreDetailsPreview({
    brandName: values.brandName,
    description: values.description,
    isUsed: values.isUsed,
    conditionNew: t('business.items.recovery.condition.new', 'New'),
    conditionUsed: t('business.items.recovery.condition.used', 'Used'),
    placeholder: t(
      'business.addItem.looks.moreValue',
      'Brand, description, condition'
    ),
  });

  // The category tree loads only when the merchant opens the picker.
  const openCategoryPicker = useCallback(async () => {
    setPicker('category');
    if (categories || categoriesLoading) return;
    setCategoriesLoading(true);
    try {
      setCategories(await fetchItemFormCategories());
    } catch {
      setCategories([]);
    } finally {
      setCategoriesLoading(false);
    }
  }, [categories, categoriesLoading]);

  const selectedCategory = useMemo(
    () =>
      categories?.find(
        (c) =>
          c.name.trim().toLowerCase() ===
          values.categoryName.trim().toLowerCase()
      ) ?? null,
    [categories, values.categoryName]
  );
  const categoryOptions = useMemo<FormOption[]>(
    () => (categories ?? []).map((c) => ({ id: c.name, label: c.name })),
    [categories]
  );
  // Cooked dishes pick a menu section from the fixed restaurant list only (no free text).
  const isCookedDish = isFoodItem || isFoodCategoryName(values.categoryName);
  const subCategoryOptions = useMemo<FormOption[]>(
    () =>
      isCookedDish
        ? DISH_SECTIONS.map((s) => ({
            id: s.name as string,
            label: menuSectionLabel(s.name, i18n.language),
          }))
        : (selectedCategory?.item_sub_categories ?? []).map((s) => ({
            id: s.name,
            label: s.name,
          })),
    [isCookedDish, selectedCategory, i18n.language]
  );

  const pickCategory = (name: string) => {
    patch({ categoryName: name, subCategoryName: '' });
    const subs =
      categories?.find(
        (c) => c.name.trim().toLowerCase() === name.trim().toLowerCase()
      )?.item_sub_categories ?? [];
    setPicker(subs.length ? 'subCategory' : null);
  };

  const quantity = Math.max(0, Number.parseInt(values.quantity, 10) || 0);
  const setQuantity = (n: number) =>
    patch({ quantity: String(Math.max(0, n)) });

  const menuSectionValue = menuSectionLabel(
    cookedDishSubcategory(values.subCategoryName),
    i18n.language
  );
  const categoryValue = values.categoryName
    ? values.subCategoryName
      ? `${values.categoryName} › ${values.subCategoryName}`
      : values.categoryName
    : t('business.addItem.looks.categoryEmpty', 'Choose a category');

  const deliverySummary = [
    t('business.addItem.looks.deliveryRendasua', 'Rendasua delivery'),
    values.payAtPickupEnabled
      ? t('business.addItem.looks.deliveryPickup', 'Pickup')
      : null,
    values.shippingEnabled
      ? t('business.addItem.looks.deliveryShipping', 'Shipping')
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const inlineSuggestions = useMemo(
    () =>
      draftSuggestions
        ? deriveDraftSuggestionItems(draftSuggestions.view, {
            title: values.name,
            description: values.description,
          })
        : null,
    [draftSuggestions, values.name, values.description]
  );
  const draftBusy = Boolean(draftSuggestions?.busyKey);

  const row = (
    icon: IconName,
    label: string,
    value: string,
    onPress: (() => void) | undefined,
    opts?: {
      open?: boolean;
      testID?: string;
      muted?: boolean;
      right?: React.ReactNode;
    }
  ) => (
    <Pressable
      testID={opts?.testID}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      disabled={!onPress || busy}
      style={({ pressed }) => [
        styles.row,
        { borderTopColor: colors.divider, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={[styles.rowIcon, { backgroundColor: colors.primaryTint }]}>
        <MaterialCommunityIcons
          name={icon}
          size={18}
          color={colors.primary.main}
        />
      </View>
      <View style={styles.rowCopy}>
        <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
          {label}
        </Text>
        <Text
          variant="bodyLarge"
          numberOfLines={2}
          style={{
            color: opts?.muted ? colors.text.secondary : colors.text.primary,
            fontFamily: fontFamily.semibold,
          }}
        >
          {value}
        </Text>
      </View>
      {opts?.right ??
        (onPress ? (
          <MaterialCommunityIcons
            name={opts?.open ? 'chevron-up' : 'chevron-right'}
            size={22}
            color={colors.primary.main}
          />
        ) : null)}
    </Pressable>
  );

  return (
    <View style={styles.flex}>
      <KeyboardAwareScrollView
        style={styles.flex}
        avoidingViewStyle={styles.flex}
        contentContainerStyle={{
          padding: spacing.md,
          paddingBottom: spacing.xl,
        }}
      >
        <Text
          variant="headlineSmall"
          style={{
            color: colors.text.primary,
            fontFamily: fontFamily.displayBold,
          }}
        >
          {t('business.addItem.looks.title', 'Looks right?')}
        </Text>
        <Text
          variant="bodyMedium"
          style={{ color: colors.text.secondary, marginTop: 4 }}
        >
          {aiFailed
            ? t(
                'business.addItem.looks.subtitleManual',
                'Add the name and price. Everything else is ready.'
              )
            : t(
                'business.addItem.looks.subtitle',
                'We filled this in from your photo. Change anything that’s off.'
              )}
        </Text>

        {aiLoading && !aiFilled ? (
          <View style={[styles.inline, { marginTop: spacing.md }]}>
            <ActivityIndicator size="small" color={colors.primary.main} />
            <Text
              variant="bodyMedium"
              style={{
                color: colors.text.secondary,
                marginLeft: spacing.sm,
                flex: 1,
              }}
            >
              {t(
                'business.addItem.looks.stillReading',
                'Still reading your photo. Empty lines fill in when it’s done.'
              )}
            </Text>
          </View>
        ) : null}

        {aiFailed && !aiLoading ? (
          <NoticeBanner
            tone="warning"
            icon="image-search-outline"
            title={t(
              'business.addItem.looks.aiFailedTitle',
              'We couldn’t read this photo'
            )}
            message={t(
              'business.addItem.looks.aiFailedBody',
              'Your photo is saved. Type the name and price yourself, or try reading it again.'
            )}
            actionLabel={t('business.addItem.looks.aiRetry', 'Try again')}
            onAction={onRetryAi}
            style={{ marginTop: spacing.md }}
          />
        ) : null}

        {topDuplicate ? (
          <NoticeBanner
            tone="info"
            icon="content-duplicate"
            title={t(
              'business.onboarding.firstSale.review.duplicateTitle',
              'Looks familiar'
            )}
            message={t(
              'business.onboarding.firstSale.review.duplicateBody',
              '"{{name}}" may already be in your store.',
              { name: topDuplicate.name }
            )}
            actionLabel={t(
              'business.onboarding.firstSale.review.addStockInstead',
              'Add stock instead'
            )}
            onAction={() => onAddStockToDuplicate?.(topDuplicate.itemId)}
            style={{ marginTop: spacing.md }}
          />
        ) : null}

        <View
          testID="looks-right-card"
          style={[
            styles.card,
            shadows.sm,
            swiftRadius.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              marginTop: spacing.md,
            },
          ]}
        >
          <View style={[styles.hero, { backgroundColor: colors.primaryTint }]}>
            <Pressable
              accessibilityRole="imagebutton"
              accessibilityLabel={t(
                'business.onboarding.firstSale.review.preview',
                'Preview listing'
              )}
              onPress={() => setPreviewOpen(true)}
            >
              {previewImageUri ? (
                <Image
                  source={{ uri: previewImageUri }}
                  style={[
                    styles.heroImage,
                    { backgroundColor: colors.surface },
                  ]}
                />
              ) : (
                <View
                  style={[
                    styles.heroImage,
                    { backgroundColor: colors.surface },
                  ]}
                />
              )}
            </Pressable>
            <View style={styles.heroCopy}>
              <Text
                variant="titleMedium"
                numberOfLines={2}
                style={{
                  color: values.name.trim()
                    ? colors.text.primary
                    : colors.text.secondary,
                  fontFamily: fontFamily.display,
                }}
              >
                {values.name.trim() ||
                  t('business.addItem.looks.nameEmpty', 'Name your product')}
              </Text>
              <Text
                variant="titleMedium"
                style={{
                  color: hasPrice ? colors.primary.main : colors.text.secondary,
                  fontFamily: fontFamily.bold,
                }}
              >
                {hasPrice
                  ? formatMoney(priceNum, currency)
                  : t('business.addItem.looks.priceEmpty', 'Add a price')}
              </Text>
              {aiFilled || sellerKept ? (
                <View
                  testID="looks-right-pill"
                  style={[
                    styles.goldPill,
                    { backgroundColor: colors.accent.tint },
                  ]}
                >
                  <MaterialCommunityIcons
                    name="star-four-points"
                    size={12}
                    color={colors.accent.text}
                  />
                  <Text
                    variant="labelSmall"
                    style={{
                      color: colors.accent.text,
                      marginLeft: 4,
                      fontFamily: fontFamily.semibold,
                    }}
                  >
                    {sellerKept === 'nameAndPrice'
                      ? t(
                          'business.addItem.looks.keptNameAndPrice',
                          'Your name and price kept'
                        )
                      : sellerKept === 'name'
                        ? t('business.addItem.looks.keptName', 'Your name kept')
                        : t(
                            'business.addItem.looks.filledPill',
                            'Filled from your photo'
                          )}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          {draftSuggestions && photoQuality ? (
            <View style={{ paddingHorizontal: spacing.md }}>
              <PhotoQualityWarningCard
                {...photoQuality}
                cleaningIds={draftSuggestions.cleanup?.imageIds}
                view={draftSuggestions.view}
                disabled={busy}
              />
            </View>
          ) : null}

          {draftSuggestions ? (
            <View style={{ paddingHorizontal: spacing.md }}>
              <AddItemDraftSuggestionsCard
                draftSuggestions={draftSuggestions}
                currentTitle={values.name}
                currentDescription={values.description}
                hideReplaceActions
                hideFieldSuggestions
                onReplacePhoto={
                  photoQuality
                    ? (photo) => photoQuality.onRetake(photo as PhotoQualityWarning)
                    : undefined
                }
                replacingPhotoId={photoQuality?.replacingId}
                disabled={busy}
              />
            </View>
          ) : null}

          <View style={{ padding: spacing.md, paddingBottom: spacing.sm }}>
            <ProductTitleInput
              {...keyboard('name')}
              testID="looks-right-name"
              mode="outlined"
              // Long names wrap onto 2–3 lines inside the outline instead of clipping.
              multiline
              scrollEnabled={false}
              contentStyle={styles.nameContent}
              label={t(
                'business.onboarding.firstSale.create.name',
                'Product name'
              )}
              value={values.name}
              onChangeText={(name) =>
                patch({ name: name.replace(/[\r\n]+/g, ' ') })
              }
              style={{ backgroundColor: colors.surface }}
            />
            {nameSuggestion ? (
              <View style={{ marginTop: spacing.sm }}>
                <Chip
                  testID="looks-right-name-suggestion"
                  compact
                  icon="creation"
                  mode="outlined"
                  onPress={onUseNameSuggestion}
                  disabled={busy}
                  style={[
                    styles.suggestionChip,
                    { borderColor: colors.primary.main, backgroundColor: colors.surface },
                  ]}
                  textStyle={{ color: colors.primary.main, fontFamily: fontFamily.semibold }}
                  accessibilityLabel={t(
                    'business.addItem.looks.nameSuggestion',
                    'Suggestion: {{name}}',
                    { name: nameSuggestion }
                  )}
                >
                  {t('business.addItem.looks.nameSuggestion', 'Suggestion: {{name}}', {
                    name: nameSuggestion,
                  })}
                </Chip>
                <Text
                  variant="bodySmall"
                  style={{ color: colors.text.secondary, marginTop: 4 }}
                >
                  {t(
                    'business.addItem.looks.nameSuggestionKept',
                    'Your name is kept unless you tap the suggestion.'
                  )}
                </Text>
              </View>
            ) : null}
            {draftSuggestions && inlineSuggestions?.pendingTitle ? (
              <View
                testID="inline-title-suggestion"
                style={[
                  styles.inlineSuggestionBox,
                  {
                    backgroundColor: colors.primaryHover,
                    borderColor: colors.primary.main + '33',
                    marginTop: spacing.sm,
                    padding: spacing.sm,
                  },
                ]}
              >
                <Text
                  variant="labelSmall"
                  style={{ color: colors.text.secondary }}
                >
                  {t(
                    'business.addItem.draftSuggestions.proposedTitle',
                    'Suggested title'
                  )}
                </Text>
                <Text
                  variant="bodyMedium"
                  style={{ color: colors.text.primary, marginTop: 2 }}
                >
                  {inlineSuggestions.pendingTitle}
                </Text>
                <View style={styles.inlineSuggestionActions}>
                  <Chip
                    testID="inline-title-suggestion-apply"
                    compact
                    icon="check"
                    mode="flat"
                    disabled={busy || draftBusy}
                    onPress={() => void draftSuggestions.applyField('title')}
                    style={{ backgroundColor: colors.primary.main }}
                    textStyle={{
                      color: colors.primary.contrast,
                      fontFamily: fontFamily.semibold,
                    }}
                  >
                    {t('business.addItem.draftSuggestions.apply', 'Apply')}
                  </Chip>
                  <Button
                    testID="inline-title-suggestion-dismiss"
                    mode="text"
                    compact
                    disabled={busy || draftBusy}
                    onPress={() =>
                      void draftSuggestions.dismissSuggestion('title')
                    }
                  >
                    {t('business.addItem.draftSuggestions.dismiss', 'Dismiss')}
                  </Button>
                </View>
              </View>
            ) : null}
            {!sellerKept && confidence?.name === 'low' && values.name.trim() ? (
              <Text
                variant="bodySmall"
                style={{ color: colors.text.secondary, marginTop: 4 }}
              >
                {t(
                  'business.addItem.looks.checkName',
                  'Check the name. We weren’t sure.'
                )}
              </Text>
            ) : null}
            <TextInput
              {...keyboard('price')}
              testID="looks-right-price"
              mode="outlined"
              dense
              label={t('business.onboarding.firstSale.create.price', 'Price')}
              value={values.price}
              onChangeText={(price) => patch({ price })}
              keyboardType="decimal-pad"
              right={<TextInput.Affix text={unit} />}
              style={{ backgroundColor: colors.surface, marginTop: spacing.sm }}
            />
            <BuyerPriceHint
              price={hasPrice ? values.price : ''}
              currency={currency}
              pricingMode={normalizeCommissionPricingMode(location?.commission_pricing_mode)}
              style={{ marginTop: spacing.xs }}
              testID="looks-right-buyer-price"
            />
            {sellerPriceKept ? (
              <View style={[styles.inline, { marginTop: 4 }]}>
                <MaterialCommunityIcons name="check" size={14} color={colors.cta.main} />
                <Text
                  variant="bodySmall"
                  style={{ color: colors.text.secondary, marginLeft: 4 }}
                >
                  {t('business.addItem.looks.priceKept', 'Your price is kept.')}
                </Text>
              </View>
            ) : null}
            {!sellerPriceKept && confidence?.price === 'low' && hasPrice ? (
              <Text
                variant="bodySmall"
                style={{ color: colors.text.secondary, marginTop: 4 }}
              >
                {t(
                  'business.addItem.looks.checkPrice',
                  'Check the price. It’s our best guess.'
                )}
              </Text>
            ) : null}
            {priceHint ? (
              <View style={[styles.hintRow, { marginTop: spacing.xs }]}>
                <Text
                  variant="bodySmall"
                  style={{ color: colors.primary.main }}
                >
                  {priceHint.low === priceHint.high
                    ? t(
                        'business.addItem.looks.similarOne',
                        'Similar in your store: {{price}}',
                        {
                          price: formatMoney(priceHint.low, currency),
                        }
                      )
                    : t(
                        'business.addItem.looks.similarRange',
                        'Similar in your store: {{low}} – {{high}}',
                        {
                          low: formatMoney(priceHint.low, currency),
                          high: formatMoney(priceHint.high, currency),
                        }
                      )}
                </Text>
                {String(priceHint.suggested) !== values.price.trim() ? (
                  <Button
                    compact
                    mode="text"
                    icon="tag-outline"
                    onPress={onUseSuggestedPrice}
                    disabled={busy}
                    style={{ marginLeft: -8 }}
                  >
                    {t('business.addItem.looks.usePrice', 'Use {{price}}', {
                      price: formatMoney(priceHint.suggested, currency),
                    })}
                  </Button>
                ) : null}
              </View>
            ) : null}
          </View>

          {isCookedDish
            ? row(
                'silverware-fork-knife',
                t('business.addItem.looks.menuSection', 'Menu section'),
                menuSectionValue,
                () => setPicker('subCategory'),
                { testID: 'looks-right-menu-section' }
              )
            : row(
                'shape-outline',
                t('business.addItem.looks.category', 'Category'),
                categoryValue,
                () => void openCategoryPicker(),
                {
                  testID: 'looks-right-category',
                  muted: !values.categoryName,
                }
              )}
          {!isCookedDish &&
          categoryAlternates[0] &&
          categoryAlternates[0] !== values.categoryName ? (
            <View
              style={{
                paddingHorizontal: spacing.md,
                paddingBottom: spacing.sm,
              }}
            >
              <Chip
                compact
                icon="swap-horizontal"
                onPress={() =>
                  patch({
                    categoryName: categoryAlternates[0],
                    subCategoryName: '',
                  })
                }
                style={{ alignSelf: 'flex-start' }}
              >
                {t(
                  'business.addItem.looks.categoryAlternate',
                  'Try: {{name}}',
                  {
                    name: categoryAlternates[0],
                  }
                )}
              </Chip>
            </View>
          ) : null}

          {row(
            'package-variant-closed',
            t('business.addItem.looks.stock', 'Stock'),
            t('business.addItem.looks.stockValue', '{{count}} in stock', {
              count: quantity,
            }),
            undefined,
            {
              right: (
                <View style={styles.inline}>
                  <IconButton
                    icon="minus"
                    mode="contained-tonal"
                    size={18}
                    disabled={busy || quantity <= 0}
                    accessibilityLabel={t(
                      'business.addItem.looks.stockLess',
                      'One less'
                    )}
                    onPress={() => setQuantity(quantity - 1)}
                  />
                  <IconButton
                    icon="plus"
                    mode="contained-tonal"
                    size={18}
                    disabled={busy}
                    accessibilityLabel={t(
                      'business.addItem.looks.stockMore',
                      'One more'
                    )}
                    onPress={() => setQuantity(quantity + 1)}
                  />
                </View>
              ),
            }
          )}

          <Menu
            visible={locationMenu}
            onDismiss={() => setLocationMenu(false)}
            anchor={row(
              'map-marker-outline',
              t('business.addItem.looks.location', 'Sold at'),
              locationsLoading && !location
                ? t('common.loading', 'Loading…')
                : location?.name ??
                    t(
                      'business.addItem.looks.locationEmpty',
                      'Select or add a location'
                    ),
              () => setLocationMenu(true),
              { testID: 'looks-right-location', muted: !location }
            )}
          >
            {locations.map((loc) => (
              <Menu.Item
                key={loc.id}
                title={loc.name}
                leadingIcon={loc.id === values.locationId ? 'check' : undefined}
                onPress={() => {
                  patch({ locationId: loc.id });
                  setLocationMenu(false);
                }}
              />
            ))}
            <Menu.Item
              title={t('business.addItem.looks.newLocation', 'New location')}
              leadingIcon="plus"
              onPress={() => {
                setLocationMenu(false);
                onNewLocation();
              }}
            />
          </Menu>

          {row(
            'truck-delivery-outline',
            t('business.addItem.looks.delivery', 'How buyers get it'),
            deliverySummary,
            () => setDeliveryOpen((v) => !v),
            { open: deliveryOpen, testID: 'looks-right-delivery' }
          )}
          {deliveryOpen ? (
            <View
              style={{
                paddingHorizontal: spacing.md,
                paddingBottom: spacing.md,
              }}
            >
              <ItemFulfillmentMethods
                pickupEnabled={values.payAtPickupEnabled}
                shippingEnabled={values.shippingEnabled}
                shippingPrice={values.shippingPrice}
                currency={currency}
                onPickupChange={(payAtPickupEnabled) =>
                  patch({ payAtPickupEnabled })
                }
                onShippingChange={(shippingEnabled) =>
                  patch({ shippingEnabled })
                }
                onShippingPriceChange={(shippingPrice) =>
                  patch({ shippingPrice })
                }
              />
            </View>
          ) : null}

          {row(
            'tune-variant',
            t('business.addItem.looks.more', 'More details'),
            morePreview.text,
            () => setMoreOpen((v) => !v),
            {
              open: moreOpen,
              testID: 'looks-right-more',
              muted: morePreview.isPlaceholder,
            }
          )}
          {!moreOpen &&
          draftSuggestions &&
          inlineSuggestions?.pendingDescription ? (
            <View
              testID="inline-description-suggestion"
              style={[
                styles.inlineSuggestionBox,
                {
                  backgroundColor: colors.primaryHover,
                  borderColor: colors.primary.main + '33',
                  marginHorizontal: spacing.md,
                  marginBottom: spacing.md,
                  padding: spacing.sm,
                },
              ]}
            >
              <Text
                variant="labelSmall"
                style={{ color: colors.text.secondary }}
              >
                {t(
                  'business.addItem.draftSuggestions.proposedDescription',
                  'Suggested description'
                )}
              </Text>
              <Text
                variant="bodySmall"
                numberOfLines={3}
                style={{ color: colors.text.primary, marginTop: 2 }}
              >
                {inlineSuggestions.pendingDescription}
              </Text>
              <View style={styles.inlineSuggestionActions}>
                <Chip
                  testID="inline-description-suggestion-apply"
                  compact
                  icon="check"
                  mode="flat"
                  disabled={busy || draftBusy}
                  onPress={() =>
                    void draftSuggestions.applyField('description')
                  }
                  style={{ backgroundColor: colors.primary.main }}
                  textStyle={{
                    color: colors.primary.contrast,
                    fontFamily: fontFamily.semibold,
                  }}
                >
                  {t('business.addItem.draftSuggestions.apply', 'Apply')}
                </Chip>
                <Button
                  testID="inline-description-suggestion-dismiss"
                  mode="text"
                  compact
                  disabled={busy || draftBusy}
                  onPress={() =>
                    void draftSuggestions.dismissSuggestion('description')
                  }
                >
                  {t('business.addItem.draftSuggestions.dismiss', 'Dismiss')}
                </Button>
              </View>
            </View>
          ) : null}
          {moreOpen ? (
            <View
              style={{
                paddingHorizontal: spacing.md,
                paddingBottom: spacing.md,
                gap: spacing.sm,
              }}
            >
              <TextInput
                {...keyboard('brand')}
                mode="outlined"
                dense
                label={t('business.onboarding.firstSale.create.brand', 'Brand')}
                value={values.brandName}
                onChangeText={(brandName) => patch({ brandName })}
                style={{ backgroundColor: colors.surface }}
              />
              <TextInput
                {...keyboard('description')}
                mode="outlined"
                multiline
                numberOfLines={3}
                label={t(
                  'business.onboarding.firstSale.create.description',
                  'Description'
                )}
                value={values.description}
                onChangeText={(description) => patch({ description })}
                style={{ backgroundColor: colors.surface }}
              />
              {draftSuggestions && inlineSuggestions?.pendingDescription ? (
                <View
                  testID="inline-description-suggestion"
                  style={[
                    styles.inlineSuggestionBox,
                    {
                      backgroundColor: colors.primaryHover,
                      borderColor: colors.primary.main + '33',
                      padding: spacing.sm,
                    },
                  ]}
                >
                  <Text
                    variant="labelSmall"
                    style={{ color: colors.text.secondary }}
                  >
                    {t(
                      'business.addItem.draftSuggestions.proposedDescription',
                      'Suggested description'
                    )}
                  </Text>
                  <Text
                    variant="bodySmall"
                    style={{ color: colors.text.primary, marginTop: 2 }}
                  >
                    {inlineSuggestions.pendingDescription}
                  </Text>
                  <View style={styles.inlineSuggestionActions}>
                    <Chip
                      testID="inline-description-suggestion-apply"
                      compact
                      icon="check"
                      mode="flat"
                      disabled={busy || draftBusy}
                      onPress={() =>
                        void draftSuggestions.applyField('description')
                      }
                      style={{ backgroundColor: colors.primary.main }}
                      textStyle={{
                        color: colors.primary.contrast,
                        fontFamily: fontFamily.semibold,
                      }}
                    >
                      {t('business.addItem.draftSuggestions.apply', 'Apply')}
                    </Chip>
                    <Button
                      testID="inline-description-suggestion-dismiss"
                      mode="text"
                      compact
                      disabled={busy || draftBusy}
                      onPress={() =>
                        void draftSuggestions.dismissSuggestion('description')
                      }
                    >
                      {t(
                        'business.addItem.draftSuggestions.dismiss',
                        'Dismiss'
                      )}
                    </Button>
                  </View>
                </View>
              ) : null}
              <View style={styles.switchRow}>
                <Text
                  variant="bodyMedium"
                  style={[styles.switchLabel, { color: colors.text.primary }]}
                >
                  {t(
                    'business.onboarding.firstSale.review.isUsed',
                    'This item is used'
                  )}
                </Text>
                <Switch
                  value={values.isUsed}
                  onValueChange={(isUsed) => patch({ isUsed })}
                  color={colors.primary.main}
                />
              </View>
              {!isFoodItem ? (
                <>
                  <View style={styles.switchRow}>
                    <View style={styles.switchLabel}>
                      <Text
                        variant="bodyMedium"
                        style={{ color: colors.text.primary }}
                      >
                        {t(
                          'business.items.initialDepositEnabled',
                          'Require an initial deposit'
                        )}
                      </Text>
                      <Text
                        variant="bodySmall"
                        style={{ color: colors.text.secondary }}
                      >
                        {t(
                          'business.items.initialDepositHelp',
                          'Buyers who pay at delivery or pickup with mobile money pay this percent of the item price now. You can set 1 to 25.'
                        )}
                      </Text>
                    </View>
                    <Switch
                      value={values.initialDepositEnabled}
                      onValueChange={(on) =>
                        patch({
                          initialDepositEnabled: on,
                          initialDepositPercent: on
                            ? values.initialDepositPercent
                            : '',
                        })
                      }
                      color={colors.primary.main}
                    />
                  </View>
                  {values.initialDepositEnabled ? (
                    <TextInput
                      {...keyboard('deposit')}
                      mode="outlined"
                      dense
                      label={t(
                        'business.items.initialDepositPercent',
                        'Deposit percent'
                      )}
                      value={values.initialDepositPercent}
                      onChangeText={(v) =>
                        patch({
                          initialDepositPercent: v.replace(/[^0-9]/g, ''),
                        })
                      }
                      keyboardType="number-pad"
                      right={<TextInput.Affix text="%" />}
                      style={{ backgroundColor: colors.surface }}
                    />
                  ) : null}
                </>
              ) : null}
            </View>
          ) : null}
        </View>

        <ListingPreviewSheet
          visible={previewOpen}
          onDismiss={() => setPreviewOpen(false)}
          model={{
            title: values.name,
            imageUri: previewImageUri,
            priceLine: hasPrice ? formatMoney(priceNum, currency) : null,
            locationLine: location?.name ?? null,
            metaLines: [],
          }}
        />

        <ItemFormOptionDialog
          visible={picker === 'category'}
          title={t('business.onboarding.firstSale.create.category', 'Category')}
          options={categoryOptions}
          selectedId={values.categoryName || null}
          allowClear={false}
          onDismiss={() => setPicker(null)}
          onSelect={pickCategory}
          onCreateNew={(name) => {
            patch({ categoryName: name, subCategoryName: '' });
            setPicker(null);
          }}
        />
        <ItemFormOptionDialog
          visible={picker === 'subCategory'}
          title={
            isCookedDish
              ? t('business.addItem.looks.menuSection', 'Menu section')
              : t('business.onboarding.firstSale.create.subCategory', 'Subcategory')
          }
          options={subCategoryOptions}
          selectedId={
            (isCookedDish
              ? cookedDishSubcategory(values.subCategoryName)
              : values.subCategoryName) || null
          }
          allowClear={false}
          onDismiss={() => setPicker(null)}
          onSelect={(name) => {
            patch(
              isCookedDish
                ? { categoryName: FOOD_CATEGORY_NAME, subCategoryName: name }
                : { subCategoryName: name }
            );
            setPicker(null);
          }}
          onCreateNew={
            isCookedDish
              ? undefined
              : (name) => {
                  patch({ subCategoryName: name });
                  setPicker(null);
                }
          }
        />
      </KeyboardAwareScrollView>
      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.divider,
            padding: spacing.md,
            paddingBottom: Math.max(insets.bottom, spacing.sm),
          },
        ]}
      >
        <Button
          testID="looks-right-publish"
          mode="contained"
          icon="check"
          loading={busy}
          disabled={busy || isProductTitleBlocked(values.name)}
          onPress={onPublish}
          style={swiftRadius.button}
          contentStyle={styles.btn}
        >
          {t('business.addItem.looks.publish', 'Publish')}
        </Button>
        <Button
          mode="text"
          disabled={busy || isProductTitleBlocked(values.name)}
          onPress={onSaveForLater}
          style={{ marginTop: 2 }}
        >
          {t(
            'business.onboarding.firstSale.review.finishLater',
            'Finish later'
          )}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inline: { flexDirection: 'row', alignItems: 'center' },
  card: { borderWidth: 1, overflow: 'hidden' },
  hero: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 },
  heroImage: { width: 76, height: 76, borderRadius: 14, resizeMode: 'cover' },
  heroCopy: { flex: 1, minWidth: 0, gap: 2 },
  goldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 4,
  },
  hintRow: { alignItems: 'flex-start' },
  suggestionChip: { alignSelf: 'flex-start', borderWidth: 1.5, borderRadius: 999 },
  inlineSuggestionBox: { borderWidth: 1, borderRadius: 10 },
  inlineSuggestionActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCopy: { flex: 1, minWidth: 0 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchLabel: { flex: 1, minWidth: 0 },
  btn: { minHeight: 52 },
  nameContent: { paddingTop: 10, paddingBottom: 10 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth },
});
