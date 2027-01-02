import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import {
  listItemConversations,
  type ItemConversationSummary,
} from '../../services/itemConversationsApi';

type InboxFilter = 'all' | 'unread' | 'available' | 'needs_reply';

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function ItemConversationsInboxSection({ refreshKey }: { refreshKey: number }) {
  const { persona } = useStore();
  if (persona.activePersona !== 'client' && persona.activePersona !== 'business') {
    return null;
  }
  return <PersonaItemConversationsInbox refreshKey={refreshKey} />;
}

function PersonaItemConversationsInbox({ refreshKey }: { refreshKey: number }) {
  const { t } = useTranslation();
  const { colors, typography, spacing, borderRadius } = useTheme();
  const navigation = useNavigation<any>();
  const { persona } = useStore();
  const role: 'client' | 'merchant' = persona.activePersona === 'business' ? 'merchant' : 'client';

  const [filter, setFilter] = useState<InboxFilter>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<ItemConversationSummary[]>([]);
  const [counts, setCounts] = useState({ all: 0, unread: 0, available: 0, needsReply: 0 });

  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === debouncedSearch) return;
    const timer = setTimeout(() => setDebouncedSearch(trimmed), 350);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void listItemConversations({
      role,
      filter,
      search: debouncedSearch || undefined,
    })
      .then((res) => {
        if (!active) return;
        setItems(res.conversations);
        setCounts(res.counts);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [role, filter, debouncedSearch, refreshKey]);

  const tabs: Array<{ key: InboxFilter; label: string }> =
    role === 'merchant'
      ? [
          { key: 'all', label: t('itemConversations.filterAll', 'All') },
          {
            key: 'unread',
            label:
              counts.unread > 0
                ? `${t('itemConversations.filterUnread', 'Unread')} ${counts.unread}`
                : t('itemConversations.filterUnread', 'Unread'),
          },
          { key: 'needs_reply', label: t('itemConversations.filterNeedsReply', 'Needs reply') },
        ]
      : [
          { key: 'all', label: t('itemConversations.filterAll', 'All') },
          {
            key: 'unread',
            label:
              counts.unread > 0
                ? `${t('itemConversations.filterUnread', 'Unread')} ${counts.unread}`
                : t('itemConversations.filterUnread', 'Unread'),
          },
          { key: 'available', label: t('itemConversations.filterAvailable', 'Available') },
        ];

  return (
    <View style={{ marginBottom: spacing.lg, gap: spacing.sm }}>
      <Text style={[typography.subheading, { color: colors.text.primary }]}>
        {t('itemConversations.inboxTitle', 'Item questions')}
      </Text>

      <View
        style={[
          styles.searchWrap,
          {
            backgroundColor: colors.surface,
            borderColor: colors.divider,
            borderRadius: borderRadius.full,
          },
        ]}
      >
        <MaterialCommunityIcons name="magnify" size={18} color={colors.text.disabled} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('itemConversations.searchPlaceholder', 'Search items or shops…')}
          placeholderTextColor={colors.text.disabled}
          style={[styles.searchInput, { color: colors.text.primary }]}
        />
      </View>

      <View style={styles.tabsRow}>
        {tabs.map((tab) => {
          const active = filter === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setFilter(tab.key)}
              style={[
                styles.tabPill,
                {
                  backgroundColor: active ? colors.primary.main : colors.surface,
                  borderColor: active ? colors.primary.main : colors.divider,
                  borderRadius: borderRadius.full,
                },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  {
                    color: active ? '#FFFFFF' : colors.text.secondary,
                    fontWeight: '700',
                  },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <ActivityIndicator size="small" color={colors.primary.main} style={{ marginVertical: 12 }} />
      ) : items.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
          <Text style={[typography.body2, { color: colors.text.secondary, textAlign: 'center' }]}>
            {t('itemConversations.emptyInbox', 'No item availability conversations yet.')}
          </Text>
        </View>
      ) : (
        <View style={{ gap: spacing.xs }}>
          {items.map((conv) => (
            <Pressable
              key={conv.id}
              onPress={() => navigation.navigate('ItemConversation', { conversationId: conv.id })}
              style={[
                styles.row,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.divider,
                  borderRadius: borderRadius.md,
                  padding: spacing.sm,
                },
              ]}
            >
              {conv.item.imageUrl ? (
                <Image source={{ uri: conv.item.imageUrl }} style={styles.thumb} />
              ) : (
                <View style={[styles.thumb, { backgroundColor: colors.divider }]} />
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.rowTop}>
                  <Text
                    style={[typography.subtitle2, { color: colors.text.primary, fontWeight: '700', flex: 1 }]}
                    numberOfLines={1}
                  >
                    {role === 'merchant' ? conv.clientFirstName : conv.item.businessName}
                  </Text>
                  <Text style={[typography.caption, { color: colors.text.disabled }]}>
                    {formatShortTime(conv.lastMessageAt)}
                  </Text>
                </View>
                <Text style={[typography.caption, { color: colors.text.secondary }]} numberOfLines={1}>
                  {conv.item.name}
                </Text>
                <View style={styles.rowBottom}>
                  <Text
                    style={[typography.body2, { color: colors.text.primary, flex: 1 }]}
                    numberOfLines={1}
                  >
                    {conv.lastMessagePreview || t('itemConversations.defaultQuestion', 'Is this still available?')}
                  </Text>
                  {conv.unreadCount > 0 ? (
                    <View style={[styles.badge, { backgroundColor: colors.primary.main }]}>
                      <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                        {conv.unreadCount}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 2 },
  tabsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  tabPill: { paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1 },
  emptyCard: {
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1 },
  thumb: { width: 46, height: 46, borderRadius: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowBottom: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
});
