import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Icon,
  Switch,
  Text,
} from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import type { BusinessRootStackParamList } from '../../navigation/types';
import {
  fetchMobileBusinessOnboardingStatus,
  fetchMobileStoreSetupStatus,
  completeMobileStoreSetup,
  type MobileStoreSetupLocationSummary,
  type MobileStoreSetupStatus,
} from '../../services/signupDraftService';
import {
  resolveNewLocationCommissionPricingMode,
  type CommissionPricingMode,
} from '../../utils/buyerPrice';
import {
  PRESET_MON_SAT_HOURS,
  resolveWorkingHoursPayload,
  type WorkingHoursSelectionMode,
} from '../../utils/locationSetupHelpers';
import {
  isAllDaysClosed,
  isValidOpenCloseWindow,
  operatingHoursToEditorRows,
  type OperatingHours,
} from '../../utils/operatingHours';
import {
  copiedIdsFromSetupResponse,
  formatSetupStatus,
  normalizeStoreSetupStatus,
  setupLocationName,
} from '../../utils/storeSetupLocations';
import { getProfileMeCache } from '../../utils/dashboardDataCache';
import {
  invalidateLocationsCache,
  readLocationsCache,
} from '../../utils/locationsListCache';
import {
  onStoreSetupChange,
  publishStoreSetupChange,
} from '../../utils/storeSetupEvents';
import {
  BusinessLocationSelector,
  LocationTypeChip,
} from './locations/BusinessLocationSelector';
import { WorkingHoursSetupStep } from './location-setup/WorkingHoursSetupStep';
import { CommissionModeChoices } from './CommissionModeChoices';

interface Draft {
  isRestaurant: boolean | null;
  commissionMode: CommissionPricingMode;
  hoursMode: WorkingHoursSelectionMode;
  customHours: OperatingHours;
  copyToOther: boolean;
  customHoursChanged?: boolean;
}

function initialDraft(
  location: MobileStoreSetupLocationSummary,
  copyToOther = true
): Draft {
  const cached = readLocationsCache()?.find(
    (l) => l.id === location.locationId
  );
  return {
    isRestaurant: location.needsRestaurantChoice ? null : location.isRestaurant,
    commissionMode: resolveNewLocationCommissionPricingMode(
      location.commissionPricingMode
    ),
    hoursMode:
      location.hoursConfirmed && cached?.operating_hours ? 'custom' : 'mon_sat',
    customHours:
      location.hoursConfirmed && cached?.operating_hours
        ? cached.operating_hours
        : PRESET_MON_SAT_HOURS,
    copyToOther,
  };
}

function fallbackName(
  location: MobileStoreSetupLocationSummary
): string | undefined {
  return (
    readLocationsCache()?.find((l) => l.id === location.locationId)?.name ||
    getProfileMeCache()?.value.me.business?.name
  );
}

interface Props {
  /** Opens the setup directly, for example from Menu > Location settings. */
  standalone?: { locationId: string; onClose: () => void };
}

export const FinishStoreSetupCard: React.FC<Props> = observer(
  ({ standalone }) => {
    const { t, i18n } = useTranslation();
    const isFr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
    const { colors } = useTheme();
    const { auth } = useStore();
    const navigation =
      useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
    const [status, setStatus] = useState<MobileStoreSetupStatus | null>(null);
    const [loadError, setLoadError] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [open, setOpen] = useState(Boolean(standalone));
    const [selectedId, setSelectedId] = useState<string | null>(
      standalone?.locationId ?? null
    );
    const [completedIds, setCompletedIds] = useState<string[]>([]);
    const [drafts, setDrafts] = useState<Record<string, Draft>>({});
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [showWelcomeBack, setShowWelcomeBack] = useState(() =>
      standalone ? false : auth.consumeWelcomeBackNotice()
    );
    const isStandalone = Boolean(standalone);
    const standaloneId = standalone?.locationId;

    useEffect(() => {
      let active = true;
      setLoadError(false);
      void fetchMobileStoreSetupStatus()
        .then(async (raw) => {
          if (!active) return;
          if (!raw) {
            if (isStandalone) setLoadError(true);
            return;
          }
          const res = normalizeStoreSetupStatus(raw);
          setStatus(res);
          const locs = res.locations ?? [];
          setCompletedIds(
            locs.filter((l) => l.completed).map((l) => l.locationId)
          );
          if (isStandalone) {
            const target = locs.find((l) => l.locationId === standaloneId);
            if (target)
              setDrafts({ [target.locationId]: initialDraft(target, false) });
            else setLoadError(true);
            return;
          }
          if (res.missingLocation) {
            const onboarding =
              await fetchMobileBusinessOnboardingStatus().catch(() => null);
            if (active && onboarding?.onboardingRequired) {
              auth.startBusinessOnboarding();
              return;
            }
          }
          if (
            active &&
            !res.completed &&
            !res.missingLocation &&
            auth.consumeOpenFinishStore()
          ) {
            setOpen(true);
          }
        })
        .catch(() => {
          if (active) setLoadError(true);
        });
      return () => {
        active = false;
      };
    }, [auth, isStandalone, standaloneId, loadAttempt]);

    useEffect(
      () =>
        onStoreSetupChange((change) => {
          setStatus((prev) => {
            if (!prev) return prev;
            const locations = (prev.locations ?? []).map((l) => {
              const done = change.completed.find(
                (c) => c.locationId === l.locationId
              );
              return done
                ? {
                    ...l,
                    completed: true,
                    hoursConfirmed: true,
                    isRestaurant: done.isRestaurant ?? l.isRestaurant,
                    commissionPricingMode:
                      done.commissionPricingMode ?? l.commissionPricingMode,
                  }
                : l;
            });
            return {
              ...prev,
              locations,
              completed:
                locations.length > 0
                  ? locations.every((l) => l.completed)
                  : prev.completed,
            };
          });
          setCompletedIds((prev) =>
            Array.from(
              new Set([...prev, ...change.completed.map((c) => c.locationId)])
            )
          );
        }),
      []
    );

    const allLocations = useMemo(() => status?.locations ?? [], [status]);
    const incompleteLocations = useMemo(
      () => allLocations.filter((l) => !completedIds.includes(l.locationId)),
      [allLocations, completedIds]
    );
    const activeLocation =
      allLocations.find((l) => l.locationId === selectedId) ??
      incompleteLocations[0] ??
      allLocations[0] ??
      null;
    const activeDone = Boolean(
      activeLocation && completedIds.includes(activeLocation.locationId)
    );
    const siblingIncompleteIds = useMemo(
      () =>
        incompleteLocations
          .filter((l) => l.locationId !== activeLocation?.locationId)
          .map((l) => l.locationId),
      [activeLocation?.locationId, incompleteLocations]
    );
    const draft = activeLocation
      ? drafts[activeLocation.locationId] ??
        initialDraft(
          activeLocation,
          siblingIncompleteIds.length > 0 && !standalone
        )
      : null;

    const updateDraft = (patch: Partial<Draft>) => {
      if (!activeLocation || !draft) return;
      setError(null);
      setDrafts((prev) => ({
        ...prev,
        [activeLocation.locationId]: {
          ...(prev[activeLocation.locationId] ?? draft),
          ...patch,
        },
      }));
    };

    const nameOf = (location: MobileStoreSetupLocationSummary) =>
      setupLocationName(location, fallbackName(location), isFr);

    const openSetup = (
      location: MobileStoreSetupLocationSummary,
      specific = false
    ) => {
      setError(null);
      setSelectedId(location.locationId);
      setDrafts((prev) =>
        prev[location.locationId]
          ? {
              ...prev,
              [location.locationId]: {
                ...prev[location.locationId],
                copyToOther: specific
                  ? false
                  : prev[location.locationId].copyToOther,
              },
            }
          : {
              ...prev,
              [location.locationId]: initialDraft(location, !specific),
            }
      );
      setOpen(true);
    };

    const closeSetup = () => {
      if (saving) return;
      setOpen(false);
      setSelectedId(null);
      setError(null);
      standalone?.onClose();
    };

    const manageLocation = (locationId: string) => {
      if (standalone) {
        standalone.onClose();
        return;
      }
      setOpen(false);
      setSelectedId(null);
      navigation.navigate('BusinessLocationSettings', { locationId });
    };

    const selectLocation = (locationId: string) => {
      const target = allLocations.find((l) => l.locationId === locationId);
      if (!target) return;
      setError(null);
      // Preserve the current draft when switching between locations.
      setDrafts((prev) => {
        const next = { ...prev };
        if (activeLocation && draft) next[activeLocation.locationId] = draft;
        if (!next[locationId]) next[locationId] = initialDraft(target, false);
        return next;
      });
      setSelectedId(locationId);
    };

    const handleSave = async () => {
      if (!activeLocation || !draft || activeDone || saving) return;
      const {
        isRestaurant,
        commissionMode,
        hoursMode,
        customHours,
        copyToOther,
      } = draft;
      if (
        activeLocation.needsRestaurantChoice &&
        typeof isRestaurant !== 'boolean'
      ) {
        setError(
          t(
            'presignup.finishStoreRestaurantRequired',
            'Please choose Yes or No.'
          )
        );
        return;
      }
      const hours =
        resolveWorkingHoursPayload(hoursMode, customHours) ??
        PRESET_MON_SAT_HOURS;
      const badWindow = operatingHoursToEditorRows(hours).some(
        (row) => row.enabled && !isValidOpenCloseWindow(row.open, row.close)
      );
      if (badWindow) {
        setError(
          isFr
            ? 'L’heure de fermeture doit être après l’heure d’ouverture.'
            : 'Closing time must be after opening time.'
        );
        return;
      }
      if (isRestaurant && isAllDaysClosed(hours)) {
        setError(
          t(
            'locationSetup.hours.restaurantNeedsOpenDay',
            'Restaurants must have at least one open day.'
          )
        );
        return;
      }
      setSaving(true);
      setError(null);
      try {
        const copyIds =
          copyToOther && siblingIncompleteIds.length > 0
            ? siblingIncompleteIds
            : undefined;
        const response = await completeMobileStoreSetup(
          activeLocation.locationId,
          {
            ...(activeLocation.needsRestaurantChoice
              ? { is_restaurant: Boolean(isRestaurant) }
              : {}),
            commission_pricing_mode: commissionMode,
            operating_hours: hours,
            ...(copyIds ? { copyToLocationIds: copyIds } : {}),
          }
        );
        const copied = copiedIdsFromSetupResponse(response);
        const completed = [activeLocation.locationId, ...copied];
        invalidateLocationsCache();
        publishStoreSetupChange({
          completed: [
            {
              locationId: activeLocation.locationId,
              isRestaurant: isRestaurant ?? activeLocation.isRestaurant,
              commissionPricingMode: commissionMode,
            },
            ...copied.map((locationId) => ({
              locationId,
              commissionPricingMode: commissionMode,
            })),
          ],
        });
        setDrafts((prev) => {
          const next = { ...prev };
          completed.forEach((id) => delete next[id]);
          return next;
        });
        const nextIncomplete = allLocations.find(
          (l) =>
            !completedIds.includes(l.locationId) &&
            !completed.includes(l.locationId)
        );
        if (!nextIncomplete || standalone) {
          setOpen(false);
          setSelectedId(null);
          standalone?.onClose();
        } else {
          setSelectedId(nextIncomplete.locationId);
          setDrafts((prev) => ({
            ...prev,
            [nextIncomplete.locationId]:
              prev[nextIncomplete.locationId] ??
              initialDraft(nextIncomplete, false),
          }));
        }
      } catch (e: unknown) {
        setError(
          (e as Error)?.message ||
            t('presignup.finishStoreSaveError', 'Could not save store setup.')
        );
      } finally {
        setSaving(false);
      }
    };

    const welcomeNode = showWelcomeBack ? (
      <View
        testID="welcome-back-banner"
        style={[
          styles.banner,
          { backgroundColor: colors.surface, borderColor: colors.primary.main },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={{ fontWeight: '700', color: colors.text.primary }}>
            {isFr ? 'Bon retour !' : 'Welcome back!'}
          </Text>
          <Pressable onPress={() => setShowWelcomeBack(false)}>
            <Icon source="close" size={18} color={colors.text.secondary} />
          </Pressable>
        </View>
      </View>
    ) : null;

    if (standalone && (!status || loadError)) {
      return (
        <View
          style={[
            styles.standalone,
            { backgroundColor: colors.pageBackground },
          ]}
        >
          {loadError ? (
            <>
              <Text style={{ color: colors.text.primary, marginBottom: 12 }}>
                {t('locationPicker.loadError', 'Could not load locations.')}
              </Text>
              <Button
                mode="contained"
                onPress={() => setLoadAttempt((n) => n + 1)}
              >
                {t('common.retry', 'Retry')}
              </Button>
              <Button onPress={standalone.onClose}>
                {t('common.back', 'Back')}
              </Button>
            </>
          ) : (
            <ActivityIndicator />
          )}
        </View>
      );
    }

    if (!status) return welcomeNode;

    if (status.missingLocation) {
      return (
        <>
          {welcomeNode}
          <View
            testID="add-store-address-recovery-card"
            style={[
              styles.banner,
              { backgroundColor: colors.surface, borderColor: '#ED6C02' },
            ]}
          >
            <Text style={[styles.title, { color: colors.text.primary }]}>
              {isFr
                ? 'Ajoutez l’adresse de votre boutique'
                : 'Add your store address'}
            </Text>
            <Text style={[styles.sub, { color: colors.text.secondary }]}>
              {isFr
                ? 'Votre entreprise n’a pas encore d’adresse enregistrée. Ajoutez-la pour publier vos articles et recevoir des commandes.'
                : 'Your business does not have a store address yet. Add it to publish items and receive orders.'}
            </Text>
            <Button
              mode="contained"
              onPress={() => auth.startBusinessOnboarding()}
              testID="add-store-address-cta"
              style={{ borderRadius: 10 }}
            >
              {isFr ? 'Ajouter une adresse' : 'Add your store address'}
            </Button>
          </View>
        </>
      );
    }

    const allDone = status.completed || incompleteLocations.length === 0;
    if (!activeLocation || !draft) return welcomeNode;
    if (allDone && !standalone && !open) return welcomeNode;
    const modal = (
      <Modal visible={open} animationType="slide" onRequestClose={closeSetup}>
        <ScrollView
          contentContainerStyle={[
            styles.modalScroll,
            { backgroundColor: colors.pageBackground },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.modalTitle, { color: colors.text.primary }]}>
            {t('presignup.finishStoreTitle', 'Finish your store')}
          </Text>

          {allLocations.length > 1 ? (
            <BusinessLocationSelector
              testID="finish-store-location-selector"
              locations={allLocations.map((l) => ({
                id: l.locationId,
                name: nameOf(l),
                is_restaurant: l.isRestaurant,
              }))}
              selectedId={activeLocation.locationId}
              onSelect={selectLocation}
              disabled={saving}
              details={Object.fromEntries(
                allLocations.map((l) => [
                  l.locationId,
                  formatSetupStatus(
                    { ...l, completed: completedIds.includes(l.locationId) },
                    isFr
                  ),
                ])
              )}
            />
          ) : (
            <View style={[styles.rowBetween, { marginBottom: 16, gap: 8 }]}>
              <Text
                style={{
                  flex: 1,
                  fontSize: 16,
                  fontWeight: '700',
                  color: colors.text.primary,
                }}
              >
                {nameOf(activeLocation)}
              </Text>
              <LocationTypeChip isRestaurant={activeLocation.isRestaurant} />
            </View>
          )}

          {error ? (
            <Text
              accessibilityRole="alert"
              style={{ color: '#D32F2F', marginBottom: 12 }}
            >
              {error}
            </Text>
          ) : null}

          {activeDone ? (
            <View style={styles.section}>
              <View
                style={[
                  styles.rowGap,
                  { alignItems: 'center', marginBottom: 16 },
                ]}
              >
                <Icon
                  source="check-circle"
                  size={22}
                  color={colors.success.main}
                />
                <Text style={{ color: colors.text.primary }}>
                  {t('locationPicker.ready', 'This location is ready.')}
                </Text>
              </View>
              <Button
                mode="contained"
                onPress={() => manageLocation(activeLocation.locationId)}
              >
                {t('locationPicker.manage', 'Manage location settings')}
              </Button>
              <Button onPress={closeSetup} style={{ marginTop: 8 }}>
                {t('common.back', 'Back')}
              </Button>
            </View>
          ) : (
            <>
              {activeLocation.needsRestaurantChoice ? (
                <View style={styles.section}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: colors.text.primary },
                    ]}
                  >
                    {isFr
                      ? 'Cet emplacement est-il un restaurant ?'
                      : 'Is this location a restaurant?'}
                  </Text>
                  <View style={styles.rowGap}>
                    <Button
                      mode={
                        draft.isRestaurant === true ? 'contained' : 'outlined'
                      }
                      onPress={() => updateDraft({ isRestaurant: true })}
                      disabled={saving}
                    >
                      {isFr ? 'Oui' : 'Yes'}
                    </Button>
                    <Button
                      mode={
                        draft.isRestaurant === false ? 'contained' : 'outlined'
                      }
                      onPress={() => updateDraft({ isRestaurant: false })}
                      disabled={saving}
                    >
                      {isFr ? 'Non' : 'No'}
                    </Button>
                  </View>
                </View>
              ) : null}

              <View style={styles.section}>
                <Text
                  style={[styles.sectionTitle, { color: colors.text.primary }]}
                >
                  {isFr ? 'Modèle de commission' : 'Commission pricing'}
                </Text>
                <CommissionModeChoices
                  value={draft.commissionMode}
                  onChange={(commissionMode) => updateDraft({ commissionMode })}
                  country={
                    activeLocation.country ||
                    readLocationsCache()?.find(
                      (l) => l.id === activeLocation.locationId
                    )?.address?.country ||
                    status.country
                  }
                  isRestaurant={
                    draft.isRestaurant ?? activeLocation.isRestaurant
                  }
                  disabled={saving}
                  testIDs={{
                    added_to_price: 'finish-store-commission-added_to_price',
                    included_in_price: 'finish-store-commission-included_in_price',
                  }}
                />
              </View>

              <View style={styles.section}>
                <Text
                  style={[styles.sectionTitle, { color: colors.text.primary }]}
                >
                  {isFr ? 'Horaires d’ouverture' : 'Working hours'}
                </Text>
                <WorkingHoursSetupStep
                  mode={draft.hoursMode}
                  onChangeMode={(hoursMode) =>
                    updateDraft(
                      hoursMode === 'custom' && draft.hoursMode !== 'custom'
                        ? {
                            hoursMode,
                            customHours: drafts[activeLocation.locationId]
                              ?.customHoursChanged
                              ? draft.customHours
                              : resolveWorkingHoursPayload(
                                  draft.hoursMode,
                                  draft.customHours
                                ) ?? draft.customHours,
                          }
                        : { hoursMode }
                    )
                  }
                  customHours={draft.customHours}
                  onChangeCustomHours={(customHours) =>
                    updateDraft({ customHours, customHoursChanged: true })
                  }
                  isRestaurant={
                    draft.isRestaurant ?? activeLocation.isRestaurant
                  }
                  disabled={saving}
                />
              </View>

              {siblingIncompleteIds.length > 0 ? (
                <View style={[styles.rowBetween, { marginBottom: 16 }]}>
                  <Text
                    style={{
                      color: colors.text.primary,
                      flex: 1,
                      paddingRight: 12,
                    }}
                  >
                    {siblingIncompleteIds.length > 1
                      ? isFr
                        ? 'Copier les horaires et la tarification vers les autres points de vente'
                        : 'Copy hours and pricing to the other locations'
                      : isFr
                      ? 'Copier les horaires et la tarification vers l’autre point de vente'
                      : 'Copy hours and pricing to the other location'}
                  </Text>
                  <Switch
                    value={draft.copyToOther}
                    disabled={saving}
                    onValueChange={(copyToOther) =>
                      updateDraft({ copyToOther })
                    }
                    testID="finish-store-copy-to-other"
                  />
                </View>
              ) : null}

              <View style={{ gap: 10, alignSelf: 'stretch' }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: saving, busy: saving }}
                  disabled={saving}
                  onPress={() => void handleSave()}
                  testID="finish-store-setup-save"
                  style={({ pressed }) => [
                    styles.action,
                    {
                      backgroundColor: colors.primary.main,
                      borderColor: colors.primary.main,
                      opacity: saving ? 0.6 : pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color={colors.primary.contrast} />
                  ) : null}
                  <Text
                    style={[styles.actionLabel, { color: colors.primary.contrast }]}
                  >
                    {t('presignup.saveAndContinue', 'Save and continue')}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: saving }}
                  disabled={saving}
                  onPress={closeSetup}
                  testID="finish-store-setup-cancel"
                  style={({ pressed }) => [
                    styles.action,
                    {
                      borderColor: colors.primary.main,
                      backgroundColor: colors.surface,
                      opacity: saving ? 0.6 : pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[styles.actionLabel, { color: colors.primary.main }]}
                  >
                    {t('common.cancel', 'Cancel')}
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </ScrollView>
      </Modal>
    );

    if (standalone) {
      return (
        <View style={{ flex: 1, backgroundColor: colors.pageBackground }}>
          {modal}
        </View>
      );
    }

    const first = incompleteLocations[0];
    return (
      <>
        {welcomeNode}
        <View
          testID="finish-store-setup-banner"
          style={[
            styles.banner,
            {
              backgroundColor: colors.surface,
              borderColor: colors.primary.main,
            },
          ]}
        >
          <Text style={[styles.title, { color: colors.text.primary }]}>
            {t('presignup.finishStoreTitle', 'Finish your store')}
          </Text>
          <Text style={[styles.sub, { color: colors.text.secondary }]}>
            {t(
              'presignup.finishStoreSubtitle',
              'Complete these steps before publishing your first item.'
            )}
          </Text>
          <View style={[styles.list, { borderColor: colors.divider }]}>
            {allLocations.map((loc, index) => {
              const done = completedIds.includes(loc.locationId);
              const current = { ...loc, completed: done };
              const name = nameOf(loc);
              const summary = formatSetupStatus(current, isFr);
              const type = loc.isRestaurant
                ? t('locationPicker.restaurant', 'Restaurant')
                : t('locationPicker.store', 'Store');
              return (
                <Pressable
                  key={loc.locationId}
                  testID={'finish-store-location-' + loc.locationId}
                  accessibilityRole="button"
                  accessibilityLabel={name + ', ' + type + ', ' + summary}
                  onPress={() =>
                    done ? manageLocation(loc.locationId) : openSetup(loc, true)
                  }
                  style={({ pressed }) => [
                    styles.locRow,
                    index > 0
                      ? {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: colors.divider,
                        }
                      : null,
                    pressed ? { backgroundColor: colors.primaryTint } : null,
                  ]}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      numberOfLines={2}
                      style={{
                        color: colors.text.primary,
                        fontSize: 15,
                        fontWeight: '600',
                      }}
                    >
                      {name}
                    </Text>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        marginTop: 3,
                      }}
                    >
                      {done ? (
                        <Icon
                          source="check-circle"
                          size={16}
                          color={colors.success.main}
                        />
                      ) : null}
                      <Text
                        style={{
                          fontSize: 13,
                          color: done
                            ? colors.success.dark
                            : colors.text.secondary,
                        }}
                      >
                        {summary}
                      </Text>
                    </View>
                  </View>
                  <LocationTypeChip isRestaurant={loc.isRestaurant} />
                  <Icon
                    source="chevron-right"
                    size={22}
                    color={colors.text.secondary}
                  />
                </Pressable>
              );
            })}
          </View>
          <Button
            mode="contained"
            onPress={() => openSetup(first)}
            testID="finish-store-setup-open"
            style={{ marginTop: 12, borderRadius: 10 }}
          >
            {incompleteLocations.length > 1
              ? isFr
                ? 'Continuer'
                : 'Continue'
              : t('presignup.finishStoreTitle', 'Finish your store')}
          </Button>
        </View>
        {modal}
      </>
    );
  }
);

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
  },
  title: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  sub: { fontSize: 13, lineHeight: 18, marginBottom: 10 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowGap: { flexDirection: 'row', gap: 10 },
  list: { borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  locRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 64,
  },
  modalScroll: { flexGrow: 1, padding: 20, paddingTop: 56, paddingBottom: 40 },
  modalTitle: { fontSize: 22, fontWeight: '700', marginBottom: 16 },
  section: { marginBottom: 18 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  action: {
    width: '100%',
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  actionLabel: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  standalone: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
});
