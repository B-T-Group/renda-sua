import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, Paper, Stack, Typography } from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useApiClient } from '../../../../hooks/useApiClient';
import { useBonusCopy } from './copy';
import { capacity, money, type Audience, type Campaign } from './model';

export const API = '/admin/referral-bounties';

export function Section({ title, help, children }: { title: string; help?: string; children: React.ReactNode }) {
  return (
    <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
      <Typography variant="h6" component="h2">{title}</Typography>
      {help ? <Typography variant="body2" color="text.secondary">{help}</Typography> : null}
      <Stack spacing={2.5} sx={{ mt: 2.5 }}>{children}</Stack>
    </Paper>
  );
}

export function Row({ children }: { children: React.ReactNode }) {
  return <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fit, minmax(180px, 1fr))' } }}>{children}</Box>;
}

export function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <Stack spacing={1}>
      {rows.map(([k, v]) => (
        <Stack key={k} direction="row" justifyContent="space-between" spacing={2}>
          <Typography variant="body2" color="text.secondary">{k}</Typography>
          <Typography variant="body2" fontWeight={600} textAlign="right">{v}</Typography>
        </Stack>
      ))}
    </Stack>
  );
}

export function StateChip({ c }: { c: Campaign }) {
  const { tr } = useBonusCopy();
  const color = c.state === 'live' ? 'success' : c.state === 'scheduled' ? 'info' : 'default';
  return (
    <Box>
      <Chip size="small" color={color} label={tr(('s_' + c.state) as 's_live')} />
      {c.endReason ? <Typography variant="caption" display="block" color="text.secondary">{tr(('e_' + c.endReason) as 'e_expired')}</Typography> : null}
    </Box>
  );
}

export function BudgetBar({ budget, committed, amount, currency }: { budget: number; committed: number; amount: number; currency: string }) {
  const { tr, lang } = useBonusCopy();
  const left = Math.max(0, budget - committed);
  return (
    <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'action.hover' }}>
      <Typography fontWeight={600} sx={{ mb: 1 }}>{tr('remaining', { amount: money(left, currency, lang) })}</Typography>
      <LinearProgress variant="determinate" color="success" value={budget > 0 ? (left / budget) * 100 : 0} sx={{ height: 8, borderRadius: 4 }} />
      <Typography variant="caption" color="text.secondary">{tr('spent', { n: capacity(committed, amount), left: capacity(left, amount) })}</Typography>
    </Box>
  );
}

/** Counts for both audiences in one request per market. */
export function useAudience(country: string): Audience | null {
  const api = useApiClient();
  const [found, setFound] = useState<{ country: string; a: Audience } | null>(null);
  useEffect(() => {
    let live = true;
    api.get(API + '/audience?countryCode=' + country + '&personas=agent,business')
      .then((r) => { if (live) setFound({ country, a: r.data }); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [api, country]);
  return found?.country === country ? found.a : null;
}

export function Confirm({ title, body, action, danger, disabled, onClose, onConfirm, children }: {
  title: string; body?: string; action: string; danger?: boolean; disabled?: boolean;
  onClose: () => void; onConfirm: () => Promise<void>; children?: React.ReactNode;
}) {
  const { tr } = useBonusCopy();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { await onConfirm(); } finally { setBusy(false); onClose(); }
  };
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        {body ? <Typography>{body}</Typography> : null}
        {children}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>{tr('cancel')}</Button>
        <Button variant="contained" color={danger ? 'error' : 'primary'} disabled={busy || disabled} onClick={() => void run()}>{action}</Button>
      </DialogActions>
    </Dialog>
  );
}
