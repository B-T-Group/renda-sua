import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Icon, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import {
  completeMobileStoreSetup,
  fetchMobileStoreSetupStatus,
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

export const FinishStoreSetupCard: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [status, setStatus] = useState<MobileStoreSetupStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [isRestaurant, setIsRestaurant] = useState<boolean | null>(null);
  const [commissionMode, setCommissionMode] = useState<
    'net_plus_commission' | 'commission_included'
  >('net_plus_commission');
  const [hoursPreset, setHoursPreset] = useState<'mon_sat' | 'every_day'>('mon_sat');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchMobileStoreSetupStatus()
      .then((res) => {
        if (!active || !res) return;
        setStatus(res);
        setIsRestaurant(res.needsRestaurantChoice ? null : res.isRestaurant);
        setCommissionMode(res.commissionPricingMode || 'net_plus_commission');
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (!status || status.completed || !status.locationId) return null;

  const handleSave = async () => {
    if (status.needsRestaurantChoice && typeof isRestaurant !== 'boolean') {
      setError(
        t('presignup.finishStoreRestaurantRequired', 'Please choose Yes or No.')
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await completeMobileStoreSetup(status.locationId!, {
        ...(status.needsRestaurantChoice ? { is_restaurant: Boolean(isRestaurant) } : {}),
        commission_pricing_mode: commissionMode,
        operating_hours: HOURS_PRESETS[hoursPreset],
      });
      setOpen(false);
      setStatus({ ...status, completed: true });
    } catch (e: unknown) {
      setError(
        (e as Error)?.message ||
          t('presignup.finishStoreSaveError', 'Could not save store setup.')
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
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
        <View style={styles.checkRow}>
          <Icon source="check-circle-outline" size={18} color="#16A34A" />
          <Text style={{ color: colors.text.primary, flex: 1 }}>
            {t(
              'presignup.finishStoreDoneBasics',
              'Activities, business name and store address'
            )}
          </Text>
        </View>
        {status.needsRestaurantChoice && (
          <View style={styles.checkRow}>
            <Icon source="checkbox-blank-circle-outline" size={18} color={colors.text.secondary} />
            <Text style={{ color: colors.text.primary, flex: 1 }}>
              {t('presignup.finishStoreStepRestaurant', 'Confirm restaurant type')}
            </Text>
          </View>
        )}
        <View style={styles.checkRow}>
          <Icon source="checkbox-blank-circle-outline" size={18} color={colors.text.secondary} />
          <Text style={{ color: colors.text.primary, flex: 1 }}>
            {t('presignup.finishStoreStepCommission', 'Commission pricing')}
          </Text>
        </View>
        <View style={styles.checkRow}>
          <Icon source="checkbox-blank-circle-outline" size={18} color={colors.text.secondary} />
          <Text style={{ color: colors.text.primary, flex: 1 }}>
            {t('presignup.finishStoreStepHours', 'Working hours')}
          </Text>
        </View>
        <Button
          mode="contained"
          onPress={() => setOpen(true)}
          style={{ marginTop: 10 }}
        >
          {t('presignup.finishStoreTitle', 'Finish your store')}
        </Button>
      </View>

      <Modal visible={open} animationType="slide" onRequestClose={() => !saving && setOpen(false)}>
        <ScrollView
          contentContainerStyle={[
            styles.modalBody,
            { backgroundColor: colors.background },
          ]}
        >
          <Text style={[styles.modalTitle, { color: colors.text.primary }]}>
            {t('presignup.finishStoreTitle', 'Finish your store')}
          </Text>
          <Text style={[styles.sub, { color: colors.text.secondary }]}>
            {t(
              'presignup.finishStoreSubtitle',
              'Complete these steps before publishing your first item.'
            )}
          </Text>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {status.needsRestaurantChoice && (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>
                {t('presignup.finishStoreRestaurantQuestion', 'Is this store a restaurant?')}
              </Text>
              <View style={styles.row}>
                {[
                  { label: t('common.yes', 'Yes'), val: true },
                  { label: t('common.no', 'No'), val: false },
                ].map((opt) => (
                  <Pressable
                    key={String(opt.val)}
                    onPress={() => {
                      setIsRestaurant(opt.val);
                      setError(null);
                    }}
                    style={[
                      styles.choiceBtn,
                      {
                        borderColor:
                          isRestaurant === opt.val ? colors.primary.main : colors.divider,
                        backgroundColor: colors.surface,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.text.primary, fontWeight: '600' }}>
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>
              {t('presignup.finishStoreStepCommission', 'Commission pricing')}
            </Text>
            {(
              [
                {
                  id: 'net_plus_commission',
                  label: t(
                    'presignup.commissionAdded',
                    'Add commission on top of my price'
                  ),
                },
                {
                  id: 'commission_included',
                  label: t(
                    'presignup.commissionIncluded',
                    'Include commission inside my price'
                  ),
                },
              ] as const
            ).map((opt) => (
              <Pressable
                key={opt.id}
                onPress={() => setCommissionMode(opt.id)}
                style={[
                  styles.optionCard,
                  {
                    borderColor:
                      commissionMode === opt.id ? colors.primary.main : colors.divider,
                    backgroundColor: colors.surface,
                  },
                ]}
              >
                <Text style={{ color: colors.text.primary, fontWeight: '600' }}>
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>
              {t('presignup.finishStoreStepHours', 'Working hours')}
            </Text>
            {(
              [
                {
                  id: 'mon_sat',
                  label: t('presignup.hoursMonSat', 'Monday to Saturday (08:00–18:00)'),
                },
                {
                  id: 'every_day',
                  label: t('presignup.hoursEveryDay', 'Every day (08:00–20:00)'),
                },
              ] as const
            ).map((opt) => (
              <Pressable
                key={opt.id}
                onPress={() => setHoursPreset(opt.id)}
                style={[
                  styles.optionCard,
                  {
                    borderColor:
                      hoursPreset === opt.id ? colors.primary.main : colors.divider,
                    backgroundColor: colors.surface,
                  },
                ]}
              >
                <Text style={{ color: colors.text.primary, fontWeight: '600' }}>
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Button
            mode="contained"
            loading={saving}
            disabled={saving}
            onPress={() => void handleSave()}
            style={{ marginTop: 12 }}
          >
            {t('presignup.saveAndContinue', 'Save and continue')}
          </Button>
          <Button
            mode="text"
            disabled={saving}
            onPress={() => setOpen(false)}
            style={{ marginTop: 6 }}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
        </ScrollView>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
  },
  title: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  sub: { fontSize: 13, marginBottom: 10 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  modalBody: { padding: 24, paddingTop: 56, flexGrow: 1 },
  modalTitle: { fontSize: 22, fontWeight: '700', marginBottom: 6 },
  section: { marginBottom: 18 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  row: { flexDirection: 'row', gap: 10 },
  choiceBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  optionCard: {
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
  },
  errorText: { color: '#DC2626', marginBottom: 12, fontWeight: '600' },
});
