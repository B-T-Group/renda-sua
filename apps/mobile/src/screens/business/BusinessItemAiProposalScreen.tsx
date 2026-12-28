import { BuyerPriceHint } from '../../components/business/BuyerPriceHint';
import { useLocationCommissionPricingMode } from '../../hooks/business/useLocationCommissionPricingMode';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ActivityIndicator,
  Button,
  Icon,
  Snackbar,
  Switch,
  Text,
  TextInput,
} from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import type { BusinessRootStackParamList } from '../../navigation/types';
import {
  acceptBusinessItemAiProposal,
  declineBusinessItemAiProposal,
  fetchBusinessItemAiProposal,
} from '../../services/adminItemsApi';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { businessApi } from '../../services/businessApi';
import { proposalChangeCount } from '../../utils/reviewQueue';
import { isDifferentSuggestion } from '../../utils/aiSuggestionText';
import { PRODUCT_TITLE_MAX_LENGTH } from '@/utils/productTitle';
import type { BusinessItemAiProposalPayload } from '../../types/adminItems';
import {
  priceCurrencyLabel,
  priceToInput,
  resolvePriceChoice,
} from '../../utils/aiProposalPrice';
import { formatSearchMoney } from '../../utils/rentals/rentalRequestDisplay';
import { ProductTitleInput } from '@/components/common/ProductTitleInput';
import { isProductTitleBlocked } from '@/utils/productTitle';

type Route = RouteProp<BusinessRootStackParamList, 'BusinessItemAiProposal'>;
type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

export default function BusinessItemAiProposalScreen() {
  const { t, i18n } = useTranslation();
  const pricingMode = useLocationCommissionPricingMode();
  const { colors, spacing, typography, borderRadius, shadows } = useTheme();
  const route = useRoute<Route>();
  const navigation = useNavigation<Nav>();
  const itemId = route.params.itemId;

  const [data, setData] = useState<BusinessItemAiProposalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [applyTitle, setApplyTitle] = useState(false);
  const [applyDescription, setApplyDescription] = useState(false);
  const [priceText, setPriceText] = useState('');
  const [snack, setSnack] = useState<string | null>(null);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupRequested, setCleanupRequested] = useState(false);
  const [cleanupJobOpen, setCleanupJobOpen] = useState(false);
  const [waitingOnPhotos, setWaitingOnPhotos] = useState(false);
  const draftKey = `rendasua:proposal-draft:${itemId}`;

  const original = data?.item;
  const proposal = data?.proposal;
  // Older stored proposals can carry a "suggested" title/description identical
  // to the current copy; never offer those as a change.
  const hasTitleSuggestion = isDifferentSuggestion(
    proposal?.proposed_title,
    original?.name
  );
  const hasDescriptionSuggestion = isDifferentSuggestion(
    proposal?.proposed_description,
    original?.description
  );
  const priceReview = proposal?.price_review;
  const showPrice = !!priceReview?.flagged && !!original;
  const currencyCode = original?.currency || 'XAF';
  const money = (amount: number) =>
    formatSearchMoney(amount, currencyCode, i18n.language || 'en');
  const currentPrice = original?.price;
  const priceChoice = showPrice
    ? resolvePriceChoice(priceText, currentPrice)
    : ({ kind: 'keep' } as const);
  const changeCount = proposalChangeCount({
    applyTitle,
    hasTitle: hasTitleSuggestion,
    applyDescription,
    hasDescription: hasDescriptionSuggestion,
    priceChanged: priceChoice.kind === 'change',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, openRes, draftRaw] = await Promise.all([
        fetchBusinessItemAiProposal(itemId),
        businessApi.aiImageCleanup.getOpenForItem(itemId).catch(() => null),
        AsyncStorage.getItem(draftKey).catch(() => null),
      ]);
      const draft = parseDraft(draftRaw);
      setData(res);
      setTitle(
        (draft?.title ?? res.proposal?.proposed_title ?? res.item?.name ?? '').slice(
          0,
          PRODUCT_TITLE_MAX_LENGTH
        )
      );
      setDescription(
        draft?.description ??
          res.proposal?.proposed_description ??
          res.item?.description ??
          ''
      );
      // A stored suggestion identical to the current copy is not a change.
      setApplyTitle(
        isDifferentSuggestion(res.proposal?.proposed_title, res.item?.name)
      );
      setApplyDescription(
        isDifferentSuggestion(
          res.proposal?.proposed_description,
          res.item?.description
        )
      );
      setPriceText(draft?.price ?? priceToInput(res.item?.price));
      setCleanupJobOpen(!!openRes?.data?.open);
      setWaitingOnPhotos(!!openRes?.data?.waiting_on_photo_review);
      if (openRes?.data?.open) {
        setCleanupRequested(true);
      }
    } catch (e: unknown) {
      setSnack(e instanceof Error ? e.message : 'Failed to load proposal');
    } finally {
      setLoading(false);
    }
  }, [itemId, draftKey]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep what the business typed if they leave and come back later.
  useEffect(() => {
    if (loading || !data) return;
    const handle = setTimeout(() => {
      void AsyncStorage.setItem(
        draftKey,
        JSON.stringify({ title, description, price: priceText })
      ).catch(() => undefined);
    }, 400);
    return () => clearTimeout(handle);
  }, [title, description, priceText, loading, data, draftKey]);

  const clearDraft = () => AsyncStorage.removeItem(draftKey).catch(() => undefined);

  const onAccept = async (asIs: boolean) => {
    setBusy(true);
    try {
      const edits = asIs
        ? { applyTitle: false, applyDescription: false }
        : {
            applyTitle,
            applyDescription,
            ...(applyTitle ? { title: title.trim() } : {}),
            ...(applyDescription ? { description: description.trim() } : {}),
            ...(priceChoice.kind === 'change'
              ? { applyPrice: true, price: priceChoice.price }
              : {}),
          };
      const ok = await acceptBusinessItemAiProposal(itemId, edits);
      if (!ok) throw new Error('Accept failed');
      await clearDraft();
      const alreadyApproved = data?.item?.moderation_status === 'approved';
      setSnack(
        alreadyApproved
          ? asIs
            ? t(
                'business.items.aiProposal.dismissOptionalSuccess',
                'Suggestions dismissed. Your item remains live.'
              )
            : t(
                'business.items.aiProposal.acceptOptionalSuccess',
                'Suggestions applied to your live item.'
              )
          : asIs
            ? t(
                'business.items.aiProposal.publishAsIsSuccess',
                'Published without changes'
              )
            : t('business.items.aiProposal.acceptSuccess', 'Proposal accepted')
      );
      navigation.goBack();
    } catch (e: unknown) {
      setSnack(e instanceof Error ? e.message : 'Accept failed');
    } finally {
      setBusy(false);
    }
  };

  const onDecline = async () => {
    setBusy(true);
    try {
      const ok = await declineBusinessItemAiProposal(itemId);
      if (!ok) throw new Error('Decline failed');
      await clearDraft();
      const alreadyApproved = data?.item?.moderation_status === 'approved';
      setSnack(
        alreadyApproved
          ? t(
              'business.items.aiProposal.dismissOptionalSuccess',
              'Suggestions dismissed. Your item remains live.'
            )
          : t(
              'business.items.aiProposal.declineSuccess',
              'Proposal declined; re-reviewing'
            )
      );
      navigation.goBack();
    } catch (e: unknown) {
      setSnack(e instanceof Error ? e.message : 'Decline failed');
    } finally {
      setBusy(false);
    }
  };

  const onRequestCleanup = async () => {
    setCleanupBusy(true);
    try {
      await businessApi.aiImageCleanup.request(itemId);
      setCleanupRequested(true);
      setCleanupJobOpen(true);
      setSnack(
        t(
          'business.images.asyncCleanup.started',
          'AI cleanup started — we’ll notify you when ready.'
        )
      );
    } catch (e: unknown) {
      setSnack(
        e instanceof Error
          ? e.message
          : t('business.images.asyncCleanup.startFailed', 'Could not start AI cleanup')
      );
    } finally {
      setCleanupBusy(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <ActivityIndicator />
      </View>
    );
  }

  const isApproved = original?.moderation_status === 'approved';
  const canAct =
    !!original &&
    (original.moderation_status === 'proposal_pending' || isApproved) &&
    !!proposal;

  if (!canAct) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.pageBackground }}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xl }}
      >
        <Text style={[typography.h6, { color: colors.text.primary }]}>
          {t('business.items.aiProposal.title', 'Review AI suggestions')}
        </Text>
        <View
          style={[
            styles.card,
            shadows.sm,
            {
              borderColor: colors.divider,
              backgroundColor: colors.surface,
              borderRadius: borderRadius.md,
              marginTop: spacing.md,
              padding: spacing.md,
            },
          ]}
        >
          <Text style={{ color: colors.text.secondary }}>
            {t(
              'business.items.aiProposal.notAvailable',
              'No AI proposal is waiting for this item.'
            )}
          </Text>
        </View>
        <Snackbar
          visible={!!snack}
          onDismiss={() => setSnack(null)}
          duration={4000}
        >
          {snack}
        </Snackbar>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.pageBackground }}
      contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xl }}
    >
      <Text style={[typography.h6, { color: colors.text.primary }]}>
        {t('business.items.aiProposal.title', 'Review AI suggestions')}
      </Text>
      {waitingOnPhotos ? (
        <View style={styles.waitingChip} testID="proposal-waiting-chip">
          <Icon source="image-search-outline" size={16} color="#7A5200" />
          <Text style={styles.waitingText}>
            {t('business.reviewQueue.waitingChip', 'Waiting for your photo review')}
          </Text>
        </View>
      ) : null}
      {isApproved && proposal ? (
        <View
          testID="proposal-approved-live-banner"
          style={{
            marginTop: spacing.sm,
            padding: spacing.sm,
            borderRadius: borderRadius.md,
            backgroundColor: '#E6F4EA',
          }}
        >
          <Text style={{ color: '#137333', fontWeight: '600' }}>
            {t(
              'business.items.aiProposal.approvedLiveBanner',
              'Your item is approved and live. These AI suggestions are optional — accept any you want or reject them.'
            )}
          </Text>
        </View>
      ) : null}
      {proposal?.decision_reason ? (
        <Text style={{ color: colors.text.secondary, marginTop: spacing.sm }}>
          {proposal.decision_reason}
        </Text>
      ) : null}

      {showPrice ? (
        <View
          style={[
            styles.card,
            shadows.sm,
            {
              borderColor: colors.warning.main,
              backgroundColor: colors.surface,
              borderRadius: borderRadius.md,
              marginTop: spacing.md,
              padding: spacing.md,
            },
          ]}
        >
          <View style={styles.cleanupHeader}>
            <Icon source="alert-circle-outline" size={20} color={colors.warning.main} />
            <Text style={[typography.subtitle2, { color: colors.text.primary }]}>
              {t('business.items.aiProposal.priceTitle', 'Price')}
            </Text>
          </View>
          <Text style={{ color: colors.text.primary, marginTop: spacing.sm }}>
            {t('business.items.aiProposal.priceCurrent', 'Current price: {{price}}', {
              price:
                currentPrice != null ? money(Number(currentPrice)) : '—',
            })}
          </Text>
          <Text style={{ color: colors.text.secondary, marginTop: spacing.xs }}>
            {priceReview?.message ||
              t(
                'business.items.aiProposal.priceConcern',
                'The AI thinks this price may be wrong.'
              )}
          </Text>
          {priceReview?.suggested_price != null ? (
            <View style={[styles.toggleRow, { marginTop: spacing.md }]}>
              <Text style={{ color: colors.text.primary, flex: 1 }}>
                {t('business.items.aiProposal.priceSuggested', 'AI suggests {{price}}', {
                  price: money(priceReview.suggested_price),
                })}
              </Text>
              <Button
                mode="outlined"
                compact
                disabled={busy}
                onPress={() => setPriceText(priceToInput(priceReview.suggested_price))}
              >
                {t('business.items.aiProposal.priceUseSuggested', 'Use {{price}}', {
                  price: money(priceReview.suggested_price),
                })}
              </Button>
            </View>
          ) : null}
          <TextInput
            mode="outlined"
            keyboardType="decimal-pad"
            label={t('business.items.aiProposal.priceYours', 'Your price')}
            value={priceText}
            onChangeText={setPriceText}
            disabled={busy}
            error={priceChoice.kind === 'invalid'}
            right={<TextInput.Affix text={priceCurrencyLabel(currencyCode)} />}
            style={{ marginTop: spacing.sm }}
          />
          <Text
            style={[
              typography.caption,
              {
                color:
                  priceChoice.kind === 'invalid'
                    ? colors.error.main
                    : colors.text.secondary,
                marginTop: spacing.xs,
              },
            ]}
          >
            {priceChoice.kind === 'invalid'
              ? t('business.items.aiProposal.priceInvalid', 'Enter a price above 0.')
              : priceChoice.kind === 'change'
                ? t(
                    'business.items.aiProposal.priceWillChange',
                    'Your price will change to {{price}}.',
                    { price: money(priceChoice.price) }
                  )
                : t(
                    'business.items.aiProposal.priceKeep',
                    'Leave it as is to keep your current price.'
                  )}
          </Text>
          <BuyerPriceHint
            price={priceText.trim() ? priceText : priceToInput(currentPrice)}
            currency={currencyCode}
            pricingMode={pricingMode}
            style={{ marginTop: spacing.sm }}
            testID="ai-proposal-buyer-price"
          />
        </View>
      ) : null}

      <View
        style={[
          styles.card,
          shadows.sm,
          {
            borderColor: colors.divider,
            backgroundColor: colors.surface,
            borderRadius: borderRadius.md,
            marginTop: spacing.md,
            padding: spacing.md,
          },
        ]}
      >
        <Text style={{ color: colors.text.secondary, marginBottom: 4 }}>
          {t('business.items.aiProposal.currentTitle', 'Current title')}
        </Text>
        <Text style={{ color: colors.text.primary }}>{original?.name}</Text>
        {hasTitleSuggestion ? (
          <>
            <View style={[styles.toggleRow, { marginTop: spacing.md }]}>
              <Text style={{ color: colors.text.primary, flex: 1 }}>
                {t('business.items.aiProposal.applyTitle', 'Use AI suggested title')}
              </Text>
              <Switch
                value={applyTitle}
                onValueChange={setApplyTitle}
                disabled={busy}
              />
            </View>
            <ProductTitleInput
              mode="outlined"
              label={t('business.items.aiProposal.suggestedTitle', 'Suggested title')}
              value={title}
              onChangeText={setTitle}
              disabled={busy || !applyTitle}
              style={{ marginTop: spacing.sm }}
            />
          </>
        ) : null}
        <Text style={{ color: colors.text.secondary, marginTop: spacing.md }}>
          {t('business.items.aiProposal.currentDescription', 'Current description')}
        </Text>
        <Text style={{ color: colors.text.primary }}>
          {original?.description || '—'}
        </Text>
        {hasDescriptionSuggestion ? (
          <>
            <View style={[styles.toggleRow, { marginTop: spacing.md }]}>
              <Text style={{ color: colors.text.primary, flex: 1 }}>
                {t(
                  'business.items.aiProposal.applyDescription',
                  'Use AI suggested description'
                )}
              </Text>
              <Switch
                value={applyDescription}
                onValueChange={setApplyDescription}
                disabled={busy}
              />
            </View>
            <TextInput
              mode="outlined"
              multiline
              numberOfLines={5}
              label={t(
                'business.items.aiProposal.suggestedDescription',
                'Suggested description'
              )}
              value={description}
              onChangeText={setDescription}
              disabled={busy || !applyDescription}
              style={{ marginTop: spacing.sm }}
            />
          </>
        ) : null}
      </View>

      {!cleanupJobOpen && !cleanupRequested ? (
        <View
          style={[
            styles.card,
            shadows.sm,
            {
              borderColor: colors.divider,
              backgroundColor: colors.surface,
              borderRadius: borderRadius.md,
              marginTop: spacing.md,
              padding: spacing.md,
            },
          ]}
        >
          <View style={styles.cleanupHeader}>
            <Icon source="auto-fix" size={20} color={colors.primary.main} />
            <Text style={[typography.subtitle2, { color: colors.text.primary }]}>
              {t('business.items.aiProposal.cleanupTitle', 'Want cleaner photos?')}
            </Text>
          </View>
          <Text style={{ color: colors.text.secondary, marginTop: spacing.xs }}>
            {t(
              'business.items.aiProposal.cleanupHint',
              'Optionally run AI photo cleanup in the background (1 AI token per photo). You review before & after — nothing changes without your approval.'
            )}
          </Text>
          <Button
            mode="outlined"
            icon="auto-fix"
            loading={cleanupBusy}
            disabled={busy || cleanupBusy}
            style={{ marginTop: spacing.sm }}
            onPress={() => void onRequestCleanup()}
          >
            {t('business.items.aiProposal.cleanupCta', 'Clean up photos with AI')}
          </Button>
        </View>
      ) : null}

      <Button
        mode="contained"
        disabled={
          busy ||
          priceChoice.kind === 'invalid' ||
          (applyTitle && isProductTitleBlocked(title))
        }
        loading={busy}
        style={{ marginTop: spacing.lg }}
        onPress={() => void onAccept(changeCount === 0)}
      >
        {isApproved
          ? changeCount > 0
            ? t('business.items.aiProposal.acceptOptional', 'Accept {{count}} suggestions', {
                count: changeCount,
              })
            : t('business.items.aiProposal.keepAsIs', 'Keep as is')
          : changeCount > 0
            ? t('business.reviewQueue.publishWithChanges', 'Publish with {{count}} changes', {
                count: changeCount,
              })
            : t('business.items.aiProposal.publishAsIs', 'Publish without changes')}
      </Button>
      <Button
        mode={isApproved ? 'outlined' : 'text'}
        disabled={busy}
        textColor={isApproved ? undefined : colors.text.secondary}
        style={{ marginTop: spacing.sm }}
        onPress={() => void onDecline()}
      >
        {isApproved
          ? t('business.items.aiProposal.rejectOptional', 'Reject suggestions')
          : t('business.reviewQueue.askNewSuggestion', 'Ask for a new suggestion')}
      </Button>
      <Text
        style={[
          typography.caption,
          { color: colors.text.secondary, marginTop: spacing.sm },
        ]}
      >
        {isApproved
          ? t(
              'business.items.aiProposal.optionalActionsHint',
              'Rejecting dismisses these optional suggestions. Your item stays approved and live.'
            )
          : t(
              'business.items.aiProposal.actionsHint',
              'Declining sends your item back for another AI review.'
            )}
      </Text>

      <Snackbar visible={!!snack} onDismiss={() => setSnack(null)} duration={4000}>
        {snack}
      </Snackbar>
    </ScrollView>
  );
}

function parseDraft(
  raw: string | null
): { title?: string; description?: string; price?: string } | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

const styles = StyleSheet.create({
  waitingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#FBEFD0',
  },
  waitingText: { color: '#7A5200', fontSize: 12.5, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: 1 },
  toggleRow: { flexDirection: 'row', alignItems: 'center' },
  cleanupHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
