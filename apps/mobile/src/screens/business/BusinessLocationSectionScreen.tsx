import React, { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from '../../components/layout/KeyboardAwareScrollView';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Button,
  HelperText,
  Switch,
  Text,
  TextInput,
} from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTheme } from '../../contexts/ThemeContext';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { SignupAddressModal } from '../../components/signup/SignupAddressModal';
import { RestaurantOption } from '../../components/business/location-edit/RestaurantOption';
import { CommissionPricingModeOption } from '../../components/business/location-edit/CommissionPricingModeOption';
import { ConfirmActionDialog } from '../../components/dialogs/ConfirmActionDialog';
import { MobilePaymentPhoneChooserSheet } from '../../components/dialogs/MobilePaymentPhoneChooserSheet';
import { MobilePaymentPhoneVerifyModal } from '../../components/dialogs/MobilePaymentPhoneVerifyModal';
import type {
  MobilePaymentPhone,
  MobilePaymentPhoneModalMode,
} from '../../types/mobilePaymentPhone';
import { TransferLocationModal } from '../../components/business/TransferLocationModal';
import { useBusinessLocationForm } from '../../hooks/business/useBusinessLocationForm';
import { useBusinessLocationOverviews } from '../../hooks/business/useBusinessLocationOverviews';
import { useProfileMe } from '../../hooks/useProfileMe';
import { businessApi } from '../../services/businessApi';
import { invalidateLocationsCache } from '../../hooks/business/useBusinessLocationsList';
import {
  confirmUnsavedLeave,
  setUnsavedEditorDirty,
} from '../../utils/unsavedLeaveGuard';
import { earnMoney } from '../../utils/agentHomeMode';
import { spacing } from '../../theme/spacing';
import { LocationEditorBack } from '../../components/business/locations/LocationEditorBack';
import { BusinessLocationSelector } from '../../components/business/locations/BusinessLocationSelector';
import { useKeyboardFieldNavigation } from '../../hooks/useKeyboardFieldNavigation';

type Props = NativeStackScreenProps<BusinessRootStackParamList, 'BusinessLocationSection'>;

export default function BusinessLocationSectionScreen(props: Props) {
  return (
    <BusinessLocationSectionContent
      key={props.route.params.locationId + ':' + props.route.params.section}
      {...props}
    />
  );
}

function BusinessLocationSectionContent({ route, navigation }: Props) {
  const { locationId, section } = route.params;
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const form = useBusinessLocationForm(locationId, navigation);
  const overviews = useBusinessLocationOverviews(section === 'stats');
  const { me } = useProfileMe();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [hideOpen, setHideOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const overview = overviews.overviews.find((row) => row.location.id === locationId);
  const allowLeave = useRef(false);

  React.useEffect(() => {
    if (form.location?.name) navigation.setOptions({ title: form.location.name });
  }, [form.location?.name, navigation]);

  const sectionDirty =
    Boolean(form.location) &&
    ((section === 'alerts' &&
      form.orderAlertPhone.trim() !== (form.location?.order_alert_phone ?? '')) ||
      (section === 'identity' &&
        (form.name !== form.location?.name ||
          form.email !== (form.location?.email ?? '') ||
          form.logoUrl !== (form.location?.logo_url ?? ''))));
  React.useEffect(() => {
    setUnsavedEditorDirty(sectionDirty);
    return () => setUnsavedEditorDirty(false);
  }, [sectionDirty]);
  React.useEffect(() => {
    const sub = navigation.addListener('beforeRemove', (event) => {
      if (allowLeave.current || !sectionDirty) return;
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
  }, [navigation, sectionDirty, t]);

  if (form.loading || !form.location) {
    return (
      <View style={{ flex: 1 }}>
        <LocationEditorBack onPress={() => navigation.goBack()} />
        <ActivityIndicator style={styles.loader} />
      </View>
    );
  }

  const backIfSaved = async (work: () => Promise<void>) => {
    try {
      await work();
      invalidateLocationsCache();
      allowLeave.current = true;
      setUnsavedEditorDirty(false);
      navigation.goBack();
    } catch {
      // Error stays on this screen.
    }
  };

  return (
    <KeyboardAwareScrollView
      avoidingViewStyle={{ flex: 1, backgroundColor: colors.background.default }}
      contentContainerStyle={styles.page}
    >
      <LocationEditorBack onPress={() => navigation.goBack()} />
      {form.existingLocations.length > 0 ? (
        <BusinessLocationSelector
          testID="section-location-selector"
          locations={form.existingLocations}
          selectedId={locationId}
          disabled={form.saving || deleting}
          onSelect={(nextId) => {
            void confirmUnsavedLeave(
              t(
                'business.locations.hub.discardChanges',
                'You have unsaved changes. Leave without saving?'
              ),
              t('common.cancel', 'Cancel'),
              t('common.leave', 'Leave')
            ).then((leave) => {
              if (!leave) return;
              setUnsavedEditorDirty(false);
              navigation.setParams({ locationId: nextId, section });
            });
          }}
        />
      ) : null}
      {form.saveError || deleteError ? (
        <HelperText type="error" visible>
          {form.saveError || deleteError}
        </HelperText>
      ) : null}
      {section === 'visibility' ? (
        <VisibilityEditor form={form} onHide={() => setHideOpen(true)} />
      ) : null}
      {section === 'alerts' ? (
        <AlertsEditor form={form} onSave={() => void backIfSaved(() => form.saveAlerts())} />
      ) : null}
      {section === 'identity' ? (
        <IdentityEditor form={form} onSave={() => void backIfSaved(() => form.saveBasics())} />
      ) : null}
      {section === 'address' ? (
        <AddressEditor form={form} />
      ) : null}
      {section === 'restaurant' ? <RestaurantOption locationId={locationId} /> : null}
      {section === 'commission-pricing' ? <CommissionPricingEditor form={form} /> : null}
      {section === 'payments' ? <PaymentsEditor form={form} /> : null}
      {section === 'customer-pay' ? <PayEditor form={form} /> : null}
      {section === 'manage' ? (
        <ManageEditor
          form={form}
          onTransfer={() => setTransferOpen(true)}
          onDelete={() => setDeleteOpen(true)}
        />
      ) : null}
      {section === 'stats' ? (
        <StatsEditor
          overview={overview}
          failed={overviews.statsFailed}
          onRetry={() => void overviews.refresh()}
          language={i18n.language}
        />
      ) : null}
      <SignupAddressModal
        visible={form.addressModalOpen}
        value={form.addressForm}
        onChange={form.setAddressForm}
        onDismiss={() => form.setAddressModalOpen(false)}
        onSave={() => {
          void form.saveAddress().then(() => {
            form.setAddressModalOpen(false);
            invalidateLocationsCache();
            navigation.goBack();
          }).catch(() => undefined);
        }}
      />
      <ConfirmActionDialog
        visible={hideOpen}
        title={t('business.locations.openClosed.hideTitle', 'Hide this location?')}
        message={t('business.locations.openClosed.showOff', "This location is hidden. Customers can't see its items or order from it until you turn it back on.")}
        cancelLabel={t('business.locations.openClosed.keepVisible', 'Keep it visible')}
        confirmLabel={t('business.locations.openClosed.hideConfirm', 'Hide it')}
        onDismiss={() => setHideOpen(false)}
        onConfirm={() => {
          setHideOpen(false);
          void form.saveActive(false);
        }}
      />
      <ConfirmActionDialog
        visible={deleteOpen}
        title={t('business.locations.deleteLocation', 'Delete location')}
        message={t(
          'business.locations.deleteConfirm',
          'Are you sure you want to delete this location? It can only be deleted if it has no items assigned.'
        )}
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('common.delete', 'Delete')}
        destructive
        loading={deleting}
        onDismiss={() => setDeleteOpen(false)}
        onConfirm={() => {
          void (async () => {
            setDeleting(true);
            try {
              await businessApi.locations.delete(locationId);
              invalidateLocationsCache();
              navigation.navigate('BusinessLocationsList');
            } catch (error: unknown) {
              setDeleteError(
                error instanceof Error
                  ? error.message
                  : t('business.locations.deleteError', 'Failed to delete location')
              );
            } finally {
              setDeleting(false);
              setDeleteOpen(false);
            }
          })();
        }}
      />
      <TransferLocationModal
        visible={transferOpen}
        location={form.location}
        businessId={me?.business?.id}
        onDismiss={() => setTransferOpen(false)}
        onSuccess={() => setTransferOpen(false)}
      />
      <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
        {t('business.locations.hub.oneSetting', 'Change only this setting, then go back.')}
      </Text>
    </KeyboardAwareScrollView>
  );
}

function VisibilityEditor({
  form,
  onHide,
}: {
  form: ReturnType<typeof useBusinessLocationForm>;
  onHide: () => void;
}) {
  const { t } = useTranslation();
  const location = form.location;
  if (!location) return null;
  return (
    <View style={styles.block}>
      <Text>{t('business.locations.openClosed.showLabel', 'Show this location to customers')}</Text>
      <Switch
        value={location.is_active}
        onValueChange={(next) => (next ? void form.saveActive(true) : onHide())}
      />
      <Text>
        {location.is_active
          ? t('business.locations.openClosed.showOn', "Customers can see this location's items and order from it.")
          : t('business.locations.openClosed.showOff', "This location is hidden. Customers can't see its items or order from it until you turn it back on.")}
      </Text>
    </View>
  );
}

function AlertsEditor({
  form,
  onSave,
}: {
  form: ReturnType<typeof useBusinessLocationForm>;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.block}>
      <TextInput
        mode="outlined"
        label={t('business.locations.hub.alerts', 'Order alerts')}
        value={form.orderAlertPhone}
        onChangeText={form.setOrderAlertPhone}
        placeholder="+237 …"
      />
      <Button mode="contained" onPress={onSave}>
        {t('business.locations.alerts.save', 'Save alerts')}
      </Button>
    </View>
  );
}

function IdentityEditor({
  form,
  onSave,
}: {
  form: ReturnType<typeof useBusinessLocationForm>;
  onSave: () => void;
}) {
  const keyboard = useKeyboardFieldNavigation([
    { name: 'name' },
    { name: 'email' },
  ]);

  const { t } = useTranslation();
  return (
    <View style={styles.block}>
      <TextInput
        {...keyboard('name')}
        mode="outlined"
        label={t('business.locations.locationName', 'Location name')}
        value={form.name}
        onChangeText={form.setName}
      />
      <TextInput
        {...keyboard('email')}
        mode="outlined"
        label={t('business.locations.basics.email', 'Contact email (optional)')}
        value={form.email}
        onChangeText={form.setEmail}
      />
      <Button mode="outlined" onPress={() => void form.pickLogo()}>
        {t('business.locations.basics.uploadLogo', 'Upload a logo')}
      </Button>
      <Button mode="contained" onPress={onSave}>
        {t('business.locations.basics.save', 'Save details')}
      </Button>
    </View>
  );
}

function AddressEditor({ form }: { form: ReturnType<typeof useBusinessLocationForm> }) {
  const { t } = useTranslation();
  const address = form.location?.address;
  const summary = [address?.address_line_1, address?.city].filter(Boolean).join(', ');
  return (
    <View style={styles.block}>
      <Text>{summary || t('business.locations.hub.noAddress', 'No address yet')}</Text>
      <Button mode="contained" onPress={() => form.setAddressModalOpen(true)}>
        {t('business.locations.editAddress', 'Edit address')}
      </Button>
    </View>
  );
}

function CommissionPricingEditor({
  form,
}: {
  form: ReturnType<typeof useBusinessLocationForm>;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [saved, setSaved] = useState(false);
  return (
    <View style={styles.block}>
      {saved && !form.saveError ? (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: colors.success.main }}
          testID="commission-pricing-saved"
        >
          {t(
            'business.locations.commissionMode.saved',
            'Commission pricing model updated for this location.'
          )}
        </Text>
      ) : null}
      <CommissionPricingModeOption
        country={form.location?.address?.country || form.addressForm.country || form.primaryCountry}
        isRestaurant={form.location?.is_restaurant === true}
        mode={form.commissionPricingMode}
        canEdit={form.canEditCommissionPricingMode}
        saving={form.saving}
        currency={form.currency}
        onSave={async (next) => {
          setSaved(false);
          try {
            await form.saveCommissionPricingMode(next);
            setSaved(true);
          } catch {
            // The form displays the error at the top of this screen.
          }
        }}
      />
    </View>
  );
}

function PaymentsEditor({ form }: { form: ReturnType<typeof useBusinessLocationForm> }) {
  const { t } = useTranslation();
  const location = form.location;
  if (!location) return null;
  if (form.isStripeRail) {
    return <Text>{t('business.locations.hub.stripePayout', 'Card payouts for this location')}</Text>;
  }
  return (
    <View style={styles.block}>
      <Text>
        {location.mobile_payment_phone?.phone_e164 ||
          t('business.locations.gettingPaid.noNumber', 'No number yet')}
      </Text>
      <Text>
        {location.mobile_payment_phone?.is_verified
          ? t('business.locations.gettingPaid.momoVerified', 'Verified. Your sales are paid out to this number.')
          : t('business.locations.hub.payoutUnverified', 'Payout number not verified')}
      </Text>
      <PayoutPhonePicker form={form} />
      <View style={styles.row}>
        <Text style={{ flex: 1 }}>
          {t('business.locations.editPage.autoShort', 'Pay out automatically')}
        </Text>
        <Switch
          value={form.autoWithdraw}
          onValueChange={(next) => {
            form.setAutoWithdraw(next);
            void form.savePayments(next);
          }}
        />
      </View>
    </View>
  );
}

function PayoutPhonePicker({ form }: { form: ReturnType<typeof useBusinessLocationForm> }) {
  const { t } = useTranslation();
  const [chooserOpen, setChooserOpen] = useState(false);
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [phoneModalMode, setPhoneModalMode] = useState<MobilePaymentPhoneModalMode>('verify');
  const [phoneModalInitial, setPhoneModalInitial] = useState<MobilePaymentPhone | null>(null);

  const linkPhone = async (phoneId: string | null) => {
    form.setMobilePaymentPhoneId(phoneId);
    await form.savePayments(undefined, phoneId);
    invalidateLocationsCache();
  };

  return (
    <>
      <Button mode="outlined" onPress={() => { void form.fetchPhones(); setChooserOpen(true); }}>
        {t('mobilePaymentPhone.setCta', 'Set mobile money number')}
      </Button>
      <MobilePaymentPhoneChooserSheet
        visible={chooserOpen}
        phones={form.phones}
        verificationMethod={form.verificationMethod}
        selectedPhoneId={form.mobilePaymentPhoneId}
        onDismiss={() => setChooserOpen(false)}
        onSelect={(phone) => {
          setChooserOpen(false);
          void linkPhone(phone.id);
        }}
        onAddNew={() => {
          setChooserOpen(false);
          setPhoneModalMode('add');
          setPhoneModalInitial(null);
          setPhoneModalOpen(true);
        }}
        onVerify={(phone) => {
          setChooserOpen(false);
          setPhoneModalMode('verify');
          setPhoneModalInitial(phone);
          setPhoneModalOpen(true);
        }}
      />
      <MobilePaymentPhoneVerifyModal
        visible={phoneModalOpen}
        mode={phoneModalMode}
        initialPhone={phoneModalInitial}
        onDismiss={() => {
          setPhoneModalOpen(false);
          setPhoneModalInitial(null);
        }}
        onCompleted={(phone) => {
          setPhoneModalOpen(false);
          void form.fetchPhones();
          void linkPhone(phone.id);
        }}
      />
    </>
  );
}

function PayEditor({ form }: { form: ReturnType<typeof useBusinessLocationForm> }) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <Text style={{ flex: 1 }}>
        {t('business.locations.payAfter.label', 'Ask customers to pay after you confirm')}
      </Text>
      <Switch
        value={form.payAtConfirm}
        onValueChange={(next) => void form.savePayAtConfirm(next)}
      />
    </View>
  );
}

function ManageEditor({
  form,
  onTransfer,
  onDelete,
}: {
  form: ReturnType<typeof useBusinessLocationForm>;
  onTransfer: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const location = form.location;
  if (!location) return null;
  return (
    <View style={styles.block}>
      {location.is_primary ? (
        <Text>{t('business.locations.more.mainCurrent', "This is your main location. It can't be deleted.")}</Text>
      ) : (
        <>
          <Button mode="outlined" onPress={() => void form.makeMain()}>
            {t('business.locations.more.makeMain', 'Make this my main location')}
          </Button>
          <Button mode="outlined" onPress={onTransfer}>
            {t('business.locations.transfer.title', 'Transfer location')}
          </Button>
          <Button mode="contained" onPress={onDelete}>
            {t('business.locations.deleteLocation', 'Delete location')}
          </Button>
        </>
      )}
    </View>
  );
}

function StatsEditor({
  overview,
  failed,
  onRetry,
  language,
}: {
  overview: ReturnType<typeof useBusinessLocationOverviews>['overviews'][number] | undefined;
  failed: boolean;
  onRetry: () => void;
  language: string;
}) {
  const { t } = useTranslation();
  if (failed || !overview?.stats) {
    return (
      <View style={styles.block}>
        <Text>{t('business.locations.overview.statsFailed', 'Numbers are unavailable right now. Pull down to try again.')}</Text>
        <Button onPress={onRetry}>{t('common.retry', 'Retry')}</Button>
      </View>
    );
  }
  const stats = overview.stats;
  const currency = overview.account?.currency || 'XAF';
  return (
    <View style={styles.block}>
      <Text>{t('business.locations.overview.last30', 'Last 30 days')}: {earnMoney(stats.sales30dAmount, currency, language)}</Text>
      <Text>{t('business.locations.overview.views7d', 'Views, 7 days')}: {stats.views7d}</Text>
      <Text>{t('business.locations.overview.items', 'Items')}: {stats.itemCount}</Text>
      <Text>{t('business.locations.overview.lowStock', 'Low stock')}: {stats.lowStockCount}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  loader: { marginTop: 48 },
  page: { padding: spacing.lg, gap: spacing.lg },
  block: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
});
