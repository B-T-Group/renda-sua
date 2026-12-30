import { Alert, Button, Chip, CircularProgress, Stack, TableCell, TableRow, Typography } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from '../../../../hooks/useApiClient';
import { ProgramTable, programRowSx } from '../shared';
import { hasCopy, useBonusCopy } from './copy';
import { canApprove, canReject, dateTime, errorText, isAnnouncing, money, rejectionLines, type Detail, type Referral } from './model';
import { API, BudgetBar, Confirm, Facts, Section, StateChip } from './parts';
import { ReviewPanel } from './ReviewPanel';

const ANNOUNCE_POLL_MS = 8000;
const ANNOUNCE_POLLS = 30;

export function DetailView({ id, notice, onBack }: { id: string; notice?: string; onBack: () => void }) {
  const { tr, lang } = useBonusCopy();
  const api = useApiClient();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState(notice ?? null);
  const [stopping, setStopping] = useState(false);
  const [reviewing, setReviewing] = useState<Referral | null>(null);
  const [polls, setPolls] = useState(0);
  const fallback = tr('failed');

  const load = useCallback(async () => {
    try { setDetail((await api.get(API + '/' + id)).data); } catch (e) { setError(errorText(e, fallback)); }
  }, [api, id, fallback]);
  useEffect(() => { void load(); }, [load]);

  const announcing = !!detail && isAnnouncing(detail.campaign) && polls < ANNOUNCE_POLLS;
  useEffect(() => {
    if (!announcing) return undefined;
    const timer = setTimeout(() => { void load().then(() => setPolls((p) => p + 1)); }, ANNOUNCE_POLL_MS);
    return () => clearTimeout(timer);
  }, [announcing, polls, load]);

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

  const decide = async (r: Referral, body: object) => {
    setError(null); setInfo(null);
    try {
      const res = await api.post(API + '/' + id + '/referrals/' + r.businessId + '/review', body);
      setInfo(outcome(res.data?.outcome));
    } catch (e) {
      void load();
      return errorText(e, fallback);
    }
    setReviewing(null);
    await load();
    return null;
  };

  const back = <Button sx={{ alignSelf: 'flex-start' }} onClick={onBack}>{tr('back')}</Button>;
  if (!detail) return <Stack spacing={2}>{back}{error ? <Alert severity="error">{error}</Alert> : <CircularProgress />}</Stack>;
  const { campaign: c, notifications: n } = detail;
  const cash = money(c.amount, c.currency, lang);
  const rows = [...detail.referrals].sort((a, b) => Number(canApprove(c, b)) - Number(canApprove(c, a)));

  const status = (r: Referral) => {
    if (r.payoutStatus) return <Chip size="small" color={r.payoutStatus === 'processing' ? 'info' : 'success'} label={tr(('p_' + r.payoutStatus) as 'p_paid')} />;
    if (r.reviewStatus === 'rejected') {
      return <><Chip size="small" color="error" label={tr('r_rejected')} />{rejectionLines(r, tr).map((line, i) => <Typography key={i} variant="caption" display="block" sx={{ maxWidth: 280, overflowWrap: 'anywhere' }}>{line}</Typography>)}</>;
    }
    if (r.stage === 'ineligible') {
      const k = 'r_' + r.reason;
      return <><Chip size="small" color="error" label={tr('st_ineligible')} /><Typography variant="caption" display="block">{hasCopy(k) ? tr(k) : r.reason}</Typography></>;
    }
    if (c.state === 'ended') return <Chip size="small" label={tr('st_missed')} />;
    if (canApprove(c, r)) return <Chip size="small" color="warning" label={tr('st_review')} />;
    return <Chip size="small" label={tr(('st_' + r.stage) as 'st_items')} />;
  };

  return (
    <Stack spacing={3}>
      {back}
      {info ? <Alert severity="success">{info}</Alert> : null}
      {error ? <Alert severity="error">{error}</Alert> : null}
      <Section title={c.name} help={c.countryCode + ' · ' + dateTime(c.startsAt, c.timezone, lang) + ' – ' + dateTime(c.endsAt, c.timezone, lang) + ' (' + c.timezone + ')'}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <StateChip c={c} />
          {c.status === 'launched' && c.state !== 'ended' ? <Button color="error" variant="outlined" onClick={() => setStopping(true)}>{tr('stop')}</Button> : null}
        </Stack>
        <Facts rows={[
          [tr('audience'), c.personas.map((p) => tr(p === 'agent' ? 'agents' : 'businesses')).join(', ')],
          [tr('amount'), cash],
          [tr('budget'), money(c.budget, c.currency, lang)],
          [tr('cap'), c.maxPerReferrer ?? tr('noLimit')],
          [tr('minItems'), c.minItems],
          [tr('review'), tr('always')],
        ]} />
        <BudgetBar budget={c.budget} committed={c.committed} amount={c.amount} currency={c.currency} />
        {n && announcing ? <Typography variant="body2" color="text.secondary">{tr('sending', { total: n.total })}</Typography> : n ? <Typography variant="body2" color="text.secondary">{tr('sent', { push: n.pushSent, wa: n.whatsappSent, failed: n.whatsappFailed, total: n.total })}</Typography> : null}
      </Section>
      <ProgramTable title={tr('referrals')} note={rows.length ? undefined : tr('noReferrals')}
        columns={[{ label: tr('referred') }, { label: tr('referrer') }, { label: tr('progress') }, { label: tr('status') }, { label: tr('actions'), align: 'right' }]}>
        {rows.map((r) => (
          <TableRow key={r.businessId} sx={programRowSx}>
            <TableCell><b>{r.businessName}</b><Typography variant="caption" display="block">{dateTime(r.signedUpAt, c.timezone, lang)}</Typography></TableCell>
            <TableCell>{r.referrerName || '—'}<Typography variant="caption" display="block">{tr(r.referrerPersona)}</Typography></TableCell>
            <TableCell>
              {tr('contract')} {r.contractSigned ? '✓' : '—'}
              <Typography variant="caption" display="block">{tr('itemsCount', { done: r.approvedItems, n: c.minItems })}</Typography>
            </TableCell>
            <TableCell>{status(r)}{r.payoutNote ? <Typography variant="caption" display="block" color="text.secondary">{r.payoutNote}</Typography> : null}</TableCell>
            <TableCell align="right">
              <Button size="small" variant={canApprove(c, r) ? 'contained' : 'text'} onClick={() => setReviewing(r)}>{tr(canReject(c, r) ? 'reviewAction' : 'viewAction')}</Button>
            </TableCell>
          </TableRow>
        ))}
      </ProgramTable>
      {stopping ? <Confirm danger title={tr('stopTitle')} body={tr('stopBody')} action={tr('stop')} onClose={() => setStopping(false)} onConfirm={() => act('/stop', undefined, () => tr('stopped'))} /> : null}
      {reviewing ? <ReviewPanel key={reviewing.businessId} c={c} r={reviewing} onClose={() => setReviewing(null)} onDecide={(body) => decide(reviewing, body)}
        approveBody={tr('approveBody', { amount: cash, referrer: reviewing.referrerName || tr(reviewing.referrerPersona) })} /> : null}
    </Stack>
  );
}
