import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import {
  ActivationChecklistCard,
  type ActivationStep,
} from '../common/ActivationChecklistCard';
import type { IdDocumentStatus } from '../../hooks/useAgentVerificationStatus';
import { agentApi } from '../../services/agentApi';
import StorageService from '../../services/storage/StorageService';
import { STORAGE_KEYS } from '../../constants/storageKeys';
import { agentActivationVisibility } from '../../utils/agentActivationVisibility';

export type AgentActivationChecklistProps = {
  hasCompletedDelivery: boolean;
  completedLoading: boolean;
  completedError: string | null;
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
  onRefresh?: () => Promise<void> | void;
};

export function AgentActivationChecklist({
  hasCompletedDelivery,
  completedLoading,
  completedError,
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
  onRefresh,
}: AgentActivationChecklistProps) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const [collapsed, setCollapsed] = useState(false);
  const [availabilityDone, setAvailabilityDone] = useState(false);
  const [availabilitySettled, setAvailabilitySettled] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let active = true;
    void StorageService.getString(STORAGE_KEYS.agentWentAvailable)
      .then((v) => {
        if (active) setAvailabilityDone(!!v);
      })
      .catch(() => {
        if (active) setAvailabilityDone(false);
      })
      .finally(() => {
        if (active) setAvailabilitySettled(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const identityDone = isStripeRail
    ? true
    : isVerified || idDocumentStatus === 'approved';
  const payoutDone = isStripeRail ? !!stripeReady : hasVerifiedPhone;
  const vehicleDone = isStripeRail ? payoutDone : identityDone;

  const goDocuments = useCallback(() => {
    navigation.navigate('Documents');
  }, [navigation]);

  const goStripe = useCallback(() => {
    navigation.navigate('AgentAccounts');
  }, [navigation]);

  const goOpenOrders = useCallback(() => {
    void (async () => {
      try {
        await agentApi.agents.setAvailability(true);
        setAvailabilityDone(true);
        await StorageService.setString(STORAGE_KEYS.agentWentAvailable, '1');
      } catch {
        // Keep step incomplete when the availability API fails.
      }
      navigation.navigate('Orders', { screen: 'OrdersList', params: { filter: 'available' } });
    })();
  }, [navigation]);

  const refreshChecklist = useCallback(async () => {
    setRefreshing(true);
    try {
      if (onRefresh) await Promise.resolve(onRefresh());
      const went = await StorageService.getString(STORAGE_KEYS.agentWentAvailable);
      setAvailabilityDone(!!went);
      setAvailabilitySettled(true);
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  const steps: ActivationStep[] = useMemo(() => {
    const list: ActivationStep[] = [];
    if (!isStripeRail) {
      list.push({
        id: 'verify',
        label: t('ftue.checklist.agentVerify', 'Verify your identity'),
        done: identityDone,
        current: !identityDone,
        onPress: goDocuments,
      });
    }
    list.push(
      {
        id: 'payout',
        label: t('ftue.checklist.agentPayout', 'Add payout details'),
        done: payoutDone,
        current: identityDone && !payoutDone,
        onPress: isStripeRail ? goStripe : goDocuments,
      },
      {
        id: 'vehicle',
        label: t('ftue.checklist.agentVehicle', 'Confirm your vehicle'),
        done: vehicleDone,
        current: identityDone && payoutDone && !vehicleDone,
      },
      {
        id: 'available',
        label: t('ftue.checklist.agentAvailable', 'Go available'),
        done: availabilityDone || hasCompletedDelivery,
        current:
          identityDone &&
          payoutDone &&
          vehicleDone &&
          !availabilityDone &&
          !hasCompletedDelivery,
        onPress: goOpenOrders,
      },
      {
        id: 'first_delivery',
        label: t('ftue.checklist.agentFirstDelivery', 'Complete your first delivery'),
        done: hasCompletedDelivery,
        current:
          identityDone &&
          payoutDone &&
          vehicleDone &&
          (availabilityDone || hasCompletedDelivery) &&
          !hasCompletedDelivery,
        onPress: goOpenOrders,
      }
    );
    return list;
  }, [
    availabilityDone,
    goDocuments,
    goOpenOrders,
    goStripe,
    hasCompletedDelivery,
    identityDone,
    isStripeRail,
    payoutDone,
    t,
    vehicleDone,
  ]);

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
    completedLoading,
    completedError,
    hasCompletedDelivery,
    availabilitySettled,
    availabilityDone,
  });

  if (visibility !== 'visible') return null;

  return (
    <ActivationChecklistCard
      persona="agent"
      title={t('ftue.checklist.agentTitle', 'Activate your delivery account')}
      steps={steps}
      collapsed={collapsed}
      onToggleCollapsed={() => setCollapsed((v) => !v)}
      onRefresh={() => void refreshChecklist()}
      refreshing={refreshing}
    />
  );
}
