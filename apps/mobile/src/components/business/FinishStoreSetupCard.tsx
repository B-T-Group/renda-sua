import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Icon, Switch, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import {
  completeMobileStoreSetup,
  fetchMobileBusinessOnboardingStatus,
  fetchMobileStoreSetupStatus,
  type MobileStoreSetupLocationSummary,
  type MobileStoreSetupStatus,
} from '../../services/signupDraftService';

const HOURS_PRESETS: Record<
  'mon_sat' | 'every_day',
  Record<string, { open: string; close: string; closed?: boolean }>
> = {
  mon_sat: {
    monday: { open: '08:00', close: '18:00' },
    tuesday: { open: '08:00', close: '18:00' },
    wednesday: { open: '08:00', close: '18:00' },
    thursday: { open: '08:00', close: '18:00' },
    friday: { open: '08:00', close: '18:00' },
    saturday: { open: '09:00', close: '17:00' },
    sunday: { open: '09:00', close: '17:00', closed: true },
  },
  every_day: {
    monday: { open: '08:00', close: '20:00' },
    tuesday: { open: '08:00', close: '20:00' },
    wednesday: { open: '08:00', close: '20:00' },
    thursday: { open: '08:00', close: '20:00' },
    friday: { open: '08:00', close: '20:00' },
    saturday: { open: '08:00', close: '20:00' },
    sunday: { open: '09:00', close: '19:00' },
  },
};

function getNormalizedLocations(
  status: MobileStoreSetupStatus
): MobileStoreSetupLocationSummary[] {
  if (status.locations && status.locations.length > 0) return status.locations;
  if (!status.locationId) return [];
  return [
    {
      locationId: status.locationId,
      locationName: status.locationName || '',
      isRestaurant: status.isRestaurant,
      isPrimary: true,
      completed: status.completed,
      needsRestaurantChoice: status.needsRestaurantChoice,
      commissionPricingMode: status.commissionPricingMode,
      hoursConfirmed: status.hoursConfirmed,
    },
  ];
}

export const FinishStoreSetupCard: React.FC = observer(() => {
  const { t, i18n } = useTranslation();
  const isFr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
  const { colors } = useTheme();
  const { auth } = useStore();
  const [status, setStatus] = useState<MobileStoreSetupStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [isRestaurant, setIsRestaurant] = useState<boolean | null>(null);
  const [commissionMode, setCommissionMode] = useState<
    'net_plus_commission' | 'commission_included'
  >('net_plus_commission');
  const [hoursPreset, setHoursPreset] = useState<'mon_sat' | 'every_day'>('mon_sat');
  const [copyToOther, setCopyToOther] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showWelcomeBack, setShowWelcomeBack] = useState(() =>
    auth.consumeWelcomeBackNotice()
  );

  useEffect(() => {
    let active = true;
    void fetchMobileStoreSetupStatus()
      .then(async (res) => {
        if (!active || !res) return;
        setStatus(res);
        const locs = getNormalizedLocations(res);
        setCompletedIds(locs.filter((l) => l.completed).map((l) => l.locationId));
        if (res.missingLocation) {
          const onboarding = await fetchMobileBusinessOnboardingStatus().catch(() => null);
          if (active && onboarding?.onboardingRequired) {
            auth.startBusinessOnboarding();
            return;
          }
        }
        if (active && !res.completed && !res.missingLocation && auth.consumeOpenFinishStore()) {
          setOpen(true);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [auth]);

  const allLocations = useMemo(
    () => (status ? getNormalizedLocations(status) : []),
    [status]
  );
  const incompleteLocations = useMemo(
    () => allLocations.filter((l) => !completedIds.includes(l.locationId)),
    [allLocations, completedIds]
  );
  const activeLocation = incompleteLocations[0] ?? allLocations[0] ?? null;
  const siblingIncompleteIds = useMemo(
    () =>
      incompleteLocations
        .filter((l) => l.locationId !== activeLocation?.locationId)
        .map((l) => l.locationId),
    [activeLocation?.locationId, incompleteLocations]
  );

  useEffect(() => {
    if (!activeLocation) return;
    setIsRestaurant(
      activeLocation.needsRestaurantChoice ? null : activeLocation.isRestaurant
    );
    setCommissionMode(activeLocation.commissionPricingMode || 'net_plus_commission');
  }, [activeLocation?.locationId]);

  const handleSave = async () => {
    if (!activeLocation) return;
    if (activeLocation.needsRestaurantChoice && typeof isRestaurant !== 'boolean') {
      setError(
        t('presignup.finishStoreRestaurantRequired', 'Please choose Yes or No.')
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
      await completeMobileStoreSetup(activeLocation.locationId, {
        ...(activeLocation.needsRestaurantChoice
          ? { is_restaurant: Boolean(isRestaurant) }
          : {}),
        commission_pricing_mode: commissionMode,
        operating_hours: HOURS_PRESETS[hoursPreset],
        ...(copyIds ? { copyToLocationIds: copyIds } : {}),
      });
      const newlyCompleted = [activeLocation.locationId, ...(copyIds ?? [])];
      const nextCompleted = Array.from(new Set([...completedIds, ...newlyCompleted]));
      setCompletedIds(nextCompleted);
      if (nextCompleted.length >= allLocations.length) {
        setOpen(false);
        setStatus((prev) => (prev ? { ...prev, completed: true } : prev));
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

  if (status.completed || !activeLocation) return welcomeNode;

  return (
    <>
      {welcomeNode}
      <View
        testID="finish-store-setup-banner"
        style={[
          styles.banner,
          { backgroundColor: colors.surface, borderColor: colors.primary.main },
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
        {allLocations.map((loc) => {
          const done = completedIds.includes(loc.locationId);
          return (
            <View key={loc.locationId} style={styles.locRow}>
              <Icon
                source={done ? 'check-circle' : 'checkbox-blank-circle-outline'}
                size={18}
                color={done ? '#2E7D32' : colors.text.secondary}
              />
              <Text style={{ color: colors.text.primary, flex: 1, fontSize: 13 }}>
                {loc.locationName}
              </Text>
              <View
                style={[
                  styles.badge,
                  { borderColor: loc.isRestaurant ? '#ED6C02' : colors.primary.main },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '600',
                    color: loc.isRestaurant ? '#ED6C02' : colors.primary.main,
                  }}
                >
                  {loc.isRestaurant ? 'Restaurant' : isFr ? 'Boutique' : 'Store'}
                </Text>
              </View>
            </View>
          );
        })}
        <Button
          mode="contained"
          onPress={() => setOpen(true)}
          testID="finish-store-setup-open"
          style={{ marginTop: 10, borderRadius: 10 }}
        >
          {t('presignup.finishStoreTitle', 'Finish your store')}
        </Button>
      </View>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <ScrollView
          contentContainerStyle={[
            styles.modalScroll,
            { backgroundColor: colors.pageBackground },
          ]}
        >
          <Text style={[styles.modalTitle, { color: colors.text.primary }]}>
            {t('presignup.finishStoreTitle', 'Finish your store')}
          </Text>

          {allLocations.length > 1 ? (
            <View style={{ marginBottom: 16, gap: 6 }}>
              {allLocations.map((loc) => {
                const done = completedIds.includes(loc.locationId);
                const isCur = loc.locationId === activeLocation.locationId;
                return (
                  <View
                    key={loc.locationId}
                    style={[
                      styles.locPill,
                      {
                        borderColor: isCur ? colors.primary.main : colors.divider,
                        backgroundColor: colors.surface,
                      },
                    ]}
                  >
                    <Icon
                      source={done ? 'check-circle' : 'checkbox-blank-circle-outline'}
                      size={18}
                      color={done ? '#2E7D32' : colors.primary.main}
                    />
                    <Text
                      style={{
                        color: colors.text.primary,
                        fontWeight: isCur ? '700' : '500',
                        flex: 1,
                      }}
                    >
                      {loc.locationName}
                    </Text>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '600',
                        color: loc.isRestaurant ? '#ED6C02' : colors.primary.main,
                      }}
                    >
                      {loc.isRestaurant ? 'Restaurant' : isFr ? 'Boutique' : 'Store'}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          {error ? (
            <Text style={{ color: '#D32F2F', marginBottom: 12 }}>{error}</Text>
          ) : null}

          {activeLocation.needsRestaurantChoice ? (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>
                {isFr
                  ? 'Cet emplacement est-il un restaurant ?'
                  : 'Is this location a restaurant?'}
              </Text>
              <View style={styles.rowGap}>
                <Button
                  mode={isRestaurant === true ? 'contained' : 'outlined'}
                  onPress={() => setIsRestaurant(true)}
                >
                  {isFr ? 'Oui' : 'Yes'}
                </Button>
                <Button
                  mode={isRestaurant === false ? 'contained' : 'outlined'}
                  onPress={() => setIsRestaurant(false)}
                >
                  {isFr ? 'Non' : 'No'}
                </Button>
              </View>
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>
              {isFr ? 'Modèle de commission' : 'Commission pricing'}
            </Text>
            <View style={{ gap: 8 }}>
              <Pressable
                onPress={() => setCommissionMode('net_plus_commission')}
                style={[
                  styles.option,
                  {
                    borderColor:
                      commissionMode === 'net_plus_commission'
                        ? colors.primary.main
                        : colors.divider,
                  },
                ]}
              >
                <Text style={{ fontWeight: '700', color: colors.text.primary }}>
                  {isFr ? 'Prix net + commission' : 'Net price + commission'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setCommissionMode('commission_included')}
                style={[
                  styles.option,
                  {
                    borderColor:
                      commissionMode === 'commission_included'
                        ? colors.primary.main
                        : colors.divider,
                  },
                ]}
              >
                <Text style={{ fontWeight: '700', color: colors.text.primary }}>
                  {isFr ? 'Commission incluse' : 'Commission included'}
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>
              {isFr ? 'Horaires d’ouverture' : 'Working hours'}
            </Text>
            <View style={styles.rowGap}>
              <Button
                mode={hoursPreset === 'mon_sat' ? 'contained' : 'outlined'}
                onPress={() => setHoursPreset('mon_sat')}
              >
                {isFr ? 'Lun–Sam' : 'Mon–Sat'}
              </Button>
              <Button
                mode={hoursPreset === 'every_day' ? 'contained' : 'outlined'}
                onPress={() => setHoursPreset('every_day')}
              >
                {isFr ? 'Tous les jours' : 'Every day'}
              </Button>
            </View>
          </View>

          {siblingIncompleteIds.length > 0 ? (
            <View style={[styles.rowBetween, { marginBottom: 16 }]}>
              <Text style={{ color: colors.text.primary, flex: 1, paddingRight: 12 }}>
                {isFr
                  ? 'Copier les horaires et la tarification vers l’autre boutique'
                  : 'Copy hours and pricing to the other location'}
              </Text>
              <Switch
                value={copyToOther}
                onValueChange={setCopyToOther}
                testID="finish-store-copy-to-other"
              />
            </View>
          ) : null}

          <View style={styles.rowGap}>
            <Button mode="outlined" onPress={() => setOpen(false)} disabled={saving}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button
              mode="contained"
              loading={saving}
              disabled={saving}
              onPress={() => void handleSave()}
              testID="finish-store-setup-save"
            >
              {t('presignup.saveAndContinue', 'Save and continue')}
            </Button>
          </View>
        </ScrollView>
      </Modal>
    </>
  );
});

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
  locRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  modalScroll: { flexGrow: 1, padding: 20, paddingTop: 56 },
  modalTitle: { fontSize: 22, fontWeight: '700', marginBottom: 16 },
  locPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  section: { marginBottom: 18 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  option: { borderWidth: 1.2, borderRadius: 10, padding: 12 },
});
