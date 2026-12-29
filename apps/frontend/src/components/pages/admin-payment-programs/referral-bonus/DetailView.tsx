import { Alert, Button, Chip, CircularProgress, Stack, TableCell, TableRow, TextField, Typography } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from '../../../../hooks/useApiClient';
import { ProgramTable, programRowSx } from '../shared';
import { hasCopy, useBonusCopy } from './copy';
import { canApprove, canReject, dateTime, errorText, money, type Detail, type Referral } from './model';
import { API, BudgetBar, Confirm, Facts, Section, StateChip } from './parts';

type Ask = { kind: 'stop' } | { kind: 'approve' | 'reject'; r: Referral };

export function DetailView({ id, notice, onBack }: { id: string; notice?: string; onBack: () => void }) {
  const { tr, lang } = useBonusCopy();
  const api = useApiClient();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState(notice ?? null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reason, setReason] = useState('');
  const fallback = tr('failed');

  const load = useCallback(async () => {
    try { setDetail((await api.get(API + '/' + id)).data); } catch (e) { setError(errorText(e, fallback)); }
  }, [api, id, fallback]);
  useEffect(() => { void load(); }, [load]);

  const act = async (path: string, body: object | undefined, done: (outcome: string) => string) => {
    setError(null); setInfo(null);
    try {
      const res = await api.post(API + '/' + id + path, body);
      setInfo(done(res.data?.outcome));
    } catch (e) { setError(errorText(e, fallback)); }
    await load();
  };
  const outcome = (o: string) => {
    if (o === 'reserved' || o === 'rejected') return tr(o === 'reserved' ? 'o_reserved' : 'o_rejected');
    const k = 'o_' + o;
    return tr('o_other', { why: hasCopy(k) ? tr(k) : o });
  };

  const back = <Button sx={{ alignSelf: 'flex-start' }} onClick={onBack}>{tr('back')}</Button>;
  if (!detail) return <Stack spacing={2}>{back}{error ? <Alert severity="error">{error}</Alert> : <CircularProgress />}</Stack>;
  const { campaign: c, notifications: n } = detail;
  const cash = money(c.amount, c.currency, lang);
  const rows = [...detail.referrals].sort((a, b) => Number(canApprove(c, b)) - Number(canApprove(c, a)));

  const status = (r: Referral) => {
    if (r.payoutStatus) return <Chip size="small" color={r.payoutStatus === 'processing' ? 'info' : 'success'} label={tr(('p_' + r.payoutStatus) as 'p_paid')} />;
    if (r.stage === 'ineligible') {
      const k = 'r_' + r.reason;
      return <><Chip size="small" color="error" label={tr('st_ineligible')} /><Typography variant="caption" display="block">{hasCopy(k) ? tr(k) : r.reason}{r.rejectionReason ? ': ' + r.rejectionReason : ''}</Typography></>;
    }
    if (c.state === 'ended') return <Chip size="small" label={tr('st_missed')} />;
    if (canApprove(c, r)) return <Chip size="small" color="warning" label={tr('st_review')} />;
    return <Chip size="small" label={tr(r.stage === 'review' ? 'st_reviewPlatform' : (('st_' + r.stage) as 'st_items'))} />;
  };

  return (
    <Stack spacing={3}>
      {back}
      {info ? <Alert severity="success">{info}</Alert> : null}
      {error ? <Alert severity="error">{error}</Alert> : null}
      <Section title={c.name} help={c.countryCode + ' · ' + dateTime(c.startsAt, c.timezone, lang) + ' – ' + dateTime(c.endsAt, c.timezone, lang) + ' (' + c.timezone + ')'}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <StateChip c={c} />
          {c.status === 'launched' && c.state !== 'ended' ? <Button color="error" variant="outlined" onClick={() => setAsk({ kind: 'stop' })}>{tr('stop')}</Button> : null}
        </Stack>
        <Facts rows={[
          [tr('audience'), c.personas.map((p) => tr(p === 'agent' ? 'agents' : 'businesses')).join(', ')],
          [tr('amount'), cash],
          [tr('budget'), money(c.budget, c.currency, lang)],
          [tr('cap'), c.maxPerReferrer ?? tr('noLimit')],
          [tr('minItems'), c.minItems],
          [tr('review'), tr(c.requiresAdminReview ? 'yes' : 'no')],
        ]} />
        <BudgetBar budget={c.budget} committed={c.committed} amount={c.amount} currency={c.currency} />
        {n ? <Typography variant="body2" color="text.secondary">{tr('sent', { push: n.pushSent, wa: n.whatsappSent, failed: n.whatsappFailed, total: n.total })}</Typography> : null}
      </Section>
      <ProgramTable title={tr('referrals')} note={rows.length ? undefined : tr('noReferrals')}
        columns={[{ label: tr('referred') }, { label: tr('referrer') }, { label: tr('progress') }, { label: tr('status') }, { label: tr('actions'), align: 'right' }]}>
        {rows.map((r) => (
          <TableRow key={r.businessId} sx={programRowSx}>
            <TableCell><b>{r.businessName}</b><Typography variant="caption" display="block">{dateTime(r.signedUpAt, c.timezone, lang)}</Typography></TableCell>
            <TableCell>{r.referrerName || '—'}<Typography variant="caption" display="block">{tr(r.referrerPersona)}</Typography></TableCell>
            <TableCell>
              {tr('contract')} {r.contractSigned ? '✓' : '—'} · {tr('idDoc')} {r.idApproved ? '✓' : r.idUploaded ? '…' : '—'}
              <Typography variant="caption" display="block">{tr('itemsCount', { done: r.approvedItems, n: c.minItems })}</Typography>
            </TableCell>
            <TableCell>{status(r)}{r.payoutNote ? <Typography variant="caption" display="block" color="text.secondary">{r.payoutNote}</Typography> : null}</TableCell>
            <TableCell align="right">
              {canApprove(c, r) ? <Button size="small" variant="contained" onClick={() => setAsk({ kind: 'approve', r })}>{tr('approve')}</Button> : null}
              {canReject(c, r) ? <Button size="small" color="error" onClick={() => { setReason(''); setAsk({ kind: 'reject', r }); }}>{tr('reject')}</Button> : null}
            </TableCell>
          </TableRow>
        ))}
      </ProgramTable>
      {ask?.kind === 'stop' ? <Confirm danger title={tr('stopTitle')} body={tr('stopBody')} action={tr('stop')} onClose={() => setAsk(null)} onConfirm={() => act('/stop', undefined, () => tr('stopped'))} /> : null}
      {ask?.kind === 'approve' ? <Confirm title={tr('approveTitle', { business: ask.r.businessName })} body={tr('approveBody', { amount: cash, referrer: ask.r.referrerName || tr(ask.r.referrerPersona) })} action={tr('approve')} onClose={() => setAsk(null)}
        onConfirm={() => act('/referrals/' + ask.r.businessId + '/review', { decision: 'approve' }, outcome)} /> : null}
      {ask?.kind === 'reject' ? <Confirm danger disabled={!reason.trim()} title={tr('rejectTitle', { business: ask.r.businessName })} action={tr('reject')} onClose={() => setAsk(null)}
        onConfirm={() => act('/referrals/' + ask.r.businessId + '/review', { decision: 'reject', reason: reason.trim() }, outcome)}>
        <TextField autoFocus fullWidth multiline minRows={2} sx={{ mt: 1 }} label={tr('reason')} value={reason} onChange={(e) => setReason(e.target.value)} slotProps={{ htmlInput: { maxLength: 500 } }} />
      </Confirm> : null}
    </Stack>
  );
}
