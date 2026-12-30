import CheckIcon from '@mui/icons-material/Check';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import { Alert, AlertTitle, Avatar, Box, Button, ButtonBase, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Paper, Stack, TextField, Typography, useMediaQuery, useTheme } from '@mui/material';
import React, { useCallback, useEffect, useState } from 'react';
import { catalogStorePath } from '../../../../constants/food';
import { useApiClient } from '../../../../hooks/useApiClient';
import { hasCopy, useBonusCopy } from './copy';
import { REJECTION_CODES, canApprove, canReject, countryName, dateTime, errorText, longDate, price, rejectionLines, type Campaign, type Referral, type RejectionCode, type ReviewDetail, type ReviewImage, type ReviewItemsPage } from './model';
import { API, Confirm } from './parts';

type Gallery = { title: string; images: ReviewImage[]; index: number };

const darkButton = { color: 'common.white' };

function PhotoGallery({ g, onChange, onClose }: { g: Gallery; onChange: (g: Gallery) => void; onClose: () => void }) {
  const { tr } = useBonusCopy();
  const [zoom, setZoom] = useState(false);
  const [before, setBefore] = useState(false);
  const [broken, setBroken] = useState<string | null>(null);
  const img = g.images[g.index];
  const url = before && img.uploadedUrl ? img.uploadedUrl : img.url;
  const many = g.images.length > 1;
  const go = (d: number) => {
    setZoom(false); setBefore(false);
    onChange({ ...g, index: (g.index + d + g.images.length) % g.images.length });
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (!many) return;
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
  };
  return (
    <Dialog open fullScreen onClose={onClose} onKeyDown={onKey} aria-label={g.title} slotProps={{ paper: { sx: { bgcolor: 'grey.900', color: 'common.white' } } }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 2, py: 1 }}>
        <Typography sx={{ flex: 1, minWidth: 0, color: 'common.white' }} noWrap>{g.title}{many ? ' · ' + tr('g_count', { i: g.index + 1, n: g.images.length }) : ''}</Typography>
        <IconButton sx={darkButton} aria-label={tr(zoom ? 'g_zoomOut' : 'g_zoomIn')} onClick={() => setZoom(!zoom)}>{zoom ? <ZoomOutIcon /> : <ZoomInIcon />}</IconButton>
        <IconButton sx={darkButton} aria-label={tr('close')} onClick={onClose}><CloseIcon /></IconButton>
      </Stack>
      <Box sx={{ flex: 1, minHeight: 0, overflow: zoom ? 'auto' : 'hidden', display: 'flex', alignItems: zoom ? 'flex-start' : 'center', justifyContent: zoom ? 'flex-start' : 'center' }}>
        {broken === url ? (
          <Stack alignItems="center" spacing={1}>
            <Typography sx={{ color: 'common.white' }}>{tr('g_broken')}</Typography>
            <Button href={url} target="_blank" rel="noopener noreferrer" sx={darkButton}>{tr('g_open')}</Button>
          </Stack>
        ) : (
          <Box component="img" src={url} alt={g.title} onClick={() => setZoom(!zoom)} onError={() => setBroken(url)}
            sx={zoom ? { width: '200%', maxWidth: 'none', flexShrink: 0, cursor: 'zoom-out' } : { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', cursor: 'zoom-in' }} />
        )}
      </Box>
      <Stack direction="row" alignItems="center" justifyContent="center" spacing={2} sx={{ py: 1 }}>
        {many ? <IconButton sx={darkButton} aria-label={tr('g_prev')} onClick={() => go(-1)}><ChevronLeftIcon /></IconButton> : null}
        {img.uploadedUrl ? <Button sx={darkButton} onClick={() => setBefore(!before)}>{tr(before ? 'g_after' : 'g_before')}</Button> : null}
        {many ? <IconButton sx={darkButton} aria-label={tr('g_next')} onClick={() => go(1)}><ChevronRightIcon /></IconButton> : null}
      </Stack>
    </Dialog>
  );
}

const STATUS_COLOR: Record<string, 'success' | 'error' | 'warning' | 'default'> = { approved: 'success', rejected: 'error', pending: 'warning', ai_reviewing: 'warning', proposal_pending: 'warning' };

/** Mounted only while open, so nothing is fetched ahead of time. */
export function ReviewPanel({ c, r, approveBody, onClose, onDecide }: {
  c: Campaign; r: Referral; approveBody: string; onClose: () => void;
  /** Resolves to an error message, or null once the decision is recorded. */
  onDecide: (body: { decision: 'approve' | 'reject'; reason?: string; reasonCodes?: RejectionCode[] }) => Promise<string | null>;
}) {
  const { tr, lang } = useBonusCopy();
  const api = useApiClient();
  const small = useMediaQuery(useTheme().breakpoints.down('sm'));
  const [d, setD] = useState<ReviewDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [gallery, setGallery] = useState<Gallery | null>(null);
  const [mode, setMode] = useState<'view' | 'approve' | 'reject'>('view');
  const [codes, setCodes] = useState<RejectionCode[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const fallback = tr('failed');
  const path = API + '/' + c.id + '/referrals/' + r.businessId;

  const load = useCallback(async () => {
    setError(null);
    try { setD((await api.get(path)).data); } catch (e) { setError(errorText(e, fallback)); }
  }, [api, path, fallback]);
  useEffect(() => { void load(); }, [load]);

  const more = async () => {
    if (!d || d.nextOffset == null) return;
    setLoadingMore(true); setError(null);
    try {
      const page: ReviewItemsPage = (await api.get(path + '/items?offset=' + d.nextOffset)).data;
      setD({ ...d, items: [...d.items, ...page.items.filter((i) => !d.items.some((x) => x.id === i.id))], nextOffset: page.nextOffset });
    } catch (e) { setError(errorText(e, fallback)); } finally { setLoadingMore(false); }
  };

  const decide = async (body: Parameters<typeof onDecide>[0]) => {
    setBusy(true); setFailed(null);
    const problem = await onDecide(body);
    setBusy(false);
    if (problem) setFailed(problem);
  };

  // The fresh decision wins over a list that may be stale.
  const current: Referral = d ? { ...r, reviewStatus: d.review?.status ?? null } : r;
  const open = !!d && d.review?.status !== 'rejected';
  const approvable = open && canApprove(c, current);
  const rejectable = open && canReject(c, current);
  const when = (iso: string) => dateTime(iso, c.timezone, lang);

  const b = d?.business;
  const ref = d?.referrer;
  const kind = b ? (b.isRestaurant ? [tr('rv_restaurant'), b.cuisine].filter(Boolean).join(' · ') : hasCopy('rv_' + b.mainInterest) ? tr(('rv_' + b.mainInterest) as 'rv_both') : '') : '';
  const facts: [string, React.ReactNode][] = d && b && ref ? [
    [tr('rv_category'), b.categories.length ? b.categories.join(', ') : kind || '—'],
    [tr('rv_location'), [b.city, countryName(b.country, lang)].filter(Boolean).join(', ') || '—'],
    [tr('rv_signedUp'), when(b.signedUpAt)],
    [tr('contract'), !b.contractSigned ? tr('rv_unsigned') : b.contractSignedAt ? tr('rv_signedOn', { date: longDate(b.contractSignedAt, c.timezone, lang) }) : tr('rv_signed')],
    [tr('rv_items'), d.approvedItems + ' / ' + c.minItems],
    [tr('referrer'), (ref.name || '—') + ' (' + tr(ref.persona) + (ref.businessName && ref.businessName !== ref.name ? ' · ' + ref.businessName : '') + ')'],
    [tr('rv_code'), ref.code || '—'],
  ] : [];
  const toggle = (k: RejectionCode) => setCodes((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));

  return (
    <Dialog open fullWidth maxWidth="lg" fullScreen={small} scroll="paper" onClose={busy ? undefined : onClose} aria-labelledby="referral-review-title">
      <DialogTitle id="referral-review-title" component="div" sx={{ pr: 7, pl: { xs: 2, sm: 3 } }}>
        <Stack direction="row" spacing={2} alignItems="center">
          {b?.logoUrl ? (
            <ButtonBase sx={{ borderRadius: 2 }} aria-label={tr('rv_enlarge', { name: b.name })}
              onClick={() => setGallery({ title: b.name, images: [{ id: 'logo', url: b.logoUrl as string, uploadedUrl: null }], index: 0 })}>
              <Avatar variant="rounded" src={b.logoUrl} alt="" sx={{ width: 72, height: 72 }} />
            </ButtonBase>
          ) : <Avatar variant="rounded" sx={{ width: 72, height: 72, fontSize: 28 }}>{r.businessName.slice(0, 1).toUpperCase()}</Avatar>}
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h5" component="h2">{r.businessName}</Typography>
            {kind ? <Typography variant="body2" color="text.secondary">{kind}</Typography> : null}
            {b ? (b.storeId
              ? <Button size="small" sx={{ ml: -0.75 }} href={catalogStorePath(b.storeId, b.isRestaurant)} target="_blank" rel="noopener noreferrer" endIcon={<OpenInNewIcon fontSize="small" />}>{tr('rv_store')}</Button>
              : <Typography variant="caption" color="text.secondary">{tr('rv_noStore')}</Typography>) : null}
          </Box>
        </Stack>
        <IconButton aria-label={tr('close')} onClick={onClose} disabled={busy} sx={{ position: 'absolute', right: 12, top: 12 }}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ px: { xs: 2, sm: 3 } }}>
        <Stack spacing={3}>
          {error ? <Alert severity="error" action={d ? undefined : <Button color="inherit" onClick={() => void load()}>{tr('retry')}</Button>}>{error}</Alert> : null}
          {!d && !error ? <CircularProgress sx={{ alignSelf: 'center', my: 6 }} /> : null}
          {d && mode === 'reject' ? (
            <Stack spacing={2.5} sx={{ maxWidth: 720 }}>
              <Box>
                <Typography variant="h6" component="h3">{tr('rejectTitle', { business: r.businessName })}</Typography>
                <Typography color="text.secondary">{tr('rj_help')}</Typography>
              </Box>
              <Box role="group" aria-label={tr('rj_help')} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                {REJECTION_CODES.map((k) => {
                  const on = codes.includes(k);
                  return <Chip key={k} clickable aria-pressed={on} color={on ? 'error' : 'default'} variant={on ? 'filled' : 'outlined'}
                    icon={on ? <CheckIcon /> : undefined} label={tr(('rj_' + k) as 'rj_prices_off')} onClick={() => toggle(k)}
                    sx={{ height: 'auto', minHeight: 36, py: 0.5, '& .MuiChip-label': { whiteSpace: 'normal' } }} />;
                })}
              </Box>
              <TextField fullWidth multiline minRows={3} label={tr(codes.length ? 'rj_note' : 'rj_noteRequired')} value={note}
                onChange={(e) => setNote(e.target.value)} slotProps={{ htmlInput: { maxLength: 500 } }} />
              <Alert severity="warning">{tr('rj_warn', { referrer: d.referrer.name || r.referrerName || tr(r.referrerPersona) })}</Alert>
            </Stack>
          ) : null}
          {d && mode !== 'reject' ? (
            <>
              {d.review ? (
                <Alert severity={d.review.status === 'rejected' ? 'error' : 'success'}>
                  <AlertTitle>{[tr(d.review.status === 'rejected' ? 'rv_decision_rejected' : 'rv_decision_approved') + (d.review.reviewerName ? ' ' + tr('rv_by', { name: d.review.reviewerName }) : ''), d.review.reviewedAt ? when(d.review.reviewedAt) : ''].filter(Boolean).join(' · ')}</AlertTitle>
                  {rejectionLines(d.review, tr).map((line, i) => <Typography key={i} variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{line}</Typography>)}
                </Alert>
              ) : null}
              <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(auto-fill, minmax(200px, 1fr))' }, overflowWrap: 'anywhere' }}>
                {facts.map(([k, v]) => (
                  <Box key={k}>
                    <Typography variant="caption" color="text.secondary">{k}</Typography>
                    <Typography variant="body1" fontWeight={600}>{v}</Typography>
                  </Box>
                ))}
              </Box>
              <Box>
                <Typography variant="h6" component="h3">{tr('rv_itemsTitle', { n: d.totalItems })}</Typography>
                <Typography variant="body2" color="text.secondary">{tr(d.items.length ? 'rv_itemsHelp' : 'rv_noItems')}</Typography>
              </Box>
              <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fill, minmax(300px, 1fr))' } }}>
                {d.items.map((it) => {
                  const show = (index: number) => setGallery({ title: it.title, images: it.images, index });
                  const key = 'm_' + it.moderationStatus;
                  return (
                    <Paper key={it.id} variant="outlined" sx={{ overflow: 'hidden', borderRadius: 2 }}>
                      {it.images.length ? (
                        <ButtonBase onClick={() => show(0)} aria-label={tr('rv_enlarge', { name: it.title })} sx={{ display: 'block', width: '100%', bgcolor: 'action.hover', cursor: 'zoom-in' }}>
                          <Box component="img" src={it.images[0].url} alt={it.title} loading="lazy" sx={{ display: 'block', width: '100%', aspectRatio: '1 / 1', objectFit: 'contain' }} />
                        </ButtonBase>
                      ) : (
                        <Box sx={{ aspectRatio: '1 / 1', display: 'grid', placeItems: 'center', bgcolor: 'action.hover' }}><Typography color="text.secondary">{tr('rv_noImg')}</Typography></Box>
                      )}
                      <Stack spacing={1} sx={{ p: 1.5 }}>
                        {it.images.length > 1 ? (
                          <Stack direction="row" spacing={1} sx={{ overflowX: 'auto' }}>
                            {it.images.slice(1).map((im, i) => (
                              <ButtonBase key={im.id} onClick={() => show(i + 1)} aria-label={tr('rv_enlarge', { name: it.title }) + ' ' + (i + 2)} sx={{ flexShrink: 0 }}>
                                <Box component="img" src={im.url} alt="" loading="lazy" sx={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 1 }} />
                              </ButtonBase>
                            ))}
                          </Stack>
                        ) : null}
                        <Typography fontWeight={600}>{it.title}</Typography>
                        <Stack direction="row" spacing={3}>
                          <Box><Typography variant="caption" color="text.secondary">{tr('rv_client')}</Typography><Typography fontWeight={600}>{price(it.clientPrice, it.currency, lang)}</Typography></Box>
                          <Box><Typography variant="caption" color="text.secondary">{tr('rv_net')}</Typography><Typography>{price(it.netPrice, it.currency, lang)}</Typography></Box>
                        </Stack>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                          {it.moderationStatus ? <Chip size="small" color={STATUS_COLOR[it.moderationStatus] ?? 'default'} label={hasCopy(key) ? tr(key) : it.moderationStatus} /> : null}
                          {!it.active ? <Chip size="small" variant="outlined" label={tr('rv_hidden')} /> : null}
                          <Typography variant="caption" color="text.secondary">{it.imageCount === 1 ? tr('rv_img1') : tr('rv_imgs', { n: it.imageCount })}</Typography>
                        </Stack>
                      </Stack>
                    </Paper>
                  );
                })}
              </Box>
              {d.nextOffset != null ? <Button sx={{ alignSelf: 'center' }} disabled={loadingMore} onClick={() => void more()}>{tr('rv_more')}</Button> : null}
            </>
          ) : null}
        </Stack>
      </DialogContent>
      {failed ? <Alert severity="error" sx={{ borderRadius: 0 }}>{failed}</Alert> : null}
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
        {mode === 'reject' ? (
          <>
            <Button disabled={busy} onClick={() => { setFailed(null); setMode('view'); }}>{tr('rj_back')}</Button>
            <Button variant="contained" color="error" disabled={busy || (!codes.length && !note.trim())}
              onClick={() => void decide({ decision: 'reject', reasonCodes: codes, ...(note.trim() ? { reason: note.trim() } : {}) })}>{tr('rj_confirm')}</Button>
          </>
        ) : (
          <>
            {rejectable && !approvable && (r.stage === 'contract' || r.stage === 'items')
              ? <Typography variant="body2" color="text.secondary" sx={{ flex: 1, minWidth: 200 }}>{tr('rv_wait', { n: c.minItems })}</Typography> : null}
            {!rejectable && !approvable ? <Button onClick={onClose}>{tr('close')}</Button> : null}
            {rejectable ? <Button color="error" variant="outlined" onClick={() => { setFailed(null); setMode('reject'); }}>{tr('reject')}</Button> : null}
            {approvable ? <Button variant="contained" onClick={() => setMode('approve')}>{tr('approve')}</Button> : null}
          </>
        )}
      </DialogActions>
      {gallery ? <PhotoGallery g={gallery} onChange={setGallery} onClose={() => setGallery(null)} /> : null}
      {mode === 'approve' ? <Confirm title={tr('approveTitle', { business: r.businessName })} body={approveBody} action={tr('approve')}
        onClose={() => setMode('view')} onConfirm={() => decide({ decision: 'approve' })} /> : null}
    </Dialog>
  );
}
