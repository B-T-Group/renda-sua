import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Button, RadioButton, SegmentedButtons, Text, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AgentAgreementIllustration } from '../../components/illustrations/AgentAgreementIllustration';
import { SearchablePickerModal, type PickerRow } from '../../components/forms/SearchablePickerModal';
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
import { spacing } from '../../theme';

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

  useFocusEffect(
    useCallback(() => {
      void load();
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
  const contractLanguage = chosenLanguage(language, status, i18n.language);
  const needs = fieldNeeds(status, contractLanguage);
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
    setNotSignedYet(false);
    void run(() => agentContractApi.ensure(ensureBody(contractLanguage, needs, draft)));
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
          draft={draft}
          language={contractLanguage}
          needs={needs}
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
  onDraft: (next: Partial<DetailDraft>) => void;
  onLanguage: (value: 'en' | 'fr') => void;
  onSend: () => void;
  onResend: () => void;
  onRefresh: () => void;
  onProfile: () => void;
}) {
  const blocked = !canSend(props.status, props.draft, props.needs);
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
          value={props.draft.nationality}
          onChange={(nationality) => props.onDraft({ nationality })}
        />
      ) : null}
      {props.needs.needsIdDetails ? (
        <IdDetailsFields draft={props.draft} onDraft={props.onDraft} />
      ) : null}
      {props.needs.needsActivity ? (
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
  const { t } = useTranslation();
  return (
    <>
      <IdTypeSelect
        value={props.draft.idType}
        onChange={(idType) => props.onDraft({ idType })}
      />
      <TextInput
        mode="outlined"
        label={t('agentContract.idNumber', 'ID number')}
        value={props.draft.idNumber}
        onChangeText={(idNumber) => props.onDraft({ idNumber })}
        testID="agent-agreement-id-number"
      />
      <TextInput
        mode="outlined"
        label={t('agentContract.idIssueDate', 'Issue date')}
        placeholder="YYYY-MM-DD"
        value={props.draft.idIssueDate}
        onChangeText={(idIssueDate) => props.onDraft({ idIssueDate })}
        testID="agent-agreement-id-issue-date"
      />
      <TextInput
        mode="outlined"
        label={t('agentContract.idExpiryDate', 'Expiry date')}
        placeholder="YYYY-MM-DD"
        value={props.draft.idExpiryDate}
        onChangeText={(idExpiryDate) => props.onDraft({ idExpiryDate })}
        testID="agent-agreement-id-expiry"
      />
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
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const { me } = useProfileMe();
  const { countries, loading } = useSupportedCountries();
  const [open, setOpen] = useState(false);
  const options = filterSignupEnabledCountries(countries);
  const rows: PickerRow[] = options.map((country) => ({
    id: country.name || country.code,
    title: country.name || country.code,
  }));
  useEffect(() => {
    if (value) return;
    const match = countryMatch(options, me?.country);
    if (match) onChange(match);
  }, [me?.country, onChange, options, value]);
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

function canSend(
  status: AgentContractStatus | null,
  draft: DetailDraft,
  needs: FieldNeeds
): boolean {
  if (!status || status.missingEmail) return false;
  if (needs.needsNationality && !draft.nationality.trim()) return false;
  if (needs.needsIdDetails && !hasIdDetails(draft)) return false;
  if (needs.needsActivity && !draft.activity) return false;
  return true;
}

function hasIdDetails(draft: DetailDraft): boolean {
  if (!draft.idType || !draft.idNumber.trim()) return false;
  const issueDate = draft.idIssueDate.trim();
  const expiryDate = draft.idExpiryDate.trim();
  if (!isIsoDate(issueDate) || !isIsoDate(expiryDate)) return false;
  return expiryDate >= issueDate;
}

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

function ensureBody(
  language: 'en' | 'fr',
  needs: FieldNeeds,
  draft: DetailDraft
) {
  return {
    language,
    nationality: needs.needsNationality ? draft.nationality.trim() || undefined : undefined,
    idType: needs.needsIdDetails ? draft.idType || undefined : undefined,
    idNumber: needs.needsIdDetails ? draft.idNumber.trim() || undefined : undefined,
    idIssueDate: needs.needsIdDetails ? draft.idIssueDate.trim() || undefined : undefined,
    idExpiryDate: needs.needsIdDetails ? draft.idExpiryDate.trim() || undefined : undefined,
    activity: needs.needsActivity ? draft.activity || undefined : undefined,
  };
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
