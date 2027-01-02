import {
  Alert,
  Box,
  Button,
  Container,
  Paper,
  TextField,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useApiClient } from '../../hooks/useApiClient';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import {
  merchantAgreementPreviewVars,
  renderMerchantAgreementHtml,
} from '../../utils/renderMerchantAgreementHtml';
import { resolveSignedPdfUrl } from '../../utils/signedContractPdf';
import { markVerificationStatusOutdated } from '../../utils/dashboardDataCache';
import type { MerchantContractStatus } from '../../hooks/useBusinessVerification';

const SCROLL_END_THRESHOLD_PX = 24;

function buildWebDeviceInfo() {
  return {
    platform: 'web',
    osName: navigator.platform || undefined,
    osVersion: undefined,
    modelName: navigator.userAgent || undefined,
    appVersion: undefined,
    brand: undefined,
  };
}

function navigateToSignedPdf(popup: Window | null, url: string) {
  if (popup) {
    popup.location.href = url;
    return;
  }
  window.location.assign(url);
}

export const BusinessMerchantAgreementPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const apiClient = useApiClient();
  const { profile } = useUserProfileContext();
  const [html, setHtml] = useState('');
  const [version, setVersion] = useState('');
  const [hasScrolledToEnd, setHasScrolledToEnd] = useState(false);
  const [legalName, setLegalName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pdfDeferred, setPdfDeferred] = useState(false);
  const [contract, setContract] = useState<MerchantContractStatus | null>(null);
  const [agreementComplete, setAgreementComplete] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [reviewingUpdate, setReviewingUpdate] = useState(false);
  const [statusLoading, setStatusLoading] = useState(true);
  const [openingSigned, setOpeningSigned] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const defaultName = profile
    ? `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim()
    : '';

  useEffect(() => {
    if (defaultName && !legalName) setLegalName(defaultName);
  }, [defaultName, legalName]);

  const checkScrollEnd = useCallback(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const rect = sentinel.getBoundingClientRect();
    // Unlock once the end of the agreement has entered (or nearly entered) the viewport.
    if (rect.top <= window.innerHeight - SCROLL_END_THRESHOLD_PX) {
      setHasScrolledToEnd(true);
    }
  }, []);

  useEffect(() => {
    setHasScrolledToEnd(false);
    const id = window.setTimeout(checkScrollEnd, 150);
    return () => window.clearTimeout(id);
  }, [html, checkScrollEnd, reviewingUpdate]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') {
      window.addEventListener('scroll', checkScrollEnd, { passive: true });
      window.addEventListener('resize', checkScrollEnd);
      return () => {
        window.removeEventListener('scroll', checkScrollEnd);
        window.removeEventListener('resize', checkScrollEnd);
      };
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setHasScrolledToEnd(true);
        }
      },
      { root: null, rootMargin: `0px 0px -${SCROLL_END_THRESHOLD_PX}px 0px`, threshold: 0 }
    );
    observer.observe(sentinel);
    window.addEventListener('scroll', checkScrollEnd, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', checkScrollEnd);
    };
  }, [html, checkScrollEnd, reviewingUpdate]);

  const loadStatus = useCallback(async () => {
    if (!apiClient) return;
    setStatusLoading(true);
    try {
      const res = await apiClient.get<{
        success: boolean;
        data: {
          contract?: MerchantContractStatus;
          cameroonAgreement?: { version: string; updateAvailable: boolean };
          steps?: { agreement?: { complete?: boolean } };
        };
      }>('/business-verification/status');
      if (res.data.success) {
        setContract(res.data.data.contract ?? null);
        setUpdateAvailable(
          res.data.data.cameroonAgreement?.updateAvailable === true
        );
        setAgreementComplete(
          res.data.data.contract?.complete === true ||
            res.data.data.steps?.agreement?.complete === true
        );
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load contract status');
    } finally {
      setStatusLoading(false);
    }
  }, [apiClient]);

  const loadAgreement = useCallback(async () => {
    if (!apiClient || !profile) return;
    try {
      const res = await apiClient.get<{
        success: boolean;
        data: { html: string; version: string; locale?: string };
      }>('/business-verification/merchant-agreement');
      if (res.data.success) {
        const { html: raw, version: v, locale } = res.data.data;
        setVersion(v);
        setHasScrolledToEnd(false);
        const vars = merchantAgreementPreviewVars(
          profile,
          v,
          locale ?? i18n.language ?? 'en'
        );
        setHtml(renderMerchantAgreementHtml(raw, vars));
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load agreement');
    }
  }, [apiClient, profile, i18n.language]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(
    () => () => {
      // The business may have signed (or refreshed a BoldSign status) here:
      // the dashboard must refetch the verification status and show the setup
      // card skeleton meanwhile, instead of the stale "Sign contract" step.
      markVerificationStatusOutdated();
    },
    []
  );

  useEffect(() => {
    if (!contract?.boldSignEnabled && !agreementComplete) {
      void loadAgreement();
    }
  }, [contract?.boldSignEnabled, agreementComplete, loadAgreement]);

  const openSignedContract = useCallback(async () => {
    if (!apiClient) return;
    setOpeningSigned(true);
    setError(null);
    const popup = window.open('about:blank', '_blank');
    try {
      const url = await resolveSignedPdfUrl(apiClient, contract);
      if (!url) {
        popup?.close();
        setError(
          t(
            'business.contract.signedPdfMissing',
            'Signed contract not found in your documents yet.'
          )
        );
        return;
      }
      navigateToSignedPdf(popup, url);
    } catch (e: any) {
      popup?.close();
      setError(
        e?.message ||
          t(
            'business.contract.openSignedFailed',
            'Could not open the signed contract.'
          )
      );
    } finally {
      setOpeningSigned(false);
    }
  }, [apiClient, contract, t]);

  const resendContract = async () => {
    if (!apiClient) return;
    setBusy(true);
    setError(null);
    try {
      await apiClient.post('/business-contracts/resend');
      await loadStatus();
    } catch (e: any) {
      setError(
        e?.response?.data?.message ||
          e?.message ||
          t('business.contract.resendFailed', 'Failed to resend contract')
      );
    } finally {
      setBusy(false);
    }
  };

  const refreshContract = async () => {
    if (!apiClient) return;
    setBusy(true);
    setError(null);
    try {
      await apiClient.post('/business-contracts/refresh');
      await loadStatus();
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Failed to refresh');
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!apiClient || !hasScrolledToEnd || !legalName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiClient.post<{
        success: boolean;
        data?: { pdfGenerated?: boolean; pdfUploadId?: string | null };
      }>('/business-verification/merchant-agreement/accept', {
        legalName: legalName.trim(),
        agreementVersion: version,
        deviceInfo: buildWebDeviceInfo(),
      });
      setPdfDeferred(res.data?.data?.pdfGenerated === false);
      if (reviewingUpdate) {
        setUpdateAvailable(false);
        setReviewingUpdate(false);
        setAgreementComplete(true);
        setContract((current) =>
          current
            ? {
                ...current,
                version,
                acceptedAt: new Date().toISOString(),
                contractId: null,
                canDownload: false,
              }
            : current
        );
      }
      setDone(true);
    } catch (e: any) {
      setError(
        e?.response?.data?.message ||
          e?.response?.data?.error ||
          e?.message ||
          'Failed to accept agreement'
      );
    } finally {
      setBusy(false);
    }
  };

  if (statusLoading) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <Typography>{t('common.loading', 'Loading...')}</Typography>
      </Container>
    );
  }

  if (
    !reviewingUpdate &&
    ((agreementComplete && !done) ||
      (contract?.boldSignEnabled && contract.complete))
  ) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        {updateAvailable && !contract?.boldSignEnabled ? (
          <Alert severity="info" sx={{ mb: 2 }}>
            <Typography variant="subtitle2" gutterBottom>
              {t(
                'business.contract.cmUpdateTitle',
                'Updated agreement for Cameroon'
              )}
            </Typography>
            <Typography variant="body2" sx={{ mb: 1.5 }}>
              {t(
                'business.contract.cmUpdateBody',
                'An updated partnership agreement is available for merchants in Cameroon. Reviewing it is optional, and your store stays active.'
              )}
            </Typography>
            <Button
              variant="contained"
              onClick={() => {
                setError(null);
                setHtml('');
                setVersion('');
                setHasScrolledToEnd(false);
                setReviewingUpdate(true);
                void loadAgreement();
                window.scrollTo({ top: 0 });
              }}
            >
              {t(
                'business.contract.cmUpdateAction',
                'Review updated agreement'
              )}
            </Button>
          </Alert>
        ) : null}
        <Alert severity="success" sx={{ mb: 2 }}>
          {t(
            'business.contract.signedBody',
            'Your partnership agreement is on file. Your store is active — return to the dashboard to keep selling. You can earn a Verified badge later.'
          )}
        </Alert>
        {error ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        ) : null}
        <Button
          variant="contained"
          onClick={() => navigate('/dashboard')}
        >
          {t('business.verification.backToDashboard', 'Back to dashboard')}
        </Button>
        <Button
          sx={{ ml: 1 }}
          variant="outlined"
          disabled={openingSigned}
          onClick={() => void openSignedContract()}
        >
          {t('business.contract.viewSigned', 'View signed contract')}
        </Button>
      </Container>
    );
  }

  if (contract?.boldSignEnabled) {
    const statusKey = contract.status ?? 'sent';
    const statusLabel = t(
      `business.contract.status.${statusKey}`,
      statusKey.replace('_', ' ')
    );

    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <Typography variant="h4" gutterBottom>
          {t('business.contract.pendingTitle', 'Sign your merchant agreement')}
        </Typography>
        <Alert severity="info" sx={{ mb: 2 }}>
          {t(
            'business.contract.pendingNotice',
            'We sent a secure signing link to your email via BoldSign. Open the email and sign electronically to continue.'
          )}
        </Alert>
        <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
          <Typography variant="body2" color="text.secondary">
            {t('business.contract.statusLabel', 'Status')}
          </Typography>
          <Typography variant="h6">{statusLabel}</Typography>
          {contract.version ? (
            <Typography variant="body2" sx={{ mt: 1 }}>
              {t('business.contract.version', 'Version')}: {contract.version}
            </Typography>
          ) : null}
        </Paper>
        {error ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        ) : null}
        <Button variant="contained" disabled={busy} onClick={() => void resendContract()}>
          {t('business.contract.resend', 'Resend signing email')}
        </Button>
        <Button
          sx={{ ml: 1 }}
          variant="outlined"
          disabled={busy}
          onClick={() => void refreshContract()}
        >
          {t('common.refresh', 'Refresh')}
        </Button>
        <Button sx={{ ml: 1 }} onClick={() => navigate('/dashboard')}>
          {t('business.verification.backToDashboard', 'Back to dashboard')}
        </Button>
      </Container>
    );
  }

  if (done) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <Alert severity="success" sx={{ mb: 2 }}>
          {t(
            'business.verification.agreementSuccess',
            'Agreement accepted. Your store is active — return to the dashboard to keep selling. You can earn a Verified badge later.'
          )}
        </Alert>
        {pdfDeferred ? (
          <Alert severity="info" sx={{ mb: 2 }}>
            {t(
              'business.verification.agreementPdfDeferred',
              'Your signature is saved. A signed PDF copy will appear in your documents once it is ready.'
            )}
          </Alert>
        ) : null}
        {error ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        ) : null}
        <Button variant="contained" onClick={() => navigate('/dashboard')}>
          {t('business.verification.backToDashboard', 'Back to dashboard')}
        </Button>
        <Button
          sx={{ ml: 1 }}
          variant="outlined"
          disabled={openingSigned || pdfDeferred}
          onClick={() => void openSignedContract()}
        >
          {t('business.contract.viewSigned', 'View signed contract')}
        </Button>
      </Container>
    );
  }

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Typography variant="h4" gutterBottom>
        {t('business.verification.agreementPageTitle', 'Merchant partnership agreement')}
      </Typography>
      {reviewingUpdate ? (
        <Button
          disabled={busy}
          sx={{ mb: 2 }}
          onClick={() => {
            setError(null);
            setReviewingUpdate(false);
          }}
        >
          {t('business.contract.cmUpdateBack', 'Back to signed agreement')}
        </Button>
      ) : null}
      <Paper variant="outlined" sx={{ p: 2, mb: 1 }}>
        <Box
          dangerouslySetInnerHTML={{ __html: html }}
          sx={{
            fontSize: '1rem',
            lineHeight: 1.55,
            color: 'text.primary',
            '& h1': { fontSize: '1.375rem', lineHeight: 1.3, mb: 1.25 },
            '& h2': { fontSize: '1.125rem', lineHeight: 1.35, mt: 2.5, mb: 1.25 },
            '& p, & li': { fontSize: '1rem', lineHeight: 1.55 },
            '& table': { fontSize: '0.9375rem' },
            '& .meta': { fontSize: '0.875rem', color: 'text.secondary' },
          }}
        />
        <Box
          ref={sentinelRef}
          aria-hidden
          sx={{ height: 1, width: '100%', mt: 1 }}
        />
      </Paper>
      {!hasScrolledToEnd ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t(
            'business.verification.scrollHint',
            'Please scroll to the end of the agreement before accepting.'
          )}
        </Typography>
      ) : (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t(
            'business.verification.acceptBySigning',
            'By tapping Accept and sign, you agree to the Merchant Partnership Agreement.'
          )}
        </Typography>
      )}
      <TextField
        fullWidth
        label={t('business.verification.legalName', 'Full legal name')}
        value={legalName}
        onChange={(e) => setLegalName(e.target.value)}
        margin="normal"
      />
      {error ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      ) : null}
      <Button
        variant="contained"
        disabled={busy || !hasScrolledToEnd || !legalName.trim() || !version}
        onClick={() => void submit()}
      >
        {t('business.verification.acceptAgreement', 'Accept agreement')}
      </Button>
    </Container>
  );
};

export default BusinessMerchantAgreementPage;
