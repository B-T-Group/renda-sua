import { Refresh as RefreshIcon } from '@mui/icons-material';
import ImageNotSupportedOutlinedIcon from '@mui/icons-material/ImageNotSupportedOutlined';
import {
  Box,
  Button,
  Card,
  Chip,
  CardContent,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from 'notistack';
import { Link as RouterLink } from 'react-router-dom';
import { PlatformPermissions } from '../../constants/platformPermissions';
import { usePermission } from '../../hooks/usePermissions';
import {
  useItemAiReviews,
  effectiveItemAiReviewStatus,
  isItemAiReviewOverridden,
  itemAiReviewImageUrl,
  type AdminItemAiReviewDetail,
  type AdminItemAiReviewImage,
  type AdminItemAiReviewRow,
  type ItemAiReviewAuditStatus,
} from '../../hooks/useItemAiReviews';
import type { RejectionCategory } from '../../types/itemRejectionRecovery';
import { recoveryErrorI18n } from '../../utils/itemRejectionRecovery';
import { RejectionCategorySelect } from '../admin/RejectionCategorySelect';
import ItemModerationStatusChip from '../business/ItemModerationStatusChip';

function apiErrorMessage(error: unknown, fallback: string): string {
  const err = error as {
    response?: { data?: { message?: string | string[] } };
    message?: string;
  };
  const m = err?.response?.data?.message;
  if (typeof m === 'string') return m;
  if (Array.isArray(m) && m.length) return String(m[0]);
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

const ItemThumb: React.FC<{
  images?: AdminItemAiReviewImage[];
  alt: string;
  size?: number;
}> = ({ images, alt, size = 56 }) => {
  const url = itemAiReviewImageUrl(images?.[0]);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => setFailed(false), [url]);
  const sx = {
    width: size,
    height: size,
    borderRadius: 1.5,
    flexShrink: 0,
    bgcolor: 'action.hover',
    border: '1px solid',
    borderColor: 'divider',
  } as const;
  if (url && !failed) {
    return (
      <Box
        component="img"
        src={url}
        alt={alt}
        loading="lazy"
        onError={() => setFailed(true)}
        sx={{ ...sx, objectFit: 'cover' }}
      />
    );
  }
  return (
    <Box
      role="img"
      aria-label={alt}
      sx={{ ...sx, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <ImageNotSupportedOutlinedIcon color="disabled" fontSize="small" />
    </Box>
  );
};

const DECISION_COLORS: Record<string, 'success' | 'error' | 'warning' | 'default'> = {
  approved: 'success',
  rejected: 'error',
  proposal: 'warning',
};

function useDecisionLabels() {
  const { t } = useTranslation();
  const decisionLabel = (value: string): string => {
    switch (value) {
      case 'approved':
        return t('admin.itemAiReviews.statusApproved', 'Approved');
      case 'rejected':
        return t('admin.itemAiReviews.statusRejected', 'Rejected');
      case 'proposal':
        return t('admin.itemAiReviews.statusProposal', 'Proposal');
      case 'failed':
        return t('admin.itemAiReviews.statusFailed', 'Failed');
      case 'requeued':
        return t('admin.itemAiReviews.statusRequeued', 'Requeued');
      default:
        return value;
    }
  };
  const overrideLabel = (action: string | null): string => {
    switch (action) {
      case 'force_approve':
        return t('admin.itemAiReviews.overriddenApproved', 'Admin approved');
      case 'force_reject':
        return t('admin.itemAiReviews.overriddenRejected', 'Admin rejected');
      case 'force_requeue':
        return t('admin.itemAiReviews.overriddenRequeued', 'Admin requeued');
      default:
        return t('admin.itemAiReviews.overridden', 'Admin override');
    }
  };
  return { decisionLabel, overrideLabel };
}

const DecisionChips: React.FC<{
  review: Pick<AdminItemAiReviewRow, 'status' | 'admin_override_action'>;
}> = ({ review }) => {
  const { decisionLabel, overrideLabel } = useDecisionLabels();
  const effective = effectiveItemAiReviewStatus(review);
  return (
    <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
      <Chip
        size="small"
        color={DECISION_COLORS[effective] ?? 'default'}
        variant="outlined"
        label={decisionLabel(effective)}
      />
      {isItemAiReviewOverridden(review) ? (
        <Chip
          size="small"
          variant="outlined"
          label={overrideLabel(review.admin_override_action)}
        />
      ) : null}
    </Stack>
  );
};

const AdminItemAiReviewsPage: React.FC = () => {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const isAdmin = usePermission(PlatformPermissions.MODERATE_ITEMS);
  const {
    reviews,
    pagination,
    loading,
    error,
    fetchReviews,
    fetchReviewDetail,
    submitFeedback,
    overrideReview,
  } = useItemAiReviews();

  const [status, setStatus] = useState<ItemAiReviewAuditStatus>('all');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AdminItemAiReviewDetail | null>(null);
  const [notes, setNotes] = useState('');
  const [rejectCategory, setRejectCategory] = useState<RejectionCategory | ''>('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(() => {
    void fetchReviews(status, page, 20);
  }, [fetchReviews, status, page]);

  useEffect(() => {
    if (isAdmin) reload();
  }, [isAdmin, reload]);

  const openDetail = async (id: string) => {
    try {
      const row = await fetchReviewDetail(id);
      if (!row) {
        enqueueSnackbar(
          t('admin.itemAiReviews.loadError', 'Could not load AI reviews'),
          { variant: 'error' }
        );
        return;
      }
      setDetail(row);
      setNotes(row.admin_feedback_notes ?? '');
      setRejectCategory('');
    } catch (e: unknown) {
      enqueueSnackbar(
        apiErrorMessage(
          e,
          t('admin.itemAiReviews.loadError', 'Could not load AI reviews')
        ),
        { variant: 'error' }
      );
    }
  };

  const onFeedback = async (feedback: 'agree' | 'disagree') => {
    if (!detail) return;
    setBusy(true);
    try {
      const ok = await submitFeedback(
        detail.id,
        feedback,
        notes.trim() || undefined
      );
      if (!ok) {
        throw new Error(t('admin.itemAiReviews.actionFailed', 'Action failed'));
      }
      enqueueSnackbar(
        t('admin.itemAiReviews.feedbackSaved', 'Feedback saved'),
        { variant: 'success' }
      );
      setDetail(null);
      reload();
    } catch (e: unknown) {
      enqueueSnackbar(
        apiErrorMessage(
          e,
          t('admin.itemAiReviews.actionFailed', 'Action failed')
        ),
        { variant: 'error' }
      );
    } finally {
      setBusy(false);
    }
  };

  const onOverride = async (
    action: 'force_approve' | 'force_reject' | 'force_requeue'
  ) => {
    if (!detail) return;
    if (action === 'force_reject' && !rejectCategory) {
      enqueueSnackbar(
        t('admin.itemModeration.categoryRequired', 'Choose a rejection category.'),
        { variant: 'error' }
      );
      return;
    }
    setBusy(true);
    try {
      const result = await overrideReview(
        detail.id,
        action,
        notes.trim() || undefined,
        action === 'force_reject' ? rejectCategory || undefined : undefined
      );
      if (!result.success) {
        const copy = recoveryErrorI18n(result.code);
        throw new Error(t(copy.key, copy.defaultValue));
      }
      enqueueSnackbar(
        t('admin.itemAiReviews.overrideSaved', 'Override applied'),
        { variant: 'success' }
      );
      setDetail(null);
      reload();
    } catch (e: unknown) {
      enqueueSnackbar(
        apiErrorMessage(
          e,
          t('admin.itemAiReviews.actionFailed', 'Action failed')
        ),
        { variant: 'error' }
      );
    } finally {
      setBusy(false);
    }
  };

  if (!isAdmin) {
    return (
      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Typography color="error" variant="h6">
          {t('admin.itemAiReviews.accessDenied', 'Access denied')}
        </Typography>
      </Container>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 2,
          alignItems: 'center',
          mb: 2,
        }}
      >
        <Typography variant="h5" sx={{ flex: 1, minWidth: 200 }}>
          {t('admin.itemAiReviews.pageTitle', 'Sale item AI review decisions')}
        </Typography>
        <Button
          component={RouterLink}
          to="/admin/items/moderation"
          variant="text"
        >
          {t('admin.itemAiReviews.backToModeration', 'Item moderation')}
        </Button>
        <FormControl size="small" sx={{ minWidth: 180 }}>
          <InputLabel>
            {t('admin.itemAiReviews.statusFilter', 'Status')}
          </InputLabel>
          <Select
            label={t('admin.itemAiReviews.statusFilter', 'Status')}
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value as ItemAiReviewAuditStatus);
            }}
          >
            <MenuItem value="all">
              {t('admin.itemAiReviews.filterAll', 'All')}
            </MenuItem>
            <MenuItem value="approved">
              {t('admin.itemAiReviews.filterApproved', 'Approved')}
            </MenuItem>
            <MenuItem value="rejected">
              {t('admin.itemAiReviews.filterRejected', 'Rejected')}
            </MenuItem>
            <MenuItem value="proposal">
              {t('admin.itemAiReviews.filterProposal', 'Proposals')}
            </MenuItem>
            <MenuItem value="failed">
              {t('admin.itemAiReviews.filterFailed', 'Failed')}
            </MenuItem>
          </Select>
        </FormControl>
        <Button
          startIcon={<RefreshIcon />}
          variant="outlined"
          onClick={() => reload()}
          disabled={loading}
        >
          {t('admin.itemAiReviews.refresh', 'Refresh')}
        </Button>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t(
          'admin.itemAiReviews.pageSubtitle',
          'Audit AI auto-review decisions for sale items and apply overrides.'
        )}
      </Typography>

      <Card>
        <CardContent>
          {loading && (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
              <CircularProgress />
            </Box>
          )}
          {error && (
            <Typography color="error" sx={{ py: 2 }}>
              {t('admin.itemAiReviews.loadError', 'Could not load AI reviews')}:{' '}
              {error}
            </Typography>
          )}
          {!loading && !error && reviews.length === 0 && (
            <Typography color="text.secondary" sx={{ py: 2 }}>
              {t('admin.itemAiReviews.empty', 'No AI reviews yet.')}
            </Typography>
          )}
          {!loading && reviews.length > 0 && (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>
                    {t('admin.itemAiReviews.itemName', 'Sale item')}
                  </TableCell>
                  <TableCell>
                    {t('admin.itemAiReviews.business', 'Business')}
                  </TableCell>
                  <TableCell>
                    {t('admin.itemAiReviews.decision', 'AI decision')}
                  </TableCell>
                  <TableCell>
                    {t('admin.itemAiReviews.itemStatus', 'Item status')}
                  </TableCell>
                  <TableCell align="right">
                    {t('common.actions', { defaultValue: 'Actions' })}
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {reviews.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <ItemThumb
                          images={row.item?.item_images}
                          alt={row.item?.name ?? row.item_id}
                        />
                        <Box>
                          <Typography variant="body2">
                            {row.item?.name ?? row.item_id}
                          </Typography>
                          {isItemAiReviewOverridden(row) ? (
                            <Typography variant="caption" color="text.secondary">
                              {t('admin.itemAiReviews.aiDecision', 'AI decision')}
                              {': '}
                              {row.status}
                            </Typography>
                          ) : null}
                        </Box>
                      </Stack>
                    </TableCell>
                    <TableCell>{row.item?.business?.name ?? '—'}</TableCell>
                    <TableCell>
                      <DecisionChips review={row} />
                    </TableCell>
                    <TableCell>
                      <ItemModerationStatusChip
                        status={row.item?.moderation_status}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        onClick={() => void openDetail(row.id)}
                      >
                        {t('admin.itemAiReviews.view', 'View')}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {pagination && pagination.totalPages > 1 && (
            <Box sx={{ display: 'flex', gap: 2, mt: 2, alignItems: 'center' }}>
              <Button
                size="small"
                disabled={!pagination.hasPrev || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t('common.previous', { defaultValue: 'Previous' })}
              </Button>
              <Typography variant="body2">
                {pagination.page} / {pagination.totalPages}
              </Typography>
              <Button
                size="small"
                disabled={!pagination.hasNext || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('common.next', { defaultValue: 'Next' })}
              </Button>
            </Box>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={!!detail}
        onClose={() => !busy && setDetail(null)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          {t('admin.itemAiReviews.detailTitle', 'AI review detail')}
        </DialogTitle>
        <DialogContent>
          {detail ? (
            <Stack spacing={1.5} sx={{ pt: 1 }}>
              <Stack direction="row" spacing={1.5} alignItems="flex-start">
                {detail.item?.item_images && detail.item.item_images.length > 0 ? (
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ overflowX: 'auto', maxWidth: '100%', pb: 0.5 }}
                  >
                    {detail.item.item_images.map((img, idx) => (
                      <ItemThumb
                        key={img.id ?? idx}
                        images={[img]}
                        alt={detail.item?.name ?? detail.item_id}
                        size={idx === 0 ? 112 : 88}
                      />
                    ))}
                  </Stack>
                ) : (
                  <ItemThumb
                    images={[]}
                    alt={detail.item?.name ?? detail.item_id}
                    size={112}
                  />
                )}
              </Stack>
              <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                {detail.item?.name ?? detail.item_id}
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap' }}>
                <Typography variant="body2">
                  <strong>
                    {t('admin.itemAiReviews.decision', 'AI decision')}:
                  </strong>{' '}
                  {detail.status}
                </Typography>
                {isItemAiReviewOverridden(detail) ? (
                  <DecisionChips review={detail} />
                ) : null}
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {detail.decision_reason || '—'}
              </Typography>
              {detail.proposed_title ? (
                <Typography variant="body2">
                  <strong>
                    {t('admin.itemAiReviews.proposedTitle', 'Proposed title')}:
                  </strong>{' '}
                  {detail.proposed_title}
                </Typography>
              ) : null}
              {detail.proposed_description ? (
                <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                  <strong>
                    {t(
                      'admin.itemAiReviews.proposedDescription',
                      'Proposed description'
                    )}
                    :
                  </strong>{' '}
                  {detail.proposed_description}
                </Typography>
              ) : null}
              <RejectionCategorySelect
                value={rejectCategory}
                onChange={setRejectCategory}
                disabled={busy}
                required={false}
                label={t(
                  'admin.itemAiReviews.rejectionCategory',
                  'Category for force reject'
                )}
              />
              <TextField
                fullWidth
                multiline
                minRows={2}
                label={t('admin.itemAiReviews.notes', 'Notes')}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={busy}
              />
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
          <Button onClick={() => setDetail(null)} disabled={busy}>
            {t('common.close', 'Close')}
          </Button>
          <Button
            variant="outlined"
            disabled={busy}
            onClick={() => void onFeedback('agree')}
          >
            {t('admin.itemAiReviews.agree', 'Agree')}
          </Button>
          <Button
            variant="outlined"
            disabled={busy}
            onClick={() => void onFeedback('disagree')}
          >
            {t('admin.itemAiReviews.disagree', 'Disagree')}
          </Button>
          <Button
            variant="contained"
            color="success"
            disabled={busy}
            onClick={() => void onOverride('force_approve')}
          >
            {t('admin.itemAiReviews.forceApprove', 'Force approve')}
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={busy || !rejectCategory}
            onClick={() => void onOverride('force_reject')}
          >
            {t('admin.itemAiReviews.forceReject', 'Force reject')}
          </Button>
          <Button
            variant="outlined"
            disabled={busy}
            onClick={() => void onOverride('force_requeue')}
          >
            {t('admin.itemAiReviews.forceRequeue', 'Requeue AI')}
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default AdminItemAiReviewsPage;
