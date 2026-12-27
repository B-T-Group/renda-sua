import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Button, RadioButton, SegmentedButtons, Text, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AgentAgreementIllustration } from '../../components/illustrations/AgentAgreementIllustration';
import { SearchablePickerModal, type PickerRow } from '../../components/forms/SearchablePickerModal';
import { DatePickerField, localToday } from '../../components/forms/DatePickerField';
import { useTheme } from '../../contexts/ThemeContext';
import { filterSignupEnabledCountries, useSupportedCountries } from '../../hooks/useSupportedCountries';
import { useLanguage } from '../../hooks/useLanguage';
import { useProfileMe } from '../../hooks/useProfileMe';
import {
  AGENT_CONTRACT_ACTIVITIES,
  AGENT_CONTRACT_ID_TYPES,
  agentContractApi,
  type AgentContractActivity,
  type AgentContractIdType,
  type AgentContractStatus,
} from '../../services/agentContractApi';
import { agentApi } from '../../services/agentApi';
import { openAgentDashboard } from '../../navigation/rootNavigationRef';
import { SignatureCheckPanel } from '../../components/agent/SignatureCheckPanel';
import { waitForAgentSignature, type SignatureCheckResult } from '../../utils/waitForAgentSignature';
import {
  agentAgreementEnsureBody,
  canSendAgentAgreement,
  savedAgentAgreementActivity,
} from '../../utils/agentAgreementSendGate';
import { spacing } from '../../theme';
import { useKeyboardFieldNavigation } from '../../hooks/useKeyboardFieldNavigation';

export default function AgentAgreementScreen({ onEntered }: { onEntered?: () => void }) {
  const { t, i18n } = useTranslation();
  const { changeLanguage } = useLanguage();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [status, setStatus] = useState<AgentContractStatus | null>(null);
  const [draft, setDraft] = useState<DetailDraft>(emptyDraft());
  const [language, setLanguage] = useState<'en' | 'fr' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [notSignedYet, setNotSignedYet] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await agentContractApi.status();
      setStatus(res.data);
      setError(null);
    } catch (err: any) {
      setError(err?.message || t('agentContract.loadError', 'Could not load the agreement.'));
    }
  }, [t]);

  const contractLanguage = chosenLanguage(language, status, i18n.language);
  const needs = fieldNeeds(status, contractLanguage);
  // One profile request serves both the default nationality and the saved activity.
  const profileEnabled = Boolean(
    status && !status.signed && (needs.needsNationality || needs.needsActivity)
  );
  const {
    me,
    loading: profileLoading,
    syncFromCache,
  } = useProfileMe(profileEnabled);
  const profileSync = useRef(syncFromCache);
  profileSync.current = syncFromCache;

  useFocusEffect(
    useCallback(() => {
      void load();
      // Pick up a focus change saved on another screen without another request.
      profileSync.current();
    }, [load])
  );

  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<SignatureCheckResult | null>(null);
  const cancelled = useRef(false);
  const polls = useRef(0);
  useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
    };
  }, []);
  const leave = useCallback(() => openAgentDashboard(onEntered), [onEntered]);
  const refresh = async () => {
    setNotSignedYet(false);
    setChecking(true);
    setCheckResult(null);
    polls.current = 0;
    const result = await waitForAgentSignature(
      async () => {
        polls.current += 1;
        const res =
          polls.current % 5 === 1 ? await agentContractApi.refresh() : await agentContractApi.status();
        setStatus(res.data);
        return { signed: res.data.signed, status: res.data.status };
      },
      { isCancelled: () => cancelled.current }
    );
    if (!result) {
      setChecking(false);
      return;
    }
    if (result.signed) {
      setChecking(false);
      leave();
      return;
    }
    setCheckResult(result);
  };
  const resumeSigning = () => {
    setChecking(false);
    setCheckResult(null);
    void run(() => agentContractApi.resend());
  };

  useEffect(() => {
    if (status?.signed) leave();
  }, [leave, status?.signed]);
  const savedActivity = savedAgentAgreementActivity(me?.agent);
  const effectiveDraft = savedActivity
    ? { ...draft, activity: savedActivity }
    : draft;
  const activityPending =
    needs.needsActivity && !me && (profileLoading || !profileEnabled);
  const waiting = status?.status === 'sent' || status?.status === 'viewed';

  useEffect(() => {
    if (appLocale(i18n.language) === contractLanguage) return;
    void changeLanguage(contractLanguage);
  }, [changeLanguage, contractLanguage, i18n.language]);

  const selectLanguage = (next: 'en' | 'fr') => {
    setLanguage(next);
    void savePreferredLanguage(next);
  };

  const patch = (next: Partial<DetailDraft>) => setDraft((current) => ({ ...current, ...next }));

  const send = () => {
    if (activityPending) return;
    setNotSignedYet(false);
    void run(() => agentContractApi.ensure(agentAgreementEnsureBody(contractLanguage, needs, effectiveDraft)));
  };

  const run = async (call: () => Promise<{ data: AgentContractStatus }>) => {
    setLoading(true);
    try {
      const res = await call();
      setStatus(res.data);
      setError(null);
    } catch (err: any) {
      setError(err?.message || t('agentContract.loadError', 'Could not load the agreement.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.page,
        { backgroundColor: colors.pageBackground, paddingBottom: insets.bottom + spacing.lg },
      ]}
    >
      <AgentAgreementIllustration label={t('agentContract.illustration', 'Agent agreement')} />
      <Text variant="headlineSmall">{t('agentContract.title', 'Sign your agent agreement')}</Text>
      <Text variant="bodyMedium">
        {t(
          'agentContract.body',
          'Read and sign your agent agreement. You can then claim deliveries and earn commissions.'
        )}
      </Text>
      {error ? <Text style={{ color: colors.error.main }}>{error}</Text> : null}
      {checking && !status?.signed ? (
        <SignatureCheckPanel
          result={checkResult}
          busy={loading}
          onCheckAgain={() => void refresh()}
          onResume={resumeSigning}
        />
      ) : status?.signed ? (
        <Button mode="contained" onPress={leave}>
          {t('agentContract.back', 'Return to dashboard')}
        </Button>
      ) : (
        <AgreementForm
          status={status}
          waiting={waiting}
          loading={loading}
          notSignedYet={notSignedYet}
          draft={effectiveDraft}
          language={contractLanguage}
          needs={needs}
          hideActivity={Boolean(savedActivity) || activityPending}
          activityPending={activityPending}
          profileCountry={me?.country}
          onDraft={patch}
          onLanguage={selectLanguage}
          onSend={send}
          onResend={() => void run(() => agentContractApi.resend())}
          onRefresh={() => void refresh()}
          onProfile={() => navigation.navigate('Profile')}
        />
      )}
    </ScrollView>
  );
}

type FieldNeeds = ReturnType<typeof fieldNeeds>;
type DetailDraft = {
  nationality: string;
  idType: AgentContractIdType | '';
  idNumber: string;
  idIssueDate: string;
  idExpiryDate: string;
  activity: AgentContractActivity | '';
};

function emptyDraft(): DetailDraft {
  return {
    nationality: '',
    idType: '',
    idNumber: '',
    idIssueDate: '',
    idExpiryDate: '',
    activity: '',
  };
}

function AgreementForm(props: {
  status: AgentContractStatus | null;
  waiting: boolean;
  loading: boolean;
  notSignedYet: boolean;
  draft: DetailDraft;
  language: 'en' | 'fr';
  needs: FieldNeeds;
  hideActivity: boolean;
  activityPending: boolean;
  profileCountry?: string | null;
  onDraft: (next: Partial<DetailDraft>) => void;
  onLanguage: (value: 'en' | 'fr') => void;
  onSend: () => void;
  onResend: () => void;
  onRefresh: () => void;
  onProfile: () => void;
}) {
  const blocked = props.activityPending || !canSendAgentAgreement(props.status, props.draft, props.needs);
  return (
    <View style={styles.form}>
      <FormNotices
        status={props.status}
        waiting={props.waiting}
        notSignedYet={props.notSignedYet}
        onProfile={props.onProfile}
      />
      {props.waiting ? null : (
        <LanguageSelect value={props.language} onChange={props.onLanguage} />
      )}
      {props.needs.needsNationality ? (
        <NationalitySelect
          country={props.profileCountry}
          value={props.draft.nationality}
          onChange={(nationality) => props.onDraft({ nationality })}
        />
      ) : null}
      {props.needs.needsIdDetails ? (
        <IdDetailsFields draft={props.draft} onDraft={props.onDraft} />
      ) : null}
      {props.needs.needsActivity && !props.hideActivity ? (
        <ActivityChoice
          value={props.draft.activity}
          onChange={(activity) => props.onDraft({ activity })}
        />
      ) : null}
      <FormActions
        waiting={props.waiting}
        loading={props.loading}
        blocked={blocked}
        onSend={props.onSend}
        onResend={props.onResend}
        onRefresh={props.onRefresh}
      />
    </View>
  );
}

function FormNotices(props: {
  status: AgentContractStatus | null;
  waiting: boolean;
  notSignedYet: boolean;
  onProfile: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {props.status?.missingEmail ? (
        <>
          <Text>
            {t('agentContract.contact', 'Add your email on your profile before we can send the agreement.')}
          </Text>
          <Button mode="outlined" onPress={() => props.onProfile()}>
            {t('agentContract.updateProfile', 'Update profile')}
          </Button>
        </>
      ) : null}
      {props.status?.signerEmail ? (
        <Text>
          {t('agentContract.sendTo', 'We will send the agreement to {{email}}.', {
            email: props.status.signerEmail,
          })}
        </Text>
      ) : null}
      {props.waiting ? (
        <Text>
          {t('agentContract.emailed', 'Check {{email}} for the BoldSign email, then refresh.', {
            email: props.status?.signerEmail || t('agentContract.yourEmail', 'your email'),
          })}
        </Text>
      ) : null}
      {props.notSignedYet ? (
        <Text>
          {t(
            'agentContract.notSignedYet',
            'We have not received your signature yet. Sign the BoldSign email, then try again.'
          )}
        </Text>
      ) : null}
    </>
  );
}

function FormActions(props: {
  waiting: boolean;
  loading: boolean;
  blocked: boolean;
  onSend: () => void;
  onResend: () => void;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {props.waiting ? (
        <Button mode="contained" onPress={props.onRefresh}>
          {t('agentContract.refresh', 'I have signed – return to dashboard')}
        </Button>
      ) : (
        <Button mode="contained" disabled={props.blocked || props.loading} onPress={props.onSend}>
          {t('agentContract.send', 'Email me the agreement')}
        </Button>
      )}
      {props.waiting ? (
        <Button mode="text" disabled={props.loading} onPress={props.onResend}>
          {t('agentContract.resend', 'Resend email')}
        </Button>
      ) : null}
    </>
  );
}

function IdDetailsFields(props: {
  draft: DetailDraft;
  onDraft: (next: Partial<DetailDraft>) => void;
}) {
  const keyboard = useKeyboardFieldNavigation([{ name: 'idNumber' }]);

  const { t } = useTranslation();
  const { colors } = useTheme();
  const { idIssueDate, idExpiryDate } = props.draft;
  const invalidRange = Boolean(
    idIssueDate && idExpiryDate && idExpiryDate < idIssueDate
  );
  return (
    <>
      <IdTypeSelect
        value={props.draft.idType}
        onChange={(idType) => props.onDraft({ idType })}
      />
      <TextInput
        {...keyboard('idNumber')}
        mode="outlined"
        label={t('agentContract.idNumber', 'ID number')}
        value={props.draft.idNumber}
        onChangeText={(idNumber) => props.onDraft({ idNumber })}
        testID="agent-agreement-id-number"
      />
      <DatePickerField
        label={t('agentContract.idIssueDate', 'Issue date')}
        value={idIssueDate}
        max={localToday()}
        onChange={(value) => props.onDraft({ idIssueDate: value })}
        testID="agent-agreement-id-issue-date"
      />
      <DatePickerField
        label={t('agentContract.idExpiryDate', 'Expiry date')}
        value={idExpiryDate}
        min={idIssueDate || undefined}
        onChange={(value) => props.onDraft({ idExpiryDate: value })}
        testID="agent-agreement-id-expiry"
      />
      {invalidRange ? (
        <Text accessibilityRole="alert" style={{ color: colors.error.main }}>
          {t(
            'agentContract.dateRangeError',
            'The expiry date must be on or after the issue date.'
          )}
        </Text>
      ) : null}
    </>
  );
}

function IdTypeSelect({
  value,
  onChange,
}: {
  value: AgentContractIdType | '';
  onChange: (value: AgentContractIdType) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rows: PickerRow[] = AGENT_CONTRACT_ID_TYPES.map((id) => ({
    id,
    title: idTypeLabel(t, id),
  }));
  return (
    <>
      <Button
        mode="outlined"
        onPress={() => setOpen(true)}
        testID="agent-agreement-id-type"
      >
        {value ? idTypeLabel(t, value) : t('agentContract.idType', 'ID type')}
      </Button>
      <SearchablePickerModal
        visible={open}
        title={t('agentContract.idType', 'ID type')}
        rows={rows}
        searchPlaceholder={t('addresses.pickerSearch', 'Search…')}
        onDismiss={() => setOpen(false)}
        onSelect={(row) => {
          onChange(row.id as AgentContractIdType);
          setOpen(false);
        }}
      />
    </>
  );
}

function ActivityChoice(props: {
  value: AgentContractActivity | '';
  onChange: (value: AgentContractActivity) => void;
}) {
  const { t } = useTranslation();
  return (
    <View testID="agent-agreement-activity">
      <Text variant="labelLarge">{t('agentContract.activity', 'Activity')}</Text>
      <RadioButton.Group
        value={props.value}
        onValueChange={(next) => props.onChange(next as AgentContractActivity)}
      >
        {AGENT_CONTRACT_ACTIVITIES.map((value) => (
          <RadioButton.Item
            key={value}
            label={activityLabel(t, value)}
            value={value}
            mode="android"
          />
        ))}
      </RadioButton.Group>
    </View>
  );
}

function NationalitySelect({
  value,
  country,
  onChange,
}: {
  value: string;
  country?: string | null;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const { countries, loading } = useSupportedCountries();
  const [open, setOpen] = useState(false);
  const options = filterSignupEnabledCountries(countries);
  const rows: PickerRow[] = options.map((country) => ({
    id: country.name || country.code,
    title: country.name || country.code,
  }));
  useEffect(() => {
    if (value) return;
    const match = countryMatch(options, country);
    if (match) onChange(match);
  }, [country, onChange, options, value]);
  return (
    <>
      <Button mode="outlined" loading={loading} onPress={() => setOpen(true)}>
        {value || t('agentContract.nationality', 'Nationality')}
      </Button>
      <SearchablePickerModal
        visible={open}
        title={t('agentContract.nationality', 'Nationality')}
        rows={rows}
        searchPlaceholder={t('addresses.pickerSearch', 'Search…')}
        onDismiss={() => setOpen(false)}
        onSelect={(row) => {
          onChange(row.id);
          setOpen(false);
        }}
      />
    </>
  );
}

function LanguageSelect({
  value,
  onChange,
}: {
  value: 'en' | 'fr';
  onChange: (value: 'en' | 'fr') => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Text variant="labelLarge">{t('agentContract.language', 'Contract language')}</Text>
      <SegmentedButtons
        value={value}
        onValueChange={(next) => onChange(next as 'en' | 'fr')}
        buttons={[
          { value: 'en', label: t('agentContract.languageEn', 'English') },
          { value: 'fr', label: t('agentContract.languageFr', 'French') },
        ]}
      />
    </>
  );
}

function appLocale(language?: string | null): 'en' | 'fr' {
  return (language ?? '').toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

async function savePreferredLanguage(language: 'en' | 'fr') {
  try {
    const me = await agentApi.users.getMe();
    const user = me.user;
    if (!user || appLocale(user.preferred_language) === language) return;
    await agentApi.users.updateMe({
      firstName: user.first_name ?? '',
      lastName: user.last_name ?? '',
      preferredLanguage: language,
    });
  } catch {
    // The screen language already switched.
  }
}

function chosenLanguage(
  picked: 'en' | 'fr' | null,
  status: AgentContractStatus | null,
  appLanguage: string
): 'en' | 'fr' {
  if (picked) return picked;
  if (status?.language) return status.language;
  return appLocale(appLanguage);
}

function fieldNeeds(status: AgentContractStatus | null, language: 'en' | 'fr') {
  const source = status?.byLanguage?.[language] ?? status;
  return {
    needsNationality: Boolean(source?.needsNationality),
    needsIdNumber: Boolean(source?.needsIdNumber),
    needsIdDetails:
      source?.needsIdDetails != null
        ? Boolean(source.needsIdDetails)
        : Boolean(source?.needsIdNumber),
    needsActivity: Boolean(source?.needsActivity),
  };
}

function countryMatch(
  options: Array<{ code: string; name: string }>,
  country?: string | null
): string | null {
  const code = country?.trim().toUpperCase();
  const match = options.find((option) => option.code.toUpperCase() === code);
  return match ? match.name || match.code : null;
}

function idTypeLabel(
  t: (key: string, fallback: string) => string,
  value: AgentContractIdType
): string {
  if (value === 'id_card') return t('agentContract.idTypeIdCard', 'ID card');
  if (value === 'passport') return t('agentContract.idTypePassport', 'Passport');
  return t('agentContract.idTypeDriverLicense', 'Driver license');
}

function activityLabel(
  t: (key: string, fallback: string) => string,
  value: AgentContractActivity
): string {
  if (value === 'business_development') {
    return t('agentContract.activityBusinessDevelopment', 'Business Development Agent');
  }
  if (value === 'courier') return t('agentContract.activityCourier', 'Courier');
  return t('agentContract.activityBoth', 'Both');
}

const styles = StyleSheet.create({
  page: { padding: spacing.lg, gap: spacing.md },
  form: { gap: spacing.md, width: '100%' },
});
