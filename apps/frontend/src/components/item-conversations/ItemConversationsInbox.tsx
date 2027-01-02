import SearchIcon from '@mui/icons-material/Search';
import {
  Badge,
  Box,
  Chip,
  CircularProgress,
  InputAdornment,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useApiClient } from '../../hooks/useApiClient';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import type { ItemConversationSummary } from '../../utils/itemAvailability';

type InboxFilter = 'all' | 'unread' | 'available' | 'needs_reply';

export const ItemConversationsInbox: React.FC = () => {
  const {
    userType,
    profile,
    loading: profileLoading,
  } = useUserProfileContext();
  const role: 'client' | 'merchant' =
    userType === 'business' ? 'merchant' : 'client';

  // Wait for the initial profile so the inbox loads only the active persona's conversations.
  if (profileLoading && !profile) {
    return (
      <Box sx={{ py: 4, textAlign: 'center' }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  // Remount when the persona changes to clear filters and data from the previous persona.
  return <PersonaItemConversationsInbox key={role} role={role} />;
};

const PersonaItemConversationsInbox: React.FC<{ role: 'client' | 'merchant' }> = ({
  role,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const apiClient = useApiClient();

  const [filter, setFilter] = useState<InboxFilter>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 350);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<ItemConversationSummary[]>([]);
  const [counts, setCounts] = useState({ all: 0, unread: 0, available: 0, needsReply: 0 });

  useEffect(() => {
    let active = true;
    setLoading(true);
    void apiClient
      .get<{
        conversations: ItemConversationSummary[];
        counts: { all: number; unread: number; available: number; needsReply: number };
      }>('/item-conversations', {
        params: {
          role,
          filter,
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
        },
      })
      .then((res) => {
        if (!active) return;
        setItems(res.data.conversations);
        setCounts(res.data.counts);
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
  }, [apiClient, role, filter, debouncedSearch]);

  const filterOptions: Array<{ key: InboxFilter; label: string }> =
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
    <Stack spacing={2}>
      <TextField
        size="small"
        fullWidth
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t('itemConversations.searchPlaceholder', 'Search items or shops…')}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon fontSize="small" />
            </InputAdornment>
          ),
        }}
      />

      <Stack direction="row" spacing={1} flexWrap="wrap">
        {filterOptions.map((opt) => (
          <Chip
            key={opt.key}
            label={opt.label}
            color={filter === opt.key ? 'primary' : 'default'}
            variant={filter === opt.key ? 'filled' : 'outlined'}
            onClick={() => setFilter(opt.key)}
          />
        ))}
      </Stack>

      {loading ? (
        <Box sx={{ py: 4, textAlign: 'center' }}>
          <CircularProgress size={28} />
        </Box>
      ) : items.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 3, textAlign: 'center', borderRadius: 2 }}>
          <Typography variant="body2" color="text.secondary">
            {t('itemConversations.emptyInbox', 'No item availability conversations yet.')}
          </Typography>
        </Paper>
      ) : (
        <Stack spacing={1.25}>
          {items.map((conv) => (
            <Paper
              key={conv.id}
              variant="outlined"
              onClick={() => navigate(`/item-conversations/${conv.id}`)}
              sx={{
                p: 1.5,
                display: 'flex',
                alignItems: 'center',
                gap: 1.5,
                cursor: 'pointer',
                borderRadius: 2,
                '&:hover': { bgcolor: 'action.hover' },
              }}
            >
              {conv.item.imageUrl ? (
                <Box
                  component="img"
                  src={conv.item.imageUrl}
                  alt={conv.item.name}
                  sx={{ width: 48, height: 48, borderRadius: 1.5, objectFit: 'cover' }}
                />
              ) : null}
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="subtitle2" fontWeight={700} noWrap>
                  {role === 'merchant' ? conv.clientFirstName : conv.item.businessName}
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" noWrap>
                  {conv.item.name}
                </Typography>
                <Typography variant="body2" color="text.primary" noWrap>
                  {conv.lastMessagePreview ||
                    t('itemConversations.defaultQuestion', 'Is this still available?')}
                </Typography>
              </Box>
              {conv.unreadCount > 0 ? (
                <Badge badgeContent={conv.unreadCount} color="primary" sx={{ mr: 1 }} />
              ) : null}
            </Paper>
          ))}
        </Stack>
      )}
    </Stack>
  );
};
