import { Alert, Button, CircularProgress, Stack, TableCell, TableRow, Typography } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from '../../../../hooks/useApiClient';
import { ProgramTable, programRowSx } from '../shared';
import { useBonusCopy } from './copy';
import { DetailView } from './DetailView';
import { Editor } from './Editor';
import { dateTime, errorText, money, type Campaign, type Setup } from './model';
import { API, StateChip } from './parts';

type View = { kind: 'list' } | { kind: 'edit'; draft: Campaign | null; setup: Setup } | { kind: 'detail'; id: string; notice?: string };

export function ReferralBonusAdmin() {
  const { tr, lang } = useBonusCopy();
  const api = useApiClient();
  const [view, setView] = useState<View>({ kind: 'list' });
  const [rows, setRows] = useState<Campaign[] | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const fallback = tr('failed');

  const load = useCallback(async () => {
    setError(null);
    try { setRows((await api.get(API)).data || []); } catch (e) { setError(errorText(e, fallback)); }
  }, [api, fallback]);
  useEffect(() => { void load(); }, [load]);

  const home = () => { setView({ kind: 'list' }); void load(); };
  const edit = async (draft: Campaign | null) => {
    setOpening(true); setError(null);
    try {
      const s: Setup = setup ?? (await api.get(API + '/setup')).data;
      setSetup(s);
      if (!s.markets.length) setError(tr('noMarkets'));
      else setView({ kind: 'edit', draft, setup: s });
    } catch (e) { setError(errorText(e, fallback)); } finally { setOpening(false); }
  };

  if (view.kind === 'edit') return <Editor setup={view.setup} draft={view.draft} onClose={home} onLaunched={(id) => setView({ kind: 'detail', id, notice: tr('launched') })} />;
  if (view.kind === 'detail') return <DetailView id={view.id} notice={view.notice} onBack={home} />;
  return (
    <Stack spacing={3}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
        <Typography color="text.secondary">{tr('intro')}</Typography>
        <Button variant="contained" sx={{ flexShrink: 0 }} disabled={opening} onClick={() => void edit(null)}>{tr('create')}</Button>
      </Stack>
      {error ? <Alert severity="error" action={rows ? undefined : <Button color="inherit" onClick={() => void load()}>{tr('retry')}</Button>}>{error}</Alert> : null}
      {!rows && !error ? <CircularProgress /> : null}
      {rows ? (
        <ProgramTable title={tr('title')} note={rows.length ? undefined : tr('empty')}
          columns={[{ label: tr('campaign') }, { label: tr('status') }, { label: tr('runs') }, { label: tr('amount') }, { label: tr('budget') }, { label: tr('actions'), align: 'right' }]}>
          {rows.map((c) => (
            <TableRow key={c.id} sx={programRowSx}>
              <TableCell><b>{c.name}</b><Typography variant="caption" display="block">{c.countryCode} · {c.personas.map((p) => tr(p === 'agent' ? 'agents' : 'businesses')).join(', ')}</Typography></TableCell>
              <TableCell><StateChip c={c} /></TableCell>
              <TableCell>{dateTime(c.startsAt, c.timezone, lang)} – {dateTime(c.endsAt, c.timezone, lang)}</TableCell>
              <TableCell>{money(c.amount, c.currency, lang)}</TableCell>
              <TableCell>{money(c.committed, c.currency, lang)} / {money(c.budget, c.currency, lang)}</TableCell>
              <TableCell align="right">
                {c.status === 'draft'
                  ? <Button size="small" disabled={opening} onClick={() => void edit(c)}>{tr('edit')}</Button>
                  : <Button size="small" onClick={() => setView({ kind: 'detail', id: c.id })}>{tr('open')}</Button>}
              </TableCell>
            </TableRow>
          ))}
        </ProgramTable>
      ) : null}
    </Stack>
  );
}
