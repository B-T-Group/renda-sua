import {
  Alert,
  Box,
  Button,
  Container,
  FormControl,
  FormControlLabel,
  FormLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import LogoutIcon from '@mui/icons-material/Logout';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { useAgentContractContext } from '../../contexts/AgentContractContext';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useApiClient } from '../../hooks/useApiClient';
import { useSupportedCountries } from '../../hooks/useSupportedCountries';
import {
  AGENT_CONTRACT_ACTIVITIES,
  AGENT_CONTRACT_ID_TYPES,
  type AgentContractActivity,
  type AgentContractIdType,
  type AgentContractStatus,
} from '../../hooks/useAgentContract';
import { AgentAgreementIllustration } from '../agent/AgentAgreementIllustration';
import { SignatureCheckPanel } from '../agent/SignatureCheckPanel';
import { waitForAgentSignature, type SignatureCheckResult } from '../../utils/waitForAgentSignature';

const AgentAgreementPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { status, loading, error, submit, releaseLock } = useAgentContractContext();
  const { profile, refetch } = useUserProfileContext();
  const apiClient = useApiClient();
  const { logout } = useSessionAuth();
  const [nationality, setNationality] = useState('');
  const [idType, setIdType] = useState<AgentContractIdType | ''>('');
  const [idNumber, setIdNumber] = useState('');
  const [idIssueDate, setIdIssueDate] = useState('');
  const [idExpiryDate, setIdExpiryDate] = useState('');
  const [activity, setActivity] = useState<AgentContractActivity | ''>('');
  const [language, setLanguage] = useState<'en' | 'fr' | null>(null);
  const [notSignedYet, setNotSignedYet] = useState(false);
  const contractLanguage = chosenLanguage(language, status, i18n.language);
  const needs = fieldNeeds(status, contractLanguage);

  useEffect(() => {
    if (appLocale(i18n.language) === contractLanguage) return;
    void i18n.changeLanguage(contractLanguage);
  }, [contractLanguage, i18n]);

  const selectLanguage = (next: 'en' | 'fr') => {
    setLanguage(next);
    void savePreferredLanguage(apiClient, profile, next, refetch);
  };

  const send = () => {
    setNotSignedYet(false);
    void submit('ensure', ensureBody(contractLanguage, needs, {
      nationality, idType, idNumber, idIssueDate, idExpiryDate, activity,
    }));
  };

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
  const goDashboard = useCallback(
    () => openDashboard(navigate, location.pathname, releaseLock),
    [location.pathname, navigate, releaseLock]
  );
  const refresh = async () => {
    setNotSignedYet(false);
    setChecking(true);
    setCheckResult(null);
    polls.current = 0;
    const result = await waitForAgentSignature(
      async () => {
        polls.current += 1;
        if (polls.current % 5 === 1) {
          const next = await submit('refresh');
          if (!next) throw new Error('refresh failed');
          return { signed: next.signed, status: next.status };
        }
        const res = await apiClient.get<{ data: AgentContractStatus }>('/agent-contracts/status');
        return { signed: res.data.data.signed, status: res.data.data.status };
      },
      { isCancelled: () => cancelled.current }
    );
    await finishSignatureCheck(result, {
      submit,
      goDashboard,
      setChecking,
      setCheckResult,
    });
  };
  const resumeSigning = async () => {
    setChecking(false);
    setCheckResult(null);
    await submit('resend');
  };

  useEffect(() => {
    if (status?.signed) goDashboard();
  }, [goDashboard, status?.signed]);

  return (
    <Container maxWidth="sm" sx={{ py: 4 }}>
      <Stack spacing={2} alignItems="flex-start">
        <Button
          color="inherit"
          size="small"
          startIcon={<LogoutIcon fontSize="small" />}
          onClick={() => void logout()}
          data-testid="agent-agreement-logout"
          sx={{ alignSelf: 'flex-end', textTransform: 'none', fontWeight: 600 }}
        >
          {t('auth.logout', 'Log out')}
        </Button>
        <AgentAgreementIllustration
          label={t('agentContract.illustration', 'Agent agreement')}
        />
        <Typography variant="h5">
          {t('agentContract.title', 'Sign your agent agreement')}
        </Typography>
        <Typography color="text.secondary">
          {t(
            'agentContract.body',
            'Read and sign your agent agreement. You can then claim deliveries and earn commissions.'
          )}
        </Typography>
        {error ? <Alert severity="error">{error}</Alert> : null}
        {checking && !status?.signed ? (
          <SignatureCheckPanel
            result={checkResult}
            busy={loading && !!checkResult}
            onCheckAgain={() => void refresh()}
            onResume={() => void resumeSigning()}
          />
        ) : status?.signed ? (
          <SignedState onDone={goDashboard} />
        ) : (
          <PendingState
            loading={loading}
            status={status}
            nationality={nationality}
            idType={idType}
            idNumber={idNumber}
            idIssueDate={idIssueDate}
            idExpiryDate={idExpiryDate}
            activity={activity}
            language={contractLanguage}
            needs={needs}
            onNationality={setNationality}
            onIdType={setIdType}
            onIdNumber={setIdNumber}
            onIdIssueDate={setIdIssueDate}
            onIdExpiryDate={setIdExpiryDate}
            onActivity={setActivity}
            onLanguage={selectLanguage}
            onSend={send}
            onResend={() => void submit('resend')}
            onRefresh={() => void refresh()}
            notSignedYet={notSignedYet}
          />
        )}
      </Stack>
    </Container>
  );
};

function openDashboard(
  navigate: NavigateFunction,
  pathname: string,
  releaseLock: () => void
) {
  releaseLock();
  if (pathname !== '/dashboard') navigate('/dashboard', { replace: true });
}

async function finishSignatureCheck(
  result: SignatureCheckResult | null,
  actions: {
    submit: (path: 'refresh') => Promise<unknown>;
    goDashboard: () => void;
    setChecking: (value: boolean) => void;
    setCheckResult: (value: SignatureCheckResult | null) => void;
  }
) {
  if (!result) {
    actions.setChecking(false);
    return;
  }
  if (!result.signed) {
    actions.setCheckResult(result);
    return;
  }
  await actions.submit('refresh');
  actions.setChecking(false);
  actions.goDashboard();
}

function SignedState({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Alert severity="success">
        {t('agentContract.signed', 'Your agreement is signed. You can claim deliveries and earn commissions.')}
      </Alert>
      <Button variant="contained" onClick={onDone}>
        {t('agentContract.back', 'Return to dashboard')}
      </Button>
    </>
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

function PendingState(props: {
  loading: boolean;
  status: AgentContractStatus | null;
  nationality: string;
  idType: AgentContractIdType | '';
  idNumber: string;
  idIssueDate: string;
  idExpiryDate: string;
  activity: AgentContractActivity | '';
  language: 'en' | 'fr';
  needs: FieldNeeds;
  onNationality: (value: string) => void;
  onIdType: (value: AgentContractIdType | '') => void;
  onIdNumber: (value: string) => void;
  onIdIssueDate: (value: string) => void;
  onIdExpiryDate: (value: string) => void;
  onActivity: (value: AgentContractActivity | '') => void;
  onLanguage: (value: 'en' | 'fr') => void;
  onSend: () => void;
  onResend: () => void;
  onRefresh: () => void;
  notSignedYet: boolean;
}) {
  const status = props.status;
  const waiting = status?.status === 'sent' || status?.status === 'viewed';
  return (
    <Stack spacing={2} sx={{ width: '100%' }}>
      <PendingAlerts status={status} notSignedYet={props.notSignedYet} waiting={waiting} />
      {waiting ? null : (
        <LanguageSelect value={props.language} onChange={props.onLanguage} />
      )}
      {props.needs.needsNationality ? (
        <NationalitySelect value={props.nationality} onChange={props.onNationality} />
      ) : null}
      {props.needs.needsIdDetails ? <IdDetailsFields {...props} /> : null}
      {props.needs.needsActivity ? (
        <ActivityChoice value={props.activity} onChange={props.onActivity} />
      ) : null}
      <PendingActions waiting={waiting} loading={props.loading} canSendNow={canSend(status, props)} onSend={props.onSend} onResend={props.onResend} onRefresh={props.onRefresh} />
    </Stack>
  );
}

function PendingAlerts(props: {
  status: AgentContractStatus | null;
  notSignedYet: boolean;
  waiting: boolean;
}) {
  const { t } = useTranslation();
  const status = props.status;
  return (
    <>
      {status?.missingEmail ? (
        <Alert
          severity="info"
          action={
            <Button color="inherit" size="small" component={Link} to="/profile">
              {t('agentContract.updateProfile', 'Update profile')}
            </Button>
          }
        >
          {t('agentContract.contact', 'Add your email on your profile before we can send the agreement.')}
        </Alert>
      ) : null}
      {status?.signerEmail ? (
        <Alert severity="info">
          {t('agentContract.sendTo', 'We will send the agreement to {{email}}.', {
            email: status.signerEmail,
          })}
        </Alert>
      ) : null}
      {props.notSignedYet ? (
        <Alert severity="warning">
          {t(
            'agentContract.notSignedYet',
            'We have not received your signature yet. Sign the BoldSign email, then try again.'
          )}
        </Alert>
      ) : null}
      {props.waiting ? (
        <Alert severity="info">
          {t('agentContract.emailed', 'Check {{email}} for the BoldSign email, then refresh.', {
            email: status?.signerEmail || t('agentContract.yourEmail', 'your email'),
          })}
        </Alert>
      ) : null}
    </>
  );
}

function PendingActions(props: {
  waiting: boolean;
  loading: boolean;
  canSendNow: boolean;
  onSend: () => void;
  onResend: () => void;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  if (props.waiting) {
    return (
      <Stack direction="row" spacing={1}>
        <Button variant="outlined" disabled={props.loading} onClick={props.onResend}>
          {t('agentContract.resend', 'Resend email')}
        </Button>
        <Button variant="contained" onClick={props.onRefresh}>
          {t('agentContract.refresh', 'I have signed – return to dashboard')}
        </Button>
      </Stack>
    );
  }
  return (
    <Box>
      <Button variant="contained" disabled={props.loading || !props.canSendNow} onClick={props.onSend}>
        {t('agentContract.send', 'Email me the agreement')}
      </Button>
    </Box>
  );
}

function IdDetailsFields(props: {
  idType: AgentContractIdType | '';
  idNumber: string;
  idIssueDate: string;
  idExpiryDate: string;
  onIdType: (value: AgentContractIdType | '') => void;
  onIdNumber: (value: string) => void;
  onIdIssueDate: (value: string) => void;
  onIdExpiryDate: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <IdTypeSelect value={props.idType} onChange={props.onIdType} />
      <TextField
        required
        fullWidth
        label={t('agentContract.idNumber', 'ID number')}
        value={props.idNumber}
        onChange={(event) => props.onIdNumber(event.target.value)}
        inputProps={{ 'data-testid': 'agent-agreement-id-number' }}
      />
      <IdDateFields
        idIssueDate={props.idIssueDate}
        idExpiryDate={props.idExpiryDate}
        onIdIssueDate={props.onIdIssueDate}
        onIdExpiryDate={props.onIdExpiryDate}
      />
    </>
  );
}

function IdTypeSelect(props: {
  value: AgentContractIdType | '';
  onChange: (value: AgentContractIdType | '') => void;
}) {
  const { t } = useTranslation();
  return (
    <TextField
      select
      fullWidth
      required
      label={t('agentContract.idType', 'ID type')}
      value={props.value}
      onChange={(event) => props.onChange(event.target.value as AgentContractIdType)}
      inputProps={{ 'data-testid': 'agent-agreement-id-type' }}
    >
      {AGENT_CONTRACT_ID_TYPES.map((value) => (
        <MenuItem key={value} value={value}>
          {idTypeLabel(t, value)}
        </MenuItem>
      ))}
    </TextField>
  );
}

function IdDateFields(props: {
  idIssueDate: string;
  idExpiryDate: string;
  onIdIssueDate: (value: string) => void;
  onIdExpiryDate: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <TextField
        required
        fullWidth
        type="date"
        label={t('agentContract.idIssueDate', 'Issue date')}
        value={props.idIssueDate}
        onChange={(event) => props.onIdIssueDate(event.target.value)}
        InputLabelProps={{ shrink: true }}
        inputProps={{ 'data-testid': 'agent-agreement-id-issue-date' }}
      />
      <TextField
        required
        fullWidth
        type="date"
        label={t('agentContract.idExpiryDate', 'Expiry date')}
        value={props.idExpiryDate}
        onChange={(event) => props.onIdExpiryDate(event.target.value)}
        InputLabelProps={{ shrink: true }}
        inputProps={{
          'data-testid': 'agent-agreement-id-expiry',
          min: props.idIssueDate || undefined,
        }}
      />
    </>
  );
}

function ActivityChoice(props: {
  value: AgentContractActivity | '';
  onChange: (value: AgentContractActivity | '') => void;
}) {
  const { t } = useTranslation();
  return (
    <FormControl required data-testid="agent-agreement-activity">
      <FormLabel>{t('agentContract.activity', 'Activity')}</FormLabel>
      <RadioGroup
        value={props.value}
        onChange={(event) => props.onChange(event.target.value as AgentContractActivity)}
      >
        {AGENT_CONTRACT_ACTIVITIES.map((value) => (
          <FormControlLabel
            key={value}
            value={value}
            control={<Radio />}
            label={activityLabel(t, value)}
          />
        ))}
      </RadioGroup>
    </FormControl>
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
  const { profile } = useUserProfileContext();
  const { countries, loading } = useSupportedCountries();
  const options = countries.filter((country) => country.signupEnabled !== false);
  useEffect(() => {
    if (value) return;
    const match = countryMatch(options, profile?.country);
    if (match) onChange(match);
  }, [onChange, options, profile?.country, value]);
  return (
    <TextField
      select
      fullWidth
      required
      disabled={loading}
      label={t('agentContract.nationality', 'Nationality')}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map((country) => (
        <MenuItem key={country.code} value={country.name || country.code}>
          {country.name || country.code}
        </MenuItem>
      ))}
    </TextField>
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
    <TextField
      select
      fullWidth
      required
      label={t('agentContract.language', 'Contract language')}
      value={value}
      onChange={(event) => onChange(event.target.value as 'en' | 'fr')}
    >
      <MenuItem value="en">{t('agentContract.languageEn', 'English')}</MenuItem>
      <MenuItem value="fr">{t('agentContract.languageFr', 'French')}</MenuItem>
    </TextField>
  );
}

function canSend(status: AgentContractStatus | null, props: DetailDraft & { needs: FieldNeeds }): boolean {
  if (!status || status.missingEmail) return false;
  if (props.needs.needsNationality && !props.nationality.trim()) return false;
  if (props.needs.needsIdDetails && !hasIdDetails(props)) return false;
  if (props.needs.needsActivity && !props.activity) return false;
  return true;
}

function hasIdDetails(props: DetailDraft): boolean {
  if (!props.idType || !props.idNumber.trim() || !props.idIssueDate || !props.idExpiryDate) {
    return false;
  }
  return props.idExpiryDate >= props.idIssueDate;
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
    idIssueDate: needs.needsIdDetails ? draft.idIssueDate || undefined : undefined,
    idExpiryDate: needs.needsIdDetails ? draft.idExpiryDate || undefined : undefined,
    activity: needs.needsActivity ? draft.activity || undefined : undefined,
  };
}

function appLocale(language?: string | null): 'en' | 'fr' {
  return (language ?? '').toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

async function savePreferredLanguage(
  api: ReturnType<typeof useApiClient>,
  profile: { first_name: string; last_name: string; preferred_language?: string | null } | null,
  language: 'en' | 'fr',
  refetch: () => Promise<unknown>
) {
  if (!profile || appLocale(profile.preferred_language) === language) return;
  try {
    await api.post('/users/me/update', {
      firstName: profile.first_name,
      lastName: profile.last_name,
      preferredLanguage: language,
    });
    await refetch();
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
  return appLanguage.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

function fieldNeeds(status: AgentContractStatus | null, language: 'en' | 'fr') {
  const source = status?.byLanguage?.[language] ?? status;
  return {
    needsNationality: Boolean(source?.needsNationality),
    needsIdNumber: Boolean(source?.needsIdNumber),
    needsIdDetails: source?.needsIdDetails != null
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

export default AgentAgreementPage;
