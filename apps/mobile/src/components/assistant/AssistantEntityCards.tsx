import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/common/AppText';
import { useTheme } from '@/contexts/ThemeContext';
import { config } from '@/config';
import { spacing } from '@/theme/spacing';
import type {
  AssistantListMeta,
  AssistantResultCard,
  AssistantUserCardDetails,
} from '@/utils/assistantResultCards';

const ACTION_KEYS = {
  item: ['assistant.card.viewItem', 'View item'],
  order: ['assistant.card.viewOrder', 'View order'],
  rental: ['assistant.card.viewRental', 'View rental'],
  store: ['assistant.card.viewStore', 'View restaurant'],
  sign_in: ['assistant.card.signIn', 'Sign in'],
  user: ['assistant.card.openProfile', 'Open profile'],
} as const;

function cardTitle(card: AssistantResultCard, signInTitle: string): string {
  if (card.kind === 'sign_in') return signInTitle;
  return card.title || '';
}

export function AssistantEntityCards({
  cards,
  onOpen,
  onReorder,
  listMeta,
}: {
  cards: AssistantResultCard[];
  onOpen: (card: AssistantResultCard) => void;
  onReorder?: (href: string) => void;
  listMeta?: AssistantListMeta;
}) {
  if (!cards.length) return null;
  const userCards = cards.filter((card) => card.kind === 'user');
  const otherCards = cards.filter((card) => card.kind !== 'user');
  return (
    <View style={styles.list}>
      {otherCards.map((card) => (
        <ResultCard key={`${card.kind}:${card.id}`} card={card} onOpen={onOpen} onReorder={onReorder} />
      ))}
      {userCards.map((card) => (
        <UserIdentityCard key={`${card.kind}:${card.id}`} card={card} onOpen={onOpen} />
      ))}
      {listMeta && userCards.length ? <ListMetaFooter meta={listMeta} /> : null}
    </View>
  );
}

function ResultCard({
  card,
  onOpen,
  onReorder,
}: {
  card: AssistantResultCard;
  onOpen: (card: AssistantResultCard) => void;
  onReorder?: (href: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const title = cardTitle(card, t('assistant.card.signInTitle', 'Sign in to see your account'));
  const action = ACTION_KEYS[card.kind];
  const label = t(action[0], action[1]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onOpen(card)}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      {card.kind !== 'sign_in' ? <CardImage url={card.imageUrl} /> : null}
      <View style={styles.body}>
        <AppText role="body" color={colors.text.primary} numberOfLines={2} style={styles.title}>{title}</AppText>
        {card.priceLabel ? <AppText role="bodySmall" color={colors.text.secondary}>{card.priceLabel}</AppText> : null}
        <CardActions card={card} label={label} onReorder={onReorder} />
      </View>
    </Pressable>
  );
}

function UserIdentityCard({
  card,
  onOpen,
}: {
  card: AssistantResultCard;
  onOpen: (card: AssistantResultCard) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const title = card.title || '';
  const label = t(ACTION_KEYS.user[0], ACTION_KEYS.user[1]);
  const user = card.user;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onOpen(card)}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      <View style={[styles.avatar, { backgroundColor: colors.primaryTint }]}>
        <AppText role="bodySmall" color={colors.text.secondary} style={styles.title}>
          {initialsFrom(title)}
        </AppText>
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <AppText role="body" color={colors.text.primary} numberOfLines={1} style={styles.title}>
            {title}
          </AppText>
          {user ? <TypePill accountType={user.accountType} /> : null}
          {user?.verified ? (
            <View style={[styles.pill, { borderColor: colors.divider }]}>
              <AppText role="caption" color={colors.text.secondary}>
                {t('assistant.card.verified', 'Verified')}
              </AppText>
            </View>
          ) : null}
        </View>
        {user?.email ? (
          <AppText role="bodySmall" color={colors.text.secondary} numberOfLines={1}>
            {user.email}
          </AppText>
        ) : null}
        {user?.phone ? (
          <AppText role="bodySmall" color={colors.text.secondary} numberOfLines={1}>
            {user.phone}
          </AppText>
        ) : null}
        <AppText role="bodySmall" color={colors.primary.main} style={styles.actionLabel}>
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

function TypePill({ accountType }: { accountType: AssistantUserCardDetails['accountType'] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const label =
    accountType === 'client'
      ? t('assistant.card.accountType.client', 'Client')
      : accountType === 'agent'
        ? t('assistant.card.accountType.agent', 'Agent')
        : t('assistant.card.accountType.business', 'Business');
  return (
    <View style={[styles.pill, { borderColor: colors.divider }]}>
      <AppText role="caption" color={colors.text.secondary}>
        {label}
      </AppText>
    </View>
  );
}

function ListMetaFooter({ meta }: { meta: AssistantListMeta }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const remaining = Math.max(0, meta.total - (meta.page - 1) * meta.limit);
  const shown = Math.min(meta.limit, remaining);
  return (
    <View style={styles.footer}>
      <AppText role="caption" color={colors.text.secondary}>
        {t('assistant.card.showingOf', 'Showing {{shown}} of {{total}}', {
          shown,
          total: meta.total,
        })}
      </AppText>
      {meta.hasMore ? (
        <AppText role="caption" color={colors.text.secondary}>
          {t(
            'assistant.card.askNextPage',
            'Ask for “next page” or “show more” to see older accounts.'
          )}
        </AppText>
      ) : null}
    </View>
  );
}

function CardActions({
  card,
  label,
  onReorder,
}: {
  card: AssistantResultCard;
  label: string;
  onReorder?: (href: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.actions}>
      <AppText role="bodySmall" color={colors.primary.main} style={styles.actionLabel}>{label}</AppText>
      {card.secondaryHref && onReorder ? (
        <ReorderLink label={t('assistant.card.reorder', 'Reorder')} href={card.secondaryHref} onReorder={onReorder} />
      ) : null}
    </View>
  );
}

function ReorderLink({
  label,
  href,
  onReorder,
}: {
  label: string;
  href: string;
  onReorder: (href: string) => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={() => onReorder(href)}>
      <AppText role="bodySmall" color={colors.text.secondary} style={styles.actionLabel}>{label}</AppText>
    </Pressable>
  );
}

function CardImage({ url }: { url?: string | null }) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return <View style={[styles.image, { backgroundColor: colors.primaryTint }]} />;
  }
  return (
    <Image source={{ uri: url }} style={styles.image} resizeMode="cover" onError={() => setFailed(true)} />
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xs, marginTop: spacing.sm, width: '100%', alignSelf: 'stretch' },
  card: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 20,
  },
  image: { width: 64, height: 64, borderRadius: 16 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontWeight: '600' },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  pill: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  actionLabel: { fontWeight: '600' },
  footer: { gap: 2, paddingTop: 4 },
});

function initialsFrom(title: string): string {
  const parts = title.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

function webOrigin(apiUrl: string): string {
  return apiUrl.includes('localhost') || apiUrl.includes('dev.api')
    ? 'https://dev-app.rendasua.com'
    : 'https://app.rendasua.com';
}

export function openAssistantCard(
  navigation: { navigate: (name: string, params?: object) => void },
  card: AssistantResultCard,
  persona: string | null
): void {
  if (card.kind === 'sign_in') {
    navigation.navigate('GuestTabs', { screen: 'GuestAuth', params: { screen: 'Login' } });
    return;
  }
  if (card.kind === 'user' && card.href) {
    void Linking.openURL(`${webOrigin(config.apiUrl)}${card.href}`);
    return;
  }
  const href = card.href || '';
  const item = href.match(/^\/items\/([^/?]+)/);
  if (item) {
    navigation.navigate('InventoryItemDetail', { inventoryItemId: item[1] });
    return;
  }
  const booking = href.match(/^\/rentals\/bookings\/([^/?]+)/);
  if (booking) {
    navigation.navigate('RentalBookingDetail', { bookingId: booking[1] });
    return;
  }
  const rental = href.match(/^\/rentals\/([^/?]+)/);
  if (rental && rental[1] !== 'bookings') {
    const params = new URLSearchParams(href.split('?')[1] || '');
    navigation.navigate('RentalListingDetail', {
      listingId: card.rental?.listingId || rental[1],
      startDate: params.get('start_date') || card.rental?.startDate,
      endDate: params.get('end_date') || card.rental?.endDate,
      openRequest: params.get('openRequest') === '1',
    });
    return;
  }
  if (href.startsWith('/business/rentals')) {
    navigation.navigate('BusinessRentalsStudio');
    return;
  }
  const store = href.match(/^\/store\/([^/?]+)/);
  if (store) {
    navigation.navigate('StoreDetail', { businessId: store[1], foodOnly: href.includes('menu=food') });
    return;
  }
  const order = href.match(/^\/orders\/([^/?]+)/);
  if (!order || order[1] === undefined) return;
  openOrder(navigation, order[1], persona);
}

function openOrder(
  navigation: { navigate: (name: string, params?: object) => void },
  orderId: string,
  persona: string | null
): void {
  if (persona === 'business') {
    navigation.navigate('BusinessOrderDetail', { orderId });
    return;
  }
  if (persona === 'agent') {
    navigation.navigate('MainTabs', {
      screen: 'Orders',
      params: { screen: 'OrderDetail', params: { orderId } },
    });
    return;
  }
  navigation.navigate('OrderDetail', { orderId });
}
