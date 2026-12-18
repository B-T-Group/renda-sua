import BarChartOutlinedIcon from '@mui/icons-material/BarChartOutlined';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { PlatformPermissions } from '../../../constants/platformPermissions';
import { useAdminBoosts } from '../../../hooks/useAdminBoosts';
import { usePermission, usePermissions } from '../../../hooks/usePermissions';
import { brandTokens } from '../../../theme/brandTokens';
import {
  ADMIN_BOOST_FILTERS,
  APPROVE_NOTES_MAX,
  REJECT_REASON_MAX,
  adminBoostActions,
  adminBoostCanViewStats,
  adminBoostFilterCounts,
  adminBoostMatchesFilter,
  adminBoostPackageName,
  adminBoostSpendPercent,
  formatAdminBoostDate,
  isMetaPaused,
  isValidRejectReason,
  type AdminBoostAction,
  type AdminBoostFilter,
  type AdminBoostQueueItem,
} from '../../../utils/adminBoosts';
import { boostScopedPath, formatBoostMoney } from '../../../utils/businessBoosts';
import BoostBusinessPickerDialog from './BoostBusinessPickerDialog';

type DialogState = { action: AdminBoostAction; item: AdminBoostQueueItem } | null;

const NBSP = '\u00A0';

function statusTone(status: string): { bg: string; fg: string } {
  switch (status) {
    case 'paid':
    case 'in_review':
    case 'paused':
      return { bg: brandTokens.accent.tint, fg: brandTokens.accent.text };
    case 'submitted':
    case 'in_meta_review':
      return { bg: alpha(brandTokens.primary.main, 0.1), fg: brandTokens.primary.dark };
    case 'active':
      return { bg: brandTokens.success.soft, fg: brandTokens.success.dark };
    default:
      return { bg: alpha('#000', 0.06), fg: 'inherit' };
  }
}

function Field({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.3 }}>
        {label}
      </Typography>
      <Typography
        variant="body2"
        fontWeight={600}
        sx={{ wordBreak: 'break-word', fontFamily: mono ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : undefined }}
      >
        {value}
      </Typography>
    </Box>
  );
}

const AdminBoostsReviewPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || 'en';
  const isFr = lang.startsWith('fr');
  const colon = isFr ? NBSP + ':' : ':';
  const allowed = usePermission(PlatformPermissions.MANAGE_BUSINESSES);
  // Only a superuser can boost another business or open another business’s boost stats (backend boost scope).
  const { isSuperuser } = usePermissions();
  const [pickerOpen, setPickerOpen] = useState(false);
  const q = useAdminBoosts(allowed);
  const [filter, setFilter] = useState<AdminBoostFilter>('all');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [text, setText] = useState('');
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const counts = useMemo(
    () => adminBoostFilterCounts(q.items, q.completedItems ? q.completedItems.length : null),
    [q.items, q.completedItems]
  );
  const visible = useMemo(() => {
    if (filter === 'completed') return q.completedItems ?? [];
    return q.items.filter((i) => adminBoostMatchesFilter(i.status, filter));
  }, [q.items, q.completedItems, filter]);

  const selectFilter = (f: AdminBoostFilter) => {
    setFilter(f);
    if (f === 'completed' && q.completedItems === null && !q.completedLoading) {
      void q.loadCompleted();
    }
  };

  const handleRefresh = () => {
    void q.refresh();
    if (filter === 'completed' || q.completedItems !== null) {
      void q.loadCompleted();
    }
  };

  const statusLabel = (s: string) => {
    switch (s) {
      case 'paid':
        return t('admin.boosts.status.paid', 'Paid');
      case 'in_review':
        return t('admin.boosts.status.in_review', 'In review');
      case 'submitted':
        return t('admin.boosts.status.submitted', 'Submitted (paused on Meta)');
      case 'in_meta_review':
        return t('admin.boosts.status.in_meta_review', 'Meta review');
      case 'active':
        return t('admin.boosts.status.active', 'Active');
      case 'paused':
        return t('admin.boosts.status.paused', 'Paused');
      case 'completed':
        return t('admin.boosts.status.completed', 'Completed');
      default:
        return s;
    }
  };
  const filterLabel = (f: AdminBoostFilter) => {
    switch (f) {
      case 'review':
        return t('admin.boosts.filters.review', 'In review');
      case 'meta':
        return t('admin.boosts.filters.meta', 'Meta review');
      case 'active':
        return t('admin.boosts.filters.active', 'Active');
      case 'paused':
        return t('admin.boosts.filters.paused', 'Paused');
      case 'completed':
        return t('admin.boosts.filters.completed', 'Completed');
      default:
        return t('admin.boosts.filters.all', 'All');
    }
  };
  const actionLabel = (a: AdminBoostAction) => {
    switch (a) {
      case 'approve':
        return t('admin.boosts.actions.approve', 'Approve');
      case 'reject':
        return t('admin.boosts.actions.reject', 'Reject');
      case 'activate':
        return t('admin.boosts.actions.activate', 'Activate');
      case 'resume':
        return t('admin.boosts.actions.resume', 'Resume');
      default:
        return t('admin.boosts.actions.pause', 'Pause');
    }
  };

  const openDialog = (action: AdminBoostAction, item: AdminBoostQueueItem) => {
    setText('');
    setDialogError(null);
    setDialog({ action, item });
  };
  const closeDialog = () => {
    if (q.busyId) return;
    setDialog(null);
  };

  const confirmDialog = async () => {
    if (!dialog) return;
    const { action, item } = dialog;
    if (action === 'reject' && !isValidRejectReason(text)) return;
    setDialogError(null);
    const res =
      action === 'approve'
        ? await q.approve(item.id, text)
        : action === 'reject'
          ? await q.reject(item.id, text)
          : action === 'activate'
            ? await q.activate(item.id)
            : action === 'resume'
              ? await q.resume(item.id)
              : await q.pause(item.id);
    if (res.ok) {
      setDialog(null);
      setNotice(
        action === 'approve'
          ? t('admin.boosts.done.approve', 'Boost approved and sent to Meta for review. Delivery starts automatically once Meta approves it.')
          : action === 'reject'
            ? t('admin.boosts.done.reject', 'Boost rejected. The business sees your reason.')
            : action === 'activate'
              ? t('admin.boosts.done.activate', 'Boost activated on Meta. It goes live after Meta review.')
              : action === 'resume'
                ? t('admin.boosts.done.resume', 'Boost resumed on Meta.')
                : t('admin.boosts.done.pause', 'Boost paused on Meta.')
      );
    } else {
      setDialogError(
        res.message === 'action'
          ? t('admin.boosts.actionError', 'The action failed. Refresh and try again.')
          : res.message
      );
    }
  };

  if (!allowed) {
    return (
      <Box sx={{ py: 4 }}>
        <Typography>{t('admin.itemAppeals.accessDenied', 'Access denied')}</Typography>
      </Box>
    );
  }

  const money = (v: number | string | null | undefined, cur: string) => formatBoostMoney(v, cur, lang);
  const busy = !!q.busyId;

  const renderCard = (item: AdminBoostQueueItem) => {
    const actions = adminBoostActions(item);
    const showViewStats = isSuperuser && adminBoostCanViewStats(item.status);
    const tone = statusTone(item.status);
    const spendPct = adminBoostSpendPercent(item.meta_spend_to_date_cad, item.meta_spend_cad);
    const businessName = item.business?.name || t('admin.boosts.unknownBusiness', 'Unknown business');
    const locationName = item.business_location?.name;
    const pausedOnMeta = item.status === 'active' && isMetaPaused(item.meta_effective_status);
    const statsHref = boostScopedPath('/business/boosts/' + encodeURIComponent(item.id), item.business_id);
    return (
      <Card key={item.id} variant="outlined" data-testid={'admin-boost-' + item.id} sx={{ borderRadius: 2 }}>
        <CardContent sx={{ '&:last-child': { pb: 2 } }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1} alignItems={{ sm: 'flex-start' }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h6" component="h2" sx={{ fontFamily: 'inherit', lineHeight: 1.3 }}>
                {businessName}
              </Typography>
              {locationName && locationName !== businessName ? (
                <Typography variant="body2" color="text.secondary">
                  {locationName}
                </Typography>
              ) : null}
              <Typography variant="body2" color="text.secondary">
                {adminBoostPackageName(item.package_id, lang)}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Chip
                size="small"
                label={statusLabel(item.status)}
                sx={{ bgcolor: tone.bg, color: tone.fg, fontWeight: 700 }}
              />
              {pausedOnMeta ? (
                <Chip size="small" variant="outlined" label={t('admin.boosts.pausedOnMeta', 'Paused on Meta')} />
              ) : null}
            </Stack>
          </Stack>

          <Box
            sx={{
              mt: 2,
              display: 'grid',
              gap: 1.5,
              gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
            }}
          >
            <Field label={t('admin.boosts.fields.adBudget', 'Ad budget')} value={money(item.ad_budget_amount, item.currency)} />
            <Field label={t('admin.boosts.fields.fee', 'Rendasua fee')} value={money(item.fee_amount, item.currency)} />
            <Field label={t('admin.boosts.fields.total', 'Total paid')} value={money(item.total_amount, item.currency)} />
            <Box sx={{ minWidth: 0 }}>
              <Field
                label={t('admin.boosts.fields.metaSpend', 'Meta spend')}
                value={
                  spendPct == null
                    ? '—'
                    : t('admin.boosts.fields.metaSpendValue', '{{spent}} of {{budget}}', {
                        spent: money(item.meta_spend_to_date_cad ?? 0, 'CAD'),
                        budget: money(item.meta_spend_cad, 'CAD'),
                      })
                }
              />
              {spendPct != null ? (
                <LinearProgress
                  variant="determinate"
                  value={spendPct}
                  aria-label={t('admin.boosts.fields.metaSpend', 'Meta spend')}
                  sx={{ mt: 0.5, height: 6, borderRadius: 3, '& .MuiLinearProgress-bar': { bgcolor: brandTokens.primary.main } }}
                />
              ) : null}
            </Box>
            <Field label={t('admin.boosts.fields.paidAt', 'Paid')} value={formatAdminBoostDate(item.paid_at, lang)} />
            <Field label={t('admin.boosts.fields.approvedAt', 'Approved')} value={formatAdminBoostDate(item.approved_at, lang)} />
            <Field label={t('admin.boosts.fields.submittedAt', 'Submitted to Meta')} value={formatAdminBoostDate(item.submitted_at, lang)} />
            <Field
              label={t('admin.boosts.fields.metaCampaign', 'Meta campaign')}
              mono={!!item.meta_campaign_id}
              value={
                item.meta_campaign_id ? (
                  <>
                    <Box component="span" sx={{ display: 'block' }}>{item.meta_campaign_id}</Box>
                    {item.meta_effective_status ? (
                      <Box component="span" sx={{ display: 'block', fontFamily: 'inherit', fontWeight: 500, color: 'text.secondary' }}>
                        {item.meta_effective_status}
                      </Box>
                    ) : null}
                  </>
                ) : (
                  t('admin.boosts.fields.noCampaign', 'Not created yet')
                )
              }
            />
          </Box>

          {item.ops_notes ? (
            <Alert severity="info" icon={false} sx={{ mt: 2, py: 0.5 }}>
              <strong>{t('admin.boosts.fields.opsNotes', 'Ops notes')}{colon}</strong> {item.ops_notes}
            </Alert>
          ) : null}
          {item.rejection_reason ? (
            <Alert severity="warning" icon={false} sx={{ mt: 2, py: 0.5 }}>
              <strong>{t('admin.boosts.fields.rejectionReason', 'Rejection reason')}{colon}</strong> {item.rejection_reason}
            </Alert>
          ) : null}

          {item.status === 'paid' ? (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              {t('admin.boosts.hints.paid', 'Payment received. This boost moves to review automatically.')}
            </Typography>
          ) : null}
          {item.status === 'in_meta_review' ? (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              {t('admin.boosts.hints.inMetaReview', 'Started on Meta. Waiting for Meta to finish its review before delivery begins.')}
            </Typography>
          ) : null}
          {item.status === 'paused' ? (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              {t('admin.boosts.hints.pausedStatus', 'Paused and not spending. Can be resumed while budget remains.')}
            </Typography>
          ) : null}
          {pausedOnMeta ? (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              {t('admin.boosts.hints.paused', 'The Meta campaign is paused, so this boost is not spending.')}
            </Typography>
          ) : null}

          {actions.length > 0 || showViewStats ? (
            <>
              <Divider sx={{ my: 2 }} />
              <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
                {showViewStats ? (
                  <Button
                    component={RouterLink}
                    to={statsHref}
                    variant="outlined"
                    startIcon={<BarChartOutlinedIcon />}
                    data-testid={'admin-boost-stats-' + item.id}
                    sx={{ mr: 'auto' }}
                  >
                    {t('admin.boosts.actions.viewStats', 'View stats')}
                  </Button>
                ) : null}
                {actions.map((a) => (
                  <Button
                    key={a}
                    variant={a === 'reject' || a === 'pause' ? 'outlined' : 'contained'}
                    color={a === 'reject' ? 'error' : 'primary'}
                    disabled={busy}
                    onClick={() => openDialog(a, item)}
                    sx={{ minWidth: 120 }}
                  >
                    {q.busyId === item.id ? <CircularProgress size={18} color="inherit" /> : actionLabel(a)}
                  </Button>
                ))}
              </Stack>
            </>
          ) : null}
        </CardContent>
      </Card>
    );
  };

  const d = dialog;
  const dialogTitle = !d
    ? ''
    : d.action === 'approve'
      ? t('admin.boosts.dialogs.approveTitle', 'Approve this boost?')
      : d.action === 'reject'
        ? t('admin.boosts.dialogs.rejectTitle', 'Reject this boost?')
        : d.action === 'activate'
          ? t('admin.boosts.dialogs.activateTitle', 'Activate this boost on Meta?')
          : d.action === 'resume'
            ? t('admin.boosts.dialogs.resumeTitle', 'Resume this boost on Meta?')
            : t('admin.boosts.dialogs.pauseTitle', 'Pause this boost on Meta?');

  const isLoadingList = filter === 'completed' ? q.completedLoading && q.completedItems === null : q.loading && q.items.length === 0;

  return (
    <Box sx={{ py: { xs: 1, md: 2 } }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1} sx={{ mb: 1 }}>
        <Box>
          <Typography variant="h4" component="h1">
            {t('admin.boosts.title', 'Boost review')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t(
              'admin.boosts.subtitle',
              'Approve paid boosts to start them on Meta automatically, and pause or resume live campaigns.'
            )}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          {isSuperuser ? (
            <Button variant="contained" startIcon={<CampaignOutlinedIcon />} data-testid="admin-boost-business" onClick={() => setPickerOpen(true)}>
              {t('admin.boostBusiness.title', 'Boost a business')}
            </Button>
          ) : null}
          {q.metaClient ? (
            <Chip
              size="small"
              variant="outlined"
              data-testid="meta-client"
              label={
                q.metaClient === 'graph'
                  ? t('admin.boosts.metaClient.graph', 'Meta: live')
                  : t('admin.boosts.metaClient.stub', 'Meta: test mode (nothing is sent to Meta)')
              }
              sx={
                q.metaClient === 'graph'
                  ? { borderColor: brandTokens.success.main, color: brandTokens.success.dark }
                  : { borderColor: brandTokens.accent.dark, color: brandTokens.accent.text }
              }
            />
          ) : null}
          <Button variant="outlined" onClick={handleRefresh} disabled={q.loading || q.completedLoading || busy}>
            {t('common.refresh', 'Refresh')}
          </Button>
        </Stack>
      </Stack>

      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap role="tablist" sx={{ my: 2 }}>
        {ADMIN_BOOST_FILTERS.map((f) => {
          const selected = filter === f;
          const count = counts[f];
          return (
            <Chip
              key={f}
              role="tab"
              aria-selected={selected}
              clickable
              onClick={() => selectFilter(f)}
              label={count === null ? filterLabel(f) : filterLabel(f) + ' (' + count + ')'}
              sx={{
                fontWeight: 600,
                bgcolor: selected ? brandTokens.primary.main : 'transparent',
                color: selected ? brandTokens.primary.contrastText : 'text.primary',
                border: 1,
                borderColor: selected ? brandTokens.primary.main : 'divider',
                '&:hover': { bgcolor: selected ? brandTokens.primary.dark : alpha(brandTokens.primary.main, 0.06) },
              }}
            />
          );
        })}
      </Stack>

      {notice ? (
        <Alert severity="success" onClose={() => setNotice(null)} sx={{ mb: 2 }}>
          {notice}
        </Alert>
      ) : null}
      {q.error ? (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button onClick={handleRefresh}>{t('common.refresh', 'Refresh')}</Button>}>
          {q.error === 'load' ? t('admin.boosts.loadError', 'Could not load the boost queue.') : q.error}
        </Alert>
      ) : null}

      {isLoadingList ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      ) : visible.length === 0 && !q.error ? (
        <Card variant="outlined" sx={{ borderRadius: 2 }}>
          <CardContent>
            <Typography color="text.secondary">
              {filter === 'all'
                ? t('admin.boosts.empty', 'No boosts waiting on ops or live on Meta.')
                : t('admin.boosts.emptyFiltered', 'No boosts in this view.')}
            </Typography>
          </CardContent>
        </Card>
      ) : (
        <Stack spacing={2}>{visible.map(renderCard)}</Stack>
      )}

      <Dialog open={!!d} onClose={closeDialog} fullWidth maxWidth="sm" aria-labelledby="admin-boost-dialog-title">
        <DialogTitle id="admin-boost-dialog-title">{dialogTitle}</DialogTitle>
        <DialogContent>
          {d ? (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {(d.item.business?.name || '') + ' · ' + adminBoostPackageName(d.item.package_id, lang) + ' · ' + money(d.item.total_amount, d.item.currency)}
            </Typography>
          ) : null}
          {d?.action === 'approve' ? (
            <>
              <Alert severity="info" sx={{ mb: 2 }}>
                {t(
                  'admin.boosts.dialogs.approveBody',
                  'Approving creates the boost’s ad on Meta and starts it automatically once Meta review passes, spending up to the boost’s Meta budget.'
                )}
              </Alert>
              <TextField
                fullWidth
                multiline
                minRows={2}
                label={t('admin.boosts.dialogs.notesLabel', 'Ops notes (optional)')}
                value={text}
                onChange={(e) => setText(e.target.value)}
                inputProps={{ maxLength: APPROVE_NOTES_MAX }}
              />
            </>
          ) : null}
          {d?.action === 'reject' ? (
            <>
              <Typography sx={{ mb: 2 }}>
                {t('admin.boosts.dialogs.rejectBody', 'The business sees this reason and can fix the boost or ask for a refund.')}
              </Typography>
              <TextField
                fullWidth
                required
                multiline
                minRows={2}
                autoFocus
                label={t('admin.boosts.dialogs.reasonLabel', 'Reason')}
                value={text}
                onChange={(e) => setText(e.target.value)}
                inputProps={{ maxLength: REJECT_REASON_MAX }}
                error={text.length > 0 && !isValidRejectReason(text)}
                helperText={t('admin.boosts.dialogs.reasonHelp', 'At least 3 characters.')}
              />
            </>
          ) : null}
          {d?.action === 'activate' ? (
            <Alert severity="warning">
              {t(
                'admin.boosts.dialogs.activateBody',
                'This turns the Meta campaign on and starts real ad spend from the Rendasua ad account, up to the boost’s Meta budget.'
              )}
            </Alert>
          ) : null}
          {d?.action === 'pause' ? (
            <Alert severity="info">
              {t(
                'admin.boosts.dialogs.pauseBody',
                'This pauses the Meta campaign so the boost stops spending. You or the business can resume it while budget remains.'
              )}
            </Alert>
          ) : null}
          {d?.action === 'resume' ? (
            <Alert severity="info">
              {t(
                'admin.boosts.dialogs.resumeBody',
                'This resumes the Meta campaign so delivery continues until the remaining ad budget is spent.'
              )}
            </Alert>
          ) : null}
          {dialogError ? (
            <Alert severity="error" sx={{ mt: 2 }}>
              {dialogError}
            </Alert>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog} disabled={busy}>
            {t('common.cancel', 'Cancel')}
          </Button>
          {d ? (
            <Button
              variant="contained"
              color={d.action === 'reject' ? 'error' : d.action === 'activate' ? 'warning' : 'primary'}
              disabled={busy || (d.action === 'reject' && !isValidRejectReason(text))}
              onClick={() => void confirmDialog()}
            >
              {busy ? <CircularProgress size={18} color="inherit" /> : actionLabel(d.action)}
            </Button>
          ) : null}
        </DialogActions>
      </Dialog>
      {isSuperuser ? <BoostBusinessPickerDialog open={pickerOpen} onClose={() => setPickerOpen(false)} /> : null}
    </Box>
  );
};

export default AdminBoostsReviewPage;
