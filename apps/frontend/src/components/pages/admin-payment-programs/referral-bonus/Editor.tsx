import { Alert, Box, Button, Checkbox, FormControlLabel, InputAdornment, MenuItem, Paper, Stack, Step, StepLabel, Stepper, Switch, Tab, Tabs, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import React, { useState } from 'react';
import { useApiClient } from '../../../../hooks/useApiClient';
import { WHATSAPP_PREVIEW, translator, useBonusCopy, type CopyKey, type Lang } from './copy';
import { PERSONAS, capacity, copyError, copyField, dateTime, errorText, fillCopy, formFrom, fromZoned, longDate, money, newForm, reachOf, setupError, toInput, type Campaign, type Form, type Persona, type Setup } from './model';
import { API, BudgetBar, Confirm, Facts, Row, Section, useAudience } from './parts';

const LANGS: [Lang, string][] = [['fr', 'Français'], ['en', 'English']];

export function Editor({ setup, draft, onClose, onLaunched }: { setup: Setup; draft: Campaign | null; onClose: () => void; onLaunched: (id: string) => void }) {
  const { tr, lang } = useBonusCopy();
  const api = useApiClient();
  const [form, setForm] = useState<Form>(() => (draft ? formFrom(draft) : newForm(setup)));
  const [id, setId] = useState(draft?.id ?? null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<'launch' | 'delete' | null>(null);
  const [who, setWho] = useState<Persona>(form.personas[0] ?? 'agent');
  const [waLang, setWaLang] = useState<Lang>('fr');

  const market = setup.markets.find((m) => m.code === form.countryCode) ?? { code: form.countryCode, name: form.countryCode, currency: draft?.currency ?? 'XAF', timezone: draft?.timezone ?? 'UTC' };
  const audience = useAudience(form.countryCode);
  const persona = form.personas.includes(who) ? who : form.personas[0] ?? 'agent';
  const amount = Number(form.amount) || 0;
  const budget = Number(form.budget) || 0;
  const cap = Number(form.cap) || 0;
  const cash = (n: number, l: Lang = lang) => money(n, market.currency, l);
  const start = fromZoned(form.startsAt, market.timezone);
  const end = fromZoned(form.endsAt, market.timezone);
  const deadline = (l: Lang) => (end ? longDate(end, market.timezone, l) : '');
  const reach = reachOf(audience, form.personas);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setSaved(false); setError(null); };
  const text = (k: 'name' | 'amount' | 'budget' | 'cap' | 'minItems' | 'startsAt' | 'endsAt') => ({
    value: form[k], fullWidth: true, onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value),
  });
  const unit = { input: { endAdornment: <InputAdornment position="end">FCFA</InputAdornment> }, htmlInput: { inputMode: 'numeric' as const } };
  const when = { inputLabel: { shrink: true } };

  const check = (all: boolean) => {
    const bad: CopyKey | null = setupError(form, market.timezone);
    const badCopy = !bad && all ? copyError(form) : null;
    if (bad && step > 0) setStep(0);
    if (badCopy && step > 1) setStep(1);
    const problem = bad || badCopy;
    setError(problem ? tr(problem) : null);
    return !problem;
  };

  const guard = async (work: () => Promise<void>) => {
    setBusy(true); setError(null); setSaved(false);
    try { await work(); } catch (e) { setError(errorText(e, tr('failed'))); } finally { setBusy(false); }
  };
  const save = async () => {
    const body = toInput(form, market.timezone, setup.defaults);
    const res = id ? await api.put(API + '/' + id, body) : await api.post(API, body);
    setId(res.data.id);
    return res.data.id as string;
  };

  const facts: [string, React.ReactNode][] = [
    [tr('market'), market.name],
    [tr('audience'), form.personas.map((p) => tr(p === 'agent' ? 'agents' : 'businesses')).join(', ') || '—'],
    [tr('reach'), reach ?? '—'],
    [tr('amount'), cash(amount)],
    [tr('runs'), start && end ? dateTime(start, market.timezone, lang) + ' – ' + dateTime(end, market.timezone, lang) : '—'],
    [tr('cap'), cap ? cap + ' (' + cash(cap * amount) + ')' : tr('noLimit')],
    [tr('minItems'), form.minItems],
    [tr('review'), tr(form.requiresAdminReview ? 'yes' : 'no')],
    [tr('waTitle'), tr(form.whatsappEnabled ? 'yes' : 'no')],
    [tr('budget'), cash(budget)],
  ];

  const waVars = [cash(amount, waLang), 'Amina', 'K7M4QX', form.minItems, cash(amount, waLang), deadline(waLang)];
  const waText = WHATSAPP_PREVIEW[persona][waLang].replace(/\{\{(\d)\}\}/g, (_a, n: string) => waVars[Number(n) - 1]).replace(/\*/g, '');

  return (
    <Stack spacing={3}>
      <Stepper activeStep={step} sx={{ maxWidth: 640 }}>
        {(['stepSetup', 'stepMessages', 'stepReview'] as const).map((k) => <Step key={k}><StepLabel>{tr(k)}</StepLabel></Step>)}
      </Stepper>
      <Box sx={{ display: 'grid', gap: 3, alignItems: 'start', gridTemplateColumns: { xs: '1fr', lg: step < 2 ? 'minmax(0, 1fr) 320px' : 'minmax(0, 720px)' } }}>
        <Stack spacing={3}>
          {step === 0 ? (
            <>
              <Section title={tr('whoTitle')} help={tr('whoHelp')}>
                <TextField label={tr('name')} {...text('name')} slotProps={{ htmlInput: { maxLength: 120 } }} />
                <Row>
                  <TextField select label={tr('market')} value={form.countryCode} onChange={(e) => set('countryCode', e.target.value)}>
                    {setup.markets.map((m) => <MenuItem key={m.code} value={m.code}>{m.name}</MenuItem>)}
                  </TextField>
                  <TextField label={tr('currency')} value={market.currency} disabled />
                </Row>
                <Box>
                  <Typography variant="subtitle2" gutterBottom>{tr('audience')}</Typography>
                  <Row>
                    {PERSONAS.map((p) => {
                      const on = form.personas.includes(p);
                      return (
                        <Paper key={p} variant="outlined" sx={{ px: 1.5, py: 1, borderRadius: 2, borderColor: on ? 'primary.main' : 'divider', borderWidth: on ? 2 : 1 }}>
                          <FormControlLabel
                            sx={{ width: '100%', m: 0 }}
                            control={<Checkbox checked={on} onChange={() => set('personas', PERSONAS.filter((x) => (x === p ? !on : form.personas.includes(x))))} />}
                            label={<Box><Typography fontWeight={600}>{tr(p === 'agent' ? 'agents' : 'businesses')}</Typography>
                              {audience ? <Typography variant="caption" color="text.secondary">{tr('people', { n: p === 'agent' ? audience.agents : audience.businesses })}</Typography> : null}</Box>}
                          />
                        </Paper>
                      );
                    })}
                  </Row>
                  <Typography variant="caption" color="text.secondary">{tr('dualNote')}</Typography>
                </Box>
              </Section>
              <Section title={tr('bonusTitle')} help={tr('tzHelp', { tz: market.timezone })}>
                <Row>
                  <TextField label={tr('amount')} {...text('amount')} slotProps={unit} />
                  <TextField type="datetime-local" label={tr('starts')} {...text('startsAt')} slotProps={when} />
                  <TextField type="datetime-local" label={tr('ends')} {...text('endsAt')} slotProps={when} />
                </Row>
                <Alert severity="info">
                  {form.personas.includes('agent') ? <div>{tr('agentNote')}</div> : null}
                  {form.personas.includes('business') ? <div>{tr('bizNote')}</div> : null}
                  <div>{tr('payoutNote')}</div>
                </Alert>
              </Section>
              <Section title={tr('budgetTitle')} help={tr('budgetHelp')}>
                <Row>
                  <TextField label={tr('budget')} {...text('budget')} slotProps={unit} helperText={tr('covers', { n: capacity(budget, amount) })} />
                  <TextField label={tr('cap')} {...text('cap')} slotProps={{ htmlInput: { inputMode: 'numeric' } }} helperText={cap ? tr('capUpTo', { amount: cash(cap * amount) }) : tr('capHelp')} />
                  <TextField label={tr('minItems')} {...text('minItems')} slotProps={{ htmlInput: { inputMode: 'numeric' } }} helperText={tr('itemsHelp')} />
                </Row>
                <BudgetBar budget={budget} committed={0} amount={amount} currency={market.currency} />
              </Section>
              <Section title={tr('rulesTitle')}>
                <Typography variant="body2">{tr('rule1')}</Typography>
                <Typography variant="body2">{tr('rule2')}</Typography>
                <FormControlLabel
                  control={<Switch checked={form.requiresAdminReview} onChange={(e) => set('requiresAdminReview', e.target.checked)} />}
                  label={<Box><Typography fontWeight={600}>{tr('review')}</Typography><Typography variant="body2" color="text.secondary">{tr('reviewHelp')}</Typography></Box>}
                />
                {!form.requiresAdminReview ? <Alert severity="warning">{tr('reviewOff')}</Alert> : null}
              </Section>
            </>
          ) : null}

          {step === 1 ? (
            <>
              {form.personas.length > 1 ? (
                <Tabs value={persona} onChange={(_e, v: Persona) => setWho(v)}>
                  <Tab value="agent" label={tr('forAgents')} />
                  <Tab value="business" label={tr('forBusinesses')} />
                </Tabs>
              ) : null}
              <Section title={tr('pushTitle')} help={tr('pushHelp')}>
                <Row>
                  {LANGS.map(([l, label]) => {
                    const t = copyField(persona, 'Title', l);
                    const b = copyField(persona, 'Body', l);
                    const fill = (s: string) => fillCopy(s, cash(amount, l), deadline(l));
                    return (
                      <Stack key={l} spacing={2}>
                        <Typography variant="subtitle2">{label}</Typography>
                        <TextField label={tr('msgTitle')} value={form[t]} onChange={(e) => set(t, e.target.value)} slotProps={{ htmlInput: { maxLength: 80 } }} helperText={form[t].length + '/80'} />
                        <TextField multiline minRows={3} label={tr('msgBody')} value={form[b]} onChange={(e) => set(b, e.target.value)} slotProps={{ htmlInput: { maxLength: 240 } }} helperText={form[b].length + '/240'} />
                        <Box sx={{ p: 2, borderRadius: 3, bgcolor: 'action.hover' }}>
                          <Typography variant="caption" color="text.secondary">{tr('preview')}</Typography>
                          <Typography variant="body2" fontWeight={700}>{fill(form[t])}</Typography>
                          <Typography variant="body2">{fill(form[b])}</Typography>
                        </Box>
                      </Stack>
                    );
                  })}
                </Row>
              </Section>
              <Section title="WhatsApp" help={tr('waHelp')}>
                <FormControlLabel control={<Switch checked={form.whatsappEnabled} onChange={(e) => set('whatsappEnabled', e.target.checked)} />} label={tr('waTitle')} />
                {form.whatsappEnabled ? (
                  <>
                    <ToggleButtonGroup exclusive size="small" value={waLang} onChange={(_e, v: Lang | null) => v && setWaLang(v)}>
                      {LANGS.map(([l, label]) => <ToggleButton key={l} value={l}>{label}</ToggleButton>)}
                    </ToggleButtonGroup>
                    <Box sx={{ p: 2, borderRadius: 3, bgcolor: '#DCF8C6', color: '#111B21', maxWidth: 420 }}>
                      <Typography variant="body2" sx={{ whiteSpace: 'pre-line' }}>{waText}</Typography>
                      <Typography variant="body2" align="center" sx={{ mt: 1.5, pt: 1, borderTop: '1px solid rgba(0,0,0,0.1)', color: '#027EB5' }}>{translator(waLang)('waButton')}</Typography>
                    </Box>
                  </>
                ) : null}
              </Section>
            </>
          ) : null}

          {step === 2 ? (
            <Section title={tr('reviewTitle')} help={form.name}>
              <Facts rows={facts} />
              {!form.requiresAdminReview ? <Alert severity="warning">{tr('reviewOff')}</Alert> : null}
              <Alert severity="info">{tr('frozen')}</Alert>
            </Section>
          ) : null}

          {error ? <Alert severity="error">{error}</Alert> : null}
          {saved ? <Alert severity="success">{tr('saved')}</Alert> : null}
          <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
            {id ? <Button color="error" sx={{ mr: 'auto' }} disabled={busy} onClick={() => setAsking('delete')}>{tr('delete')}</Button> : null}
            <Button disabled={busy} onClick={() => { setError(null); if (step) setStep(step - 1); else onClose(); }}>{tr(step ? 'previous' : 'cancel')}</Button>
            <Button variant="outlined" disabled={busy} onClick={() => check(true) && void guard(async () => { await save(); setSaved(true); })}>{tr('saveDraft')}</Button>
            {step < 2
              ? <Button variant="contained" disabled={busy} onClick={() => { if (check(step === 1)) { setSaved(false); setStep(step + 1); } }}>{tr('next')}</Button>
              : <Button variant="contained" disabled={busy} onClick={() => check(true) && setAsking('launch')}>{tr('launch')}</Button>}
          </Stack>
        </Stack>
        {step < 2 ? <Box sx={{ position: { lg: 'sticky' }, top: 16 }}><Section title={tr('summary')}><Facts rows={facts} /></Section></Box> : null}
      </Box>
      {asking === 'launch' ? (
        <Confirm title={tr('launchTitle')} action={tr('launch')} onClose={() => setAsking(null)}
          body={tr('launchBody', { n: reach ?? '—', amount: cash(capacity(budget, amount) * amount) })}
          onConfirm={() => guard(async () => { const savedId = await save(); await api.post(API + '/' + savedId + '/launch'); onLaunched(savedId); })} />
      ) : null}
      {asking === 'delete' ? (
        <Confirm danger title={tr('deleteTitle')} body={tr('deleteBody')} action={tr('delete')} onClose={() => setAsking(null)}
          onConfirm={() => guard(async () => { await api.delete(API + '/' + id); onClose(); })} />
      ) : null}
    </Stack>
  );
}
