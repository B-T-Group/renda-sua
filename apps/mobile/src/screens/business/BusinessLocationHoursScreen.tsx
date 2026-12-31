import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, HelperText, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { KeyboardAwareScrollView } from '../../components/layout/KeyboardAwareScrollView';
import { OperatingHoursEditor } from '../../components/business/OperatingHoursEditor';
import { useTheme } from '../../contexts/ThemeContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useProfileMe } from '../../hooks/useProfileMe';
import { DELEGATION_PERMISSIONS } from '../../types/delegation';
import { readStoredContext } from '../../utils/activePersonaStorage';
import dedicatedAgentsService from '../../services/dedicatedAgentsService';
import { isDedicatedAgentsFeatureHidden } from '../../utils/dedicatedAgentsErrors';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { businessApi } from '../../services/businessApi';
import { invalidateLocationsCache } from '../../utils/locationsListCache';
import {
  confirmUnsavedLeave,
  setUnsavedEditorDirty,
} from '../../utils/unsavedLeaveGuard';
import { spacing } from '../../theme/spacing';
import { LocationEditorBack } from '../../components/business/locations/LocationEditorBack';
import { BusinessLocationSelector } from '../../components/business/locations/BusinessLocationSelector';
import { loadCachedBusinessLocations } from '../../utils/cachedBusinessLocations';
import type { BusinessLocation } from '../../types/business/locations';
import {
  editorRowsToOperatingHours,
  isValidOpenCloseWindow,
  operatingHoursToEditorRows,
  type OperatingHoursEditorRow,
} from '../../utils/operatingHours';

type Props = NativeStackScreenProps<BusinessRootStackParamList, 'BusinessLocationHours'>;

function HoursScreenSkeleton() {
  const { colors, borderRadius, spacing: sp } = useTheme();
  const bone = { backgroundColor: colors.divider };
  return (
    <View style={{ padding: sp.md, gap: sp.sm }}>
      <View style={[styles.skelLine, bone, { width: '55%', borderRadius: 4 }]} />
      <View style={[styles.skelLine, bone, { width: '80%', borderRadius: 4, height: 12 }]} />
      <View
        style={[
          styles.skelCard,
          {
            borderColor: colors.divider,
            backgroundColor: colors.surface,
            borderRadius: borderRadius.md,
            padding: sp.md,
            gap: sp.md,
          },
        ]}
      >
        {Array.from({ length: 7 }, (_, i) => (
          <View key={`hours-skel-${i}`} style={styles.skelRow}>
            <View style={[styles.skelDay, bone, { borderRadius: 4 }]} />
            <View style={[styles.skelSwitch, bone, { borderRadius: borderRadius.full }]} />
            <View style={{ flex: 1 }} />
            <View style={[styles.skelTime, bone, { borderRadius: borderRadius.sm }]} />
            <View style={[styles.skelTime, bone, { borderRadius: borderRadius.sm }]} />
          </View>
        ))}
      </View>
    </View>
  );
}

export default function BusinessLocationHoursScreen({ route, navigation }: Props) {
  const { locationId } = route.params;
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { me } = useProfileMe();
  const { can } = usePermissions(me);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [locationName, setLocationName] = useState('');
  const [needsHourConfirm, setNeedsHourConfirm] = useState(false);
  const [rows, setRows] = useState<OperatingHoursEditorRow[]>([]);
  const [savedRows, setSavedRows] = useState<OperatingHoursEditorRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dedicatedAgentsAvailable, setDedicatedAgentsAvailable] = useState(false);
  const allowLeave = useRef(false);
  const loadSequence = useRef(0);
  const [locations, setLocations] = useState<BusinessLocation[]>([]);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  const hasInvalidWindow = useMemo(
    () => rows.some((row) => row.enabled && !isValidOpenCloseWindow(row.open, row.close)),
    [rows]
  );

  const probeDedicatedAgents = useCallback(async () => {
    if (!can(DELEGATION_PERMISSIONS.DEDICATED_AGENTS_MANAGE) && !me?.business?.id) {
      setDedicatedAgentsAvailable(false);
      return;
    }

    try {
      await dedicatedAgentsService.getPickupSlots(locationId);
      setDedicatedAgentsAvailable(true);
    } catch (err) {
      setDedicatedAgentsAvailable(!isDedicatedAgentsFeatureHidden(err));
    }
  }, [locationId, me, can]);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setError(null);
    setReady(false);
    try {
      const [rows] = await Promise.all([
        loadCachedBusinessLocations(),
        probeDedicatedAgents(),
      ]);
      if (sequence !== loadSequence.current) return;
      setLocations(rows);
      const location = rows.find((loc) => loc.id === locationId);
      if (!location) {
        setError(
          t('business.locations.operatingHours.loadError', 'Could not load location hours')
        );
        return;
      }
      setLocationName(location.name);
      setNeedsHourConfirm(
        location.is_restaurant === true && location.hours_confirmed === false
      );
      const nextRows = operatingHoursToEditorRows(location.operating_hours);
      setRows(nextRows);
      setSavedRows(nextRows);
      setReady(true);
      setLoadedId(locationId);
      navigation.setOptions({
        title: t('business.locations.operatingHours.title', 'Operating hours'),
      });
    } catch {
      if (sequence !== loadSequence.current) return;
      setError(
        t('business.locations.operatingHours.loadError', 'Could not load location hours')
      );
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [locationId, navigation, t, probeDedicatedAgents]);

  useEffect(() => {
    void load();
    return () => {
      loadSequence.current += 1;
    };
  }, [load]);

  const hoursDirty = JSON.stringify(rows) !== JSON.stringify(savedRows);
  useEffect(() => {
    setUnsavedEditorDirty(hoursDirty);
    return () => setUnsavedEditorDirty(false);
  }, [hoursDirty]);

  useEffect(() => {
    const sub = navigation.addListener('beforeRemove', (event) => {
      if (allowLeave.current || !hoursDirty) return;
      event.preventDefault();
      void confirmUnsavedLeave(
        t('business.locations.hub.discardChanges', 'You have unsaved changes. Leave without saving?'),
        t('common.cancel', 'Cancel'),
        t('common.leave', 'Leave')
      ).then((leave) => {
        if (!leave) return;
        allowLeave.current = true;
        setUnsavedEditorDirty(false);
        navigation.dispatch(event.data.action);
      });
    });
    return sub;
  }, [hoursDirty, navigation, t]);

  const save = useCallback(async () => {
    if (!ready || loadedId !== locationId || hasInvalidWindow) return;
    setSaving(true);
    setError(null);
    try {
      const operatingHours = editorRowsToOperatingHours(rows);
      await businessApi.orders.updateLocationHours(
        locationId,
        operatingHours as unknown as Record<string, unknown>
      );
      invalidateLocationsCache();
      allowLeave.current = true;
      setUnsavedEditorDirty(false);
      setSavedRows(rows);
      navigation.goBack();
    } catch (err: unknown) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : t('business.locations.operatingHours.saveError', 'Failed to save operating hours')
      );
    } finally {
      setSaving(false);
    }
  }, [hasInvalidWindow, loadedId, locationId, navigation, ready, rows, t]);

  const selectLocation = async (nextId: string) => {
    if (saving || nextId === locationId) return;
    const leave = await confirmUnsavedLeave(
      t(
        'business.locations.hub.discardChanges',
        'You have unsaved changes. Leave without saving?'
      ),
      t('common.cancel', 'Cancel'),
      t('common.leave', 'Leave')
    );
    if (!leave) return;
    allowLeave.current = false;
    setUnsavedEditorDirty(false);
    setRows([]);
    setSavedRows([]);
    setReady(false);
    setLoading(true);
    navigation.setParams({ locationId: nextId });
  };
  const selector =
    locations.length > 0 ? (
      <View style={{ paddingHorizontal: spacing.md }}>
        <BusinessLocationSelector
          testID="hours-location-selector"
          locations={locations}
          selectedId={locationId}
          onSelect={(id) => void selectLocation(id)}
          disabled={saving}
        />
      </View>
    ) : null;

  if (loading || (ready && loadedId !== locationId)) {
    return (
      <View style={[styles.container, { backgroundColor: colors.pageBackground }]}>
        <LocationEditorBack onPress={() => navigation.goBack()} />
        {selector}
        <HoursScreenSkeleton />
      </View>
    );
  }

  if (!ready) {
    return (
      <View style={[styles.container, styles.content, { backgroundColor: colors.pageBackground }]}>
        <LocationEditorBack onPress={() => navigation.goBack()} />
        {selector}
        <HelperText type="error" visible>
          {error ??
            t('business.locations.operatingHours.loadError', 'Could not load location hours')}
        </HelperText>
        <Button mode="contained" onPress={() => void load()} style={styles.save}>
          {t('common.retry', 'Retry')}
        </Button>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.pageBackground }]}>
      <LocationEditorBack onPress={() => navigation.goBack()} />
      {selector}
      <KeyboardAwareScrollView
        avoidingViewStyle={{ flex: 1 }}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 88 + Math.max(insets.bottom, spacing.sm) },
        ]}
      >
        {locationName && locations.length === 0 ? (
          <Text variant="titleMedium" style={{ color: colors.text.primary }}>
            {locationName}
          </Text>
        ) : null}
        <Text
          variant="bodySmall"
          style={{ color: colors.text.secondary, marginBottom: spacing.sm }}
        >
          {t(
            'business.locations.operatingHours.subtitle',
            'Set the days and hours this location is open for orders.'
          )}
        </Text>
        {needsHourConfirm ? (
          <Text variant="bodySmall" style={{ color: colors.warning.main, marginBottom: spacing.sm }}>
            {t(
              'business.locations.hours.confirmRestaurant',
              'Save these hours to confirm them. This restaurant cannot take orders until you do.'
            )}
          </Text>
        ) : null}
        {error ? (
          <HelperText type="error" visible>
            {error}
          </HelperText>
        ) : null}
        <OperatingHoursEditor value={rows} onChange={setRows} />
      </KeyboardAwareScrollView>

      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.divider,
            paddingBottom: Math.max(insets.bottom, spacing.sm),
            paddingHorizontal: spacing.md,
            paddingTop: spacing.sm,
          },
        ]}
      >
        {hasInvalidWindow ? (
          <Text variant="labelSmall" style={{ color: colors.error.main, marginBottom: 6 }}>
            {t(
              'business.locations.operatingHours.fixInvalidWindows',
              'Fix invalid open/close times before saving.'
            )}
          </Text>
        ) : null}
        <Button
          mode="contained"
          loading={saving}
          disabled={saving || hasInvalidWindow}
          onPress={() => void save()}
        >
          {t('common.save', 'Save')}
        </Button>
        {dedicatedAgentsAvailable ? (
          <Button
            mode="text"
            icon="account-tie"
            onPress={() => navigation.navigate('BusinessLocationDedicatedAgents', { locationId })}
            style={{ marginTop: spacing.xs }}
          >
            {t('dedicatedAgents.section.title', 'Dedicated agents')}
          </Button>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.xs },
  save: { marginTop: spacing.md },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  skelLine: { height: 16 },
  skelCard: { borderWidth: StyleSheet.hairlineWidth },
  skelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  skelDay: { width: 36, height: 14 },
  skelSwitch: { width: 40, height: 24 },
  skelTime: { width: 64, height: 32 },
});
