import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Button, SegmentedButtons, Snackbar, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTheme } from '../../contexts/ThemeContext';
import type { AgentRootStackParamList } from '../../navigation/AgentRootNavigator';
import { AgentBusinessReferralContent } from '../../components/referrals/AgentBusinessReferralContent';
import { DesignatedListSection } from '../../components/dedicated/DesignatedListSection';
import { StatusPill } from '../../components/common/StatusPill';
import DedicatedSlotsCard from '../../components/dedicated/DedicatedSlotsCard';
import { useSlotPreferences, type SlotPreferencesState } from '../../hooks/useSlotPreferences';
import type { DedicatedOpportunity, SlotPreferences } from '../../types/dedicatedAgents';
import dedicatedAgentsService from '../../services/dedicatedAgentsService';
import {
  countApplicableDedicatedOpenings,
  groupDedicatedHomeStores,
  resolveBusinessesHubTab,
  sortDedicatedSlotKeys,
  type BusinessesHubTab,
  type DedicatedHomeStore,
} from '../../utils/dedicatedStoresHome';
import { useAgentFocus } from '../../hooks/useAgentFocus';
import { spacing } from '../../theme/spacing';
import { useLeaveDedicatedStore } from '../../hooks/useLeaveDedicatedStore';
import LeaveStoreSheet from '../../components/dedicated/LeaveStoreSheet';

type Props = NativeStackScreenProps<AgentRootStackParamList, 'AgentBusinessesHub'>;
type Tab = BusinessesHubTab;
type HubSegment = 'stores' | 'opportunities';

export default function AgentBusinessesHubScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { showDelivery, showCommercial } = useAgentFocus(true);
  const initial = resolveBusinessesHubTab(route.params?.tab, showDelivery, showCommercial);
  const [tab, setTab] = useState<Tab>(initial);
  const [stores, setStores] = useState<DedicatedHomeStore[]>([]);
  const [openings, setOpenings] = useState<DedicatedOpportunity[]>([]);
  const slotPrefs = useSlotPreferences();
  const [refreshing, setRefreshing] = useState(false);


  useEffect(() => {
    const next = route.params?.tab;
    if (next === 'dedicated' || next === 'referred') setTab(next);
  }, [route.params?.tab]);

  const loadStores = useCallback(async () => {
    try {
      const res = await dedicatedAgentsService.getMyAssignments();
      setStores(groupDedicatedHomeStores(res?.assignments));
    } catch {
      setStores([]);
    }
  }, []);

  const leave = useLeaveDedicatedStore(loadStores);

  const loadOpenings = useCallback(async () => {
    try {
      const res = await dedicatedAgentsService.getOpportunities();
      setOpenings(res?.opportunities ?? []);
    } catch {
      setOpenings([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (tab !== 'dedicated' || !showDelivery) return;
      void loadStores();
      void loadOpenings();
    }, [tab, showDelivery, loadStores, loadOpenings])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    if (tab === 'dedicated') {
      await Promise.all([loadStores(), loadOpenings(), slotPrefs.reload()]);
    }
    setRefreshing(false);
  }, [tab, loadStores, loadOpenings, slotPrefs]);

  const openingCount = countApplicableDedicatedOpenings(openings, slotPrefs.prefs);

  const buttons = [
    showDelivery
      ? {
          value: 'dedicated' as const,
          label: t('agent.myBusinesses.tabDedicated', 'Dedicated'),
        }
      : null,
    showCommercial
      ? {
          value: 'referred' as const,
          label: t('agent.myBusinesses.tabReferred', 'Referred'),
        }
      : null,
  ].filter(Boolean) as Array<{ value: Tab; label: string }>;

  return (
    <View style={{ flex: 1, backgroundColor: colors.pageBackground }}>
      {buttons.length > 1 ? (
        <View style={{ padding: spacing.md }}>
          <SegmentedButtons
            value={tab}
            onValueChange={(value) => setTab(value as Tab)}
            buttons={buttons}
          />
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.md,
          paddingBottom: insets.bottom + spacing.xl,
          paddingTop: buttons.length > 1 ? 0 : spacing.md,
        }}
        refreshControl={
          tab === 'dedicated' ? (
            <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
          ) : undefined
        }
        showsVerticalScrollIndicator={false}
      >
        {tab === 'dedicated' && showDelivery ? (
          <DedicatedTab
            stores={stores}
            openingCount={openingCount}
            slotState={slotPrefs}
            onOpenHub={(segment) => navigation.navigate('DedicatedHub', { segment })}
            onLeaveStore={(store) => leave.openConfirm(store.locationId, store.storeName, store.slotKeys)}
          />
        ) : null}
        {tab === 'referred' && showCommercial ? <AgentBusinessReferralContent /> : null}
      </ScrollView>
      <LeaveStoreSheet
        sheet={leave.sheet}
        submitting={leave.submitting}
        onClose={leave.close}
        onConfirm={() => void leave.confirm()}
      />
      <Snackbar visible={!!leave.snack} onDismiss={() => leave.setSnack(null)} duration={3000}>
        {leave.snack}
      </Snackbar>
    </View>
  );
}

function DedicatedTab({
  stores,
  openingCount,
  slotState,
  onOpenHub,
  onLeaveStore,
}: {
  stores: DedicatedHomeStore[];
  openingCount: number;
  slotState: SlotPreferencesState;
  onOpenHub: (segment: HubSegment) => void;
  onLeaveStore: (store: DedicatedHomeStore) => void;
}) {
  const { t } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const hasStores = stores.length > 0;

  return (
    <View style={{ gap: spacing.lg }}>
      <View style={{ marginHorizontal: -spacing.md }}>
        <DesignatedListSection showWhenEmpty />
      </View>
      <DedicatedSlotsCard state={slotState} hasStores={hasStores} />
      <View style={{ gap: spacing.sm }}>
        <View style={styles.storeHeader}>
          <View style={{ flex: 1 }}>
            <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
              {t('agent.myBusinesses.dedicatedStoresTitle', 'Your dedicated stores')}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {t('agent.myBusinesses.dedicatedStoresSubtitle', 'Stores that send you orders first')}
            </Text>
          </View>
          {hasStores ? (
            <Button testID="businesses-hub-manage" compact mode="text" onPress={() => onOpenHub('stores')}>
              {t('agent.myBusinesses.manage', 'Manage')}
            </Button>
          ) : null}
        </View>
        {hasStores ? (
          <View style={{ gap: spacing.sm }}>
            {stores.map((store) => (
              <DedicatedStoreCard
                key={store.locationId}
                store={store}
                prefs={slotState.prefs}
                onLeave={() => onLeaveStore(store)}
              />
            ))}
          </View>
        ) : (
          <View
            testID="dedicated-empty"
            style={[
              styles.emptyCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.divider,
                borderRadius: borderRadius.md,
              },
            ]}
          >
            <MaterialCommunityIcons
              name="storefront-outline"
              size={28}
              color={colors.text.disabled}
            />
            <Text variant="bodyMedium" style={{ color: colors.text.secondary, flex: 1 }}>
              {openingCount > 0
                ? t(
                    'agent.myBusinesses.dedicatedEmpty',
                    'You are not a dedicated agent for any store yet. Apply to openings below.'
                  )
                : t(
                    'agent.myBusinesses.dedicatedEmptyNoOpenings',
                    "You are not a dedicated agent for any store yet. We'll show openings here when stores near you start hiring."
                  )}
            </Text>
          </View>
        )}
      </View>
      {openingCount > 0 ? (
        <HubActionCard
          testID="businesses-hub-openings"
          icon="briefcase-search-outline"
          title={t('agent.myBusinesses.openingsTitleCount', {
            count: openingCount,
            defaultValue: '{{count}} store opening to apply',
            defaultValue_plural: '{{count}} store openings to apply',
          })}
          subtitle={t(
            'agent.myBusinesses.openingsSubtitle',
            'New dedicated delivery spots at nearby stores — apply to join'
          )}
          badge={String(openingCount)}
          onPress={() => onOpenHub('opportunities')}
          borderRadius={borderRadius.md}
        />
      ) : null}
    </View>
  );
}

function HubActionCard({
  testID,
  icon,
  title,
  subtitle,
  badge,
  onPress,
  borderRadius,
}: {
  testID: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  title: string;
  subtitle: string;
  badge: string | null;
  onPress: () => void;
  borderRadius: number;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.hubCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          borderRadius,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={24} color={colors.primary.main} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.hubTitleRow}>
          <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700', flex: 1 }}>
            {title}
          </Text>
          {badge ? (
            <View style={[styles.badge, { backgroundColor: colors.primary.main, borderRadius: 999 }]}>
              <Text variant="labelSmall" style={{ color: '#fff', fontWeight: '700' }}>
                {badge}
              </Text>
            </View>
          ) : null}
        </View>
        <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
          {subtitle}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.text.secondary} />
    </Pressable>
  );
}

function DedicatedStoreCard({
  store,
  prefs,
  onLeave,
}: {
  store: DedicatedHomeStore;
  prefs: SlotPreferences | null;
  onLeave: () => void;
}) {
  const { t } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const slots = sortDedicatedSlotKeys(store.slotKeys);

  return (
    <View
      testID={`dedicated-store-card-${store.locationId}`}
      style={[
        styles.storeCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          borderRadius: borderRadius.md,
        },
      ]}
    >
      <View style={styles.storeCardTop}>
        <View
          style={[
            styles.storeIcon,
            { backgroundColor: colors.primaryTint, borderRadius: borderRadius.sm },
          ]}
        >
          <MaterialCommunityIcons
            name="storefront-outline"
            size={22}
            color={colors.primary.main}
          />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            variant="titleSmall"
            numberOfLines={2}
            style={{ color: colors.text.primary, fontWeight: '700' }}
          >
            {store.storeName}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {store.paused
              ? t('dedicatedAgents.agent.homeStores.paused', 'Paused')
              : t('agent.myBusinesses.storeSlotsLabel', '{{count}} delivery slot(s)', {
                  count: slots.length,
                })}
          </Text>
        </View>
      </View>
      <View style={styles.chips}>
        <StoreSlotPills store={store} prefs={prefs} slots={slots} />
      </View>
      <Button
        testID={`leave-store-${store.locationId}`}
        mode="outlined"
        compact
        textColor={colors.error.main}
        style={{ borderColor: colors.error.main, alignSelf: 'flex-start' }}
        onPress={onLeave}
      >
        {t('dedicatedAgents.agent.leaveStore', 'Leave this store')}
      </Button>
    </View>
  );
}

function StoreSlotPills({
  store,
  prefs,
  slots,
}: {
  store: DedicatedHomeStore;
  prefs: SlotPreferences | null;
  slots: string[];
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (store.paused) {
    return (
      <StatusPill
        compact
        label={t('dedicatedAgents.agent.homeStores.paused', 'Paused')}
        backgroundColor={colors.warningTint}
        textColor={colors.warning.dark}
        borderColor={colors.warning.main}
      />
    );
  }
  return (
    <>
      {slots.map((key) => {
        const label = t(`dedicatedAgents.slots.${key}`, key);
        const off = prefs != null && prefs[key as keyof SlotPreferences] === false;
        return off ? (
          <StatusPill
            key={key}
            compact
            label={t('agent.myBusinesses.slotOff', '{{slot}} · off', { slot: label })}
            backgroundColor={colors.surfaceInput}
            textColor={colors.text.disabled}
            borderColor={colors.divider}
          />
        ) : (
          <StatusPill
            key={key}
            compact
            label={label}
            backgroundColor={colors.primaryTint}
            textColor={colors.primary.dark}
          />
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  storeHeader: { flexDirection: 'row', alignItems: 'center' },
  storeCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  storeCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  storeIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  hubCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hubTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  badge: {
    minWidth: 22,
    paddingHorizontal: 7,
    paddingVertical: 2,
    alignItems: 'center',
  },
});
