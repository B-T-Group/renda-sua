import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import type { IdDocumentStatus } from '../../hooks/useAgentVerificationStatus';
import { agentApi } from '../../services/agentApi';
import {
  getCachedVehicleTypes,
  getVehicleTypes,
  saveAgentVehicle,
  type VehicleType,
} from '../../services/agentVehicleApi';
import {
  agentActivationVisibility,
  isAgentVehicleConfirmed,
  type AgentActivationVisibility,
} from '../../utils/agentActivationVisibility';
import {
  updateAgentActivationProgress,
  useAgentActivationProgress,
} from '../../utils/agentActivationStorage';
import { notifyAgentAvailabilityChanged } from '../../hooks/useAgentAvailability';
import { useAgentLocationOptional } from '../../contexts/AgentLocationContext';
import { isOsForegroundLocationGranted } from '../../utils/agentLocationFeatures';
import { useTheme } from '../../contexts/ThemeContext';
import {
  trackChecklistStepCompleted,
  trackChecklistViewed,
} from '../../utils/ftueAnalytics';

export type AgentActivationChecklistProps = {
  userId: string;
  agentId: string;
  vehicleTypeId?: string | null;
  isVerified: boolean;
  idDocumentStatus: IdDocumentStatus;
  verificationLoading: boolean;
  verificationError: string | null;
  isStripeRail: boolean;
  stripeReady: boolean;
  stripeSettled: boolean;
  stripeError: string | null;
  hasVerifiedPhone: boolean;
  phonesSettled: boolean;
  phonesError: string | null;
  onSetupStripe: () => Promise<boolean | void>;
  onSetupMobileMoney: () => void | Promise<void>;
  onRefresh?: () => Promise<void> | void;
  onVehicleSaved?: (vehicleTypeId: string) => void;
  onVisibilityChange?: (visibility: AgentActivationVisibility) => void;
};

type StepId = 'verify' | 'payout' | 'vehicle' | 'available';
type Step = { id: StepId; label: string; done: boolean };

const VEHICLE_ORDER = [
  'wheeler_2',
  'wheeler_3',
  'wheeler_4',
  'van',
  'truck',
  'bus',
  'other',
];

function useVehicleLabel() {
  const { t } = useTranslation();
  return (vehicle: VehicleType): string => {
    switch (vehicle.id) {
      case 'wheeler_2':
        return t(
          'ftue.agentActivation.vehicles.wheeler_2',
          'Bicycle or motorcycle'
        );
      case 'wheeler_3':
        return t('ftue.agentActivation.vehicles.wheeler_3', 'Three-wheeler');
      case 'wheeler_4':
        return t('ftue.agentActivation.vehicles.wheeler_4', 'Car');
      case 'van':
        return t('ftue.agentActivation.vehicles.van', 'Van');
      case 'truck':
        return t('ftue.agentActivation.vehicles.truck', 'Truck');
      case 'bus':
        return t('ftue.agentActivation.vehicles.bus', 'Bus');
      case 'other':
        return t('ftue.agentActivation.vehicles.other', 'Other');
      default:
        return vehicle.comment || vehicle.id;
    }
  };
}

export function AgentActivationChecklist(props: AgentActivationChecklistProps) {
  const {
    userId,
    agentId,
    vehicleTypeId,
    isVerified,
    idDocumentStatus,
    verificationLoading,
    verificationError,
    isStripeRail,
    stripeReady,
    stripeSettled,
    stripeError,
    hasVerifiedPhone,
    phonesSettled,
    phonesError,
    onSetupStripe,
    onSetupMobileMoney,
    onRefresh,
    onVehicleSaved,
    onVisibilityChange,
  } = props;
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { colors, spacing, shadows, swiftRadius } = useTheme();
  const location = useAgentLocationOptional();
  const vehicleLabel = useVehicleLabel();
  const { progress, settled } = useAgentActivationProgress(userId);

  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<{ step: StepId; message: string } | null>(
    null
  );
  const [selectedVehicle, setSelectedVehicle] = useState<string | null>(null);
  const [vehicles, setVehicles] = useState<VehicleType[] | null>(() =>
    getCachedVehicleTypes()
  );
  const [vehiclesLoading, setVehiclesLoading] = useState(false);
  const [vehiclesError, setVehiclesError] = useState(false);
  const [locationBlocked, setLocationBlocked] = useState(false);
  const [localSavedVehicle, setLocalSavedVehicle] = useState<string | null>(
    null
  );

  const identityDone =
    isStripeRail || isVerified || idDocumentStatus === 'approved';
  const payoutDone = isStripeRail ? !!stripeReady : hasVerifiedPhone;
  const confirmedVehicle = localSavedVehicle ?? progress.confirmedVehicle;
  const vehicleDone = isAgentVehicleConfirmed({
    vehicleTypeId,
    confirmedVehicle,
  });

  const visibility = agentActivationVisibility({
    verificationLoading,
    verificationError,
    isVerified,
    idDocumentStatus,
    stripeSettled,
    stripeError,
    isStripeRail,
    stripeReady,
    phonesSettled,
    phonesError,
    hasVerifiedPhone,
    availabilitySettled: settled,
    availabilityDone: progress.available,
    vehicleTypeId,
    confirmedVehicle,
  });

  const steps: Step[] = [];
  if (!isStripeRail) {
    steps.push({
      id: 'verify',
      label: t('ftue.checklist.agentVerify', 'Verify your identity'),
      done: identityDone,
    });
  }
  steps.push(
    {
      id: 'payout',
      label: t('ftue.agentActivation.payoutTitle', 'Set up payouts'),
      done: payoutDone,
    },
    {
      id: 'vehicle',
      label: t('ftue.checklist.agentVehicle', 'Confirm your vehicle'),
      done: vehicleDone,
    },
    {
      id: 'available',
      label: t('ftue.checklist.agentAvailable', 'Go available'),
      done: progress.available,
    }
  );
  const currentIndex = steps.findIndex((step) => !step.done);
  const current = currentIndex >= 0 ? steps[currentIndex] : null;
  const currentId = current?.id;

  useEffect(() => {
    onVisibilityChange?.(visibility);
  }, [onVisibilityChange, visibility]);

  useEffect(() => {
    if (visibility === 'hidden' && !progress.completed) {
      void updateAgentActivationProgress(userId, { completed: true }).catch(
        () => undefined
      );
    }
  }, [progress.completed, userId, visibility]);

  const viewed = useRef(false);
  useEffect(() => {
    if (visibility === 'visible' && !viewed.current) {
      viewed.current = true;
      trackChecklistViewed('agent');
    }
  }, [visibility]);

  const loadVehicles = useCallback(async () => {
    setVehiclesLoading(true);
    setVehiclesError(false);
    try {
      const list = await getVehicleTypes();
      setVehicles(list);
    } catch {
      setVehiclesError(true);
    } finally {
      setVehiclesLoading(false);
    }
  }, []);

  const vehicleStepActive = visibility === 'visible' && currentId === 'vehicle';
  useEffect(() => {
    if (vehicleStepActive && !vehicles) void loadVehicles();
  }, [loadVehicles, vehicleStepActive, vehicles]);

  const run = async (
    step: StepId,
    failure: string,
    action: () => Promise<void>
  ) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch {
      setError({ step, message: failure });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const locationOff =
    !!location?.enabled &&
    !(location.isTrackingActive && location.consent === 'accepted');

  const goAvailable = async () => {
    if (locationOff && location) {
      // Let the user retry location through the existing disclosure.
      const result = await location.promptPermissionsWithDisclosure();
      if (result !== 'completed' || !(await isOsForegroundLocationGranted())) {
        setLocationBlocked(true);
        return;
      }
      setLocationBlocked(false);
    }
    const res = await agentApi.agents.setAvailability(true);
    if (!res?.success || res.agent?.is_available === false) {
      throw new Error('Failed to set availability');
    }
    notifyAgentAvailabilityChanged(true);
    await updateAgentActivationProgress(userId, { available: true });
    trackChecklistStepCompleted('agent', 'available');
  };

  const onPrimary = () => {
    if (!current) return;
    switch (current.id) {
      case 'verify':
        if (idDocumentStatus === 'pending') {
          void run(
            'verify',
            t(
              'ftue.agentActivation.refreshError',
              'Could not check your status. Try again.'
            ),
            async () => {
              await onRefresh?.();
            }
          );
        } else {
          navigation.navigate('Documents');
        }
        return;
      case 'payout':
        void run(
          'payout',
          t(
            'ftue.agentActivation.payoutError',
            'Could not open payout setup. Check your connection and try again.'
          ),
          async () => {
            if (isStripeRail) {
              const result = await onSetupStripe();
              if (result === false) throw new Error('Stripe onboarding failed');
            } else {
              await onSetupMobileMoney();
            }
          }
        );
        return;
      case 'vehicle':
        if (!selectedVehicle) return;
        void run(
          'vehicle',
          t(
            'ftue.agentActivation.vehicleSaveError',
            'Could not save your vehicle. Try again.'
          ),
          async () => {
            const saved = await saveAgentVehicle(agentId, selectedVehicle);
            onVehicleSaved?.(saved);
            try {
              await updateAgentActivationProgress(userId, {
                confirmedVehicle: saved,
              });
            } catch (e) {
              // A specific vehicle is already persisted on the server. "Other"
              // needs the local confirmation to distinguish it from the default.
              if (saved === 'other') throw e;
            }
            setLocalSavedVehicle(saved);
            trackChecklistStepCompleted('agent', 'vehicle');
          }
        );
        return;
      case 'available':
        void run(
          'available',
          t(
            'ftue.agentActivation.availableError',
            'Could not make you available. Check your connection and try again.'
          ),
          goAvailable
        );
        return;
    }
  };

  if (visibility !== 'visible' || !current) return null;

  let description = '';
  let actionLabel = '';
  let icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'] =
    'bank-outline';
  switch (current.id) {
    case 'verify':
      icon = 'card-account-details-outline';
      if (idDocumentStatus === 'pending') {
        description = t(
          'ftue.agentActivation.verifyPending',
          'We received your ID. You can continue once it has been approved.'
        );
        actionLabel = t('ftue.agentActivation.checkStatus', 'Check status');
      } else {
        description =
          idDocumentStatus === 'rejected'
            ? t(
                'ftue.agentActivation.verifyRejected',
                'Your ID was not approved. Upload a valid government ID to continue.'
              )
            : t(
                'ftue.agentActivation.verifyBody',
                'Upload a valid government ID to start delivering.'
              );
        actionLabel = t(
          'ftue.agentActivation.verifyAction',
          'Verify your identity'
        );
      }
      break;
    case 'payout':
      icon = isStripeRail ? 'bank-outline' : 'cellphone';
      description = isStripeRail
        ? t(
            'ftue.agentActivation.stripeBody',
            'Connect your bank account with Stripe to receive your earnings.'
          )
        : t(
            'ftue.agentActivation.momoBody',
            'Add and verify your Mobile Money number to receive your earnings.'
          );
      actionLabel = t('ftue.agentActivation.payoutTitle', 'Set up payouts');
      break;
    case 'vehicle':
      icon = 'motorbike';
      description = t(
        'ftue.agentActivation.vehicleBody',
        'Choose the vehicle you will use for deliveries.'
      );
      actionLabel = t('ftue.agentActivation.vehicleAction', 'Confirm vehicle');
      break;
    case 'available':
      icon = 'map-marker-outline';
      description = locationOff
        ? t(
            'ftue.agentActivation.locationBody',
            'Turn on location sharing so you can receive and claim deliveries near you.'
          )
        : t(
            'ftue.agentActivation.availableBody',
            'Go available to start receiving delivery offers.'
          );
      actionLabel = locationOff
        ? t(
            'ftue.agentActivation.enableLocationAction',
            'Enable location and go available'
          )
        : t('ftue.checklist.agentAvailable', 'Go available');
      break;
  }

  const sortedVehicles = vehicles
    ? [...vehicles].sort((a, b) => {
        const ai = VEHICLE_ORDER.indexOf(a.id);
        const bi = VEHICLE_ORDER.indexOf(b.id);
        return (
          (ai < 0 ? VEHICLE_ORDER.length : ai) -
          (bi < 0 ? VEHICLE_ORDER.length : bi)
        );
      })
    : [];

  const disabled =
    busy ||
    (current.id === 'vehicle' &&
      (!selectedVehicle || vehiclesLoading || vehiclesError)) ||
    (current.id === 'available' &&
      !!location?.enabled &&
      location.consentLoading);

  return (
    <View
      testID="agent-activation-checklist"
      style={[
        styles.card,
        shadows.sm,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          ...swiftRadius.card,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <Text
        variant="titleMedium"
        style={{ color: colors.text.primary, fontWeight: '700' }}
      >
        {t('ftue.agentActivation.title', 'Get ready to deliver')}
      </Text>
      <Text
        variant="bodySmall"
        style={{ color: colors.primary.main, fontWeight: '600', marginTop: 8 }}
      >
        {t('ftue.agentActivation.progress', {
          defaultValue: 'Step {{current}} of {{total}}',
          current: currentIndex + 1,
          total: steps.length,
        })}
      </Text>
      <View
        style={styles.progress}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {steps.map((step) => (
          <View
            key={step.id}
            style={[
              styles.progressSegment,
              {
                backgroundColor: step.done
                  ? colors.primary.main
                  : step.id === current.id
                  ? colors.primary.light
                  : colors.divider,
              },
            ]}
          />
        ))}
      </View>

      <View style={styles.active}>
        <View style={styles.activeHeading}>
          <View style={[styles.icon, { backgroundColor: colors.primaryTint }]}>
            <MaterialCommunityIcons
              name={icon}
              size={24}
              color={colors.primary.main}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              variant="labelSmall"
              style={{
                color: colors.primary.main,
                fontWeight: '700',
                textTransform: 'uppercase',
              }}
            >
              {t('ftue.agentActivation.nextUp', 'Next up')}
            </Text>
            <Text
              variant="titleLarge"
              style={{ color: colors.text.primary, fontWeight: '700' }}
            >
              {current.label}
            </Text>
          </View>
        </View>
        <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
          {description}
        </Text>

        {current.id === 'vehicle' ? (
          vehiclesLoading ? (
            <View style={styles.loading}>
              <ActivityIndicator size="small" color={colors.primary.main} />
              <Text
                variant="bodySmall"
                style={{ color: colors.text.secondary }}
              >
                {t('ftue.agentActivation.vehicleLoading', 'Loading vehicles…')}
              </Text>
            </View>
          ) : vehiclesError ? (
            <View style={{ gap: 8 }}>
              <Text
                accessibilityRole="alert"
                variant="bodyMedium"
                style={{ color: colors.error.main }}
              >
                {t(
                  'ftue.agentActivation.vehicleLoadError',
                  'Could not load vehicles. Try again.'
                )}
              </Text>
              <Button mode="outlined" onPress={() => void loadVehicles()}>
                {t('ftue.agentActivation.retry', 'Try again')}
              </Button>
            </View>
          ) : (
            <View style={styles.vehicles} accessibilityRole="radiogroup">
              {sortedVehicles.map((vehicle) => {
                const selected = selectedVehicle === vehicle.id;
                return (
                  <Pressable
                    key={vehicle.id}
                    testID={'agent-vehicle-' + vehicle.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected, disabled: busy }}
                    disabled={busy}
                    onPress={() => setSelectedVehicle(vehicle.id)}
                    style={[
                      styles.vehicle,
                      {
                        borderColor: selected
                          ? colors.primary.main
                          : colors.divider,
                        backgroundColor: selected
                          ? colors.primaryTint
                          : colors.surface,
                      },
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={selected ? 'radiobox-marked' : 'radiobox-blank'}
                      size={20}
                      color={
                        selected ? colors.primary.main : colors.text.secondary
                      }
                    />
                    <Text
                      variant="bodyMedium"
                      style={{
                        flex: 1,
                        color: selected
                          ? colors.primary.main
                          : colors.text.primary,
                        fontWeight: selected ? '600' : '400',
                      }}
                    >
                      {vehicleLabel(vehicle)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )
        ) : null}

        {error && error.step === current.id ? (
          <Text
            accessibilityRole="alert"
            variant="bodyMedium"
            style={{ color: colors.error.main }}
          >
            {error.message}
          </Text>
        ) : null}

        {current.id === 'available' && locationBlocked && locationOff ? (
          <View style={{ gap: 4 }}>
            <Text
              accessibilityRole="alert"
              variant="bodyMedium"
              style={{ color: colors.text.secondary }}
            >
              {t(
                'ftue.agentActivation.locationBlocked',
                'Location sharing is still off. Turn it on in your settings, then come back here to go available.'
              )}
            </Text>
            <Button
              mode="text"
              disabled={busy}
              onPress={() => {
                if (location?.consent === 'accepted') {
                  void Linking.openSettings();
                } else {
                  navigation.navigate('AgentLocationTracking');
                }
              }}
            >
              {t(
                'ftue.agentActivation.locationSettings',
                'Open location settings'
              )}
            </Button>
          </View>
        ) : null}

        <Button
          mode="contained"
          testID="agent-activation-primary"
          onPress={onPrimary}
          loading={busy}
          disabled={disabled}
          buttonColor={colors.primary.main}
          textColor={colors.primary.contrast}
          contentStyle={{ minHeight: 46 }}
        >
          {actionLabel}
        </Button>
      </View>

      <View style={[styles.remaining, { borderTopColor: colors.divider }]}>
        {steps
          .filter((step) => step.id !== current.id)
          .map((step) => (
            <View key={step.id} style={styles.stepRow}>
              <MaterialCommunityIcons
                name={step.done ? 'check-circle' : 'circle-outline'}
                size={18}
                color={step.done ? colors.success.main : colors.text.secondary}
              />
              <Text
                variant="bodyMedium"
                style={{
                  flex: 1,
                  color: step.done
                    ? colors.text.secondary
                    : colors.text.primary,
                }}
              >
                {step.label}
              </Text>
              <Text
                variant="bodySmall"
                style={{ color: colors.text.secondary }}
              >
                {step.done
                  ? t('ftue.agentActivation.done', 'Done')
                  : t('ftue.agentActivation.later', 'Later')}
              </Text>
            </View>
          ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1 },
  progress: { flexDirection: 'row', gap: 5, marginTop: 8 },
  progressSegment: { flex: 1, height: 4, borderRadius: 2 },
  active: { marginTop: 18, gap: 14 },
  activeHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  vehicles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  vehicle: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  remaining: { borderTopWidth: 1, marginTop: 18, paddingTop: 14, gap: 10 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
