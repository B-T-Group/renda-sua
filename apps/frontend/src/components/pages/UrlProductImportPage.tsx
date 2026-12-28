import { ArrowBack as BackIcon } from '@mui/icons-material';
import { Button, Container, Typography } from '@mui/material';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useBusinessCatalogScope } from '../../hooks/useBusinessCatalogScope';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useApiClient } from '../../hooks/useApiClient';
import { useBusinessLocations } from '../../hooks/useBusinessLocations';
import { useSellerCommissionRate } from '../../hooks/useSellerCommissionRate';
import {
  enrichUrlImport,
  getUrlImportCreateStatus,
  getUrlImportSession,
  startUrlImportCreate,
  startUrlImportScan,
} from '../../services/urlImportApi';
import { readLastUsedLocationId } from '../../utils/addItemLastLocationStorage';
import { pickDefaultLocationId } from '../../utils/addItemLocationDefault';
import {
  buildCreateOverrides,
  buildInitialSelection,
  extractUrlImportErrorCode,
  extractUrlImportRetryAfterSeconds,
  isCandidateSelectable,
  normalizeAndValidateImportUrl,
  type UrlImportCreateStatusData,
  type UrlImportErrorCode,
  type UrlImportSession,
} from '../../utils/urlImport';
import { urlImportLanguage } from '../../utils/urlImportEnrichment';
import AddItemMethodChooser from '../business/url-import/AddItemMethodChooser';
import UrlImportCreateReviewStep from '../business/url-import/UrlImportCreateReviewStep';
import UrlImportPasteStep from '../business/url-import/UrlImportPasteStep';
import UrlImportSelectStep from '../business/url-import/UrlImportSelectStep';
import SEOHead from '../seo/SEOHead';

const SCAN_POLL_MS = 1200;
const CREATE_POLL_MS = 1000;

type FlowStep = 'paste' | 'select' | 'create';

const UrlProductImportPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialLocationId = searchParams.get('location') || undefined;

  const { profile } = useUserProfileContext();
  const { effectiveBusinessId } = useBusinessCatalogScope();
  const businessId = effectiveBusinessId || profile?.business?.id;

  const apiClient = useApiClient();
  const commissionPercent = useSellerCommissionRate();
  const { locations, loading: locationsLoading } =
    useBusinessLocations(businessId);

  const [step, setStep] = useState<FlowStep>('paste');
  const [locationId, setLocationId] = useState(initialLocationId ?? '');
  const [urlInput, setUrlInput] = useState('');

  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanStage, setScanStage] = useState('scanning');
  const [errorCode, setErrorCode] = useState<UrlImportErrorCode | null>(null);
  const [errorFallback, setErrorFallback] = useState<string | null>(null);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState<number | null>(null);

  const [session, setSession] = useState<UrlImportSession | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [priceOverrides, setPriceOverrides] = useState<Record<string, string>>(
    {}
  );

  const [startingCreate, setStartingCreate] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [enrichmentFallback, setEnrichmentFallback] = useState(false);
  const continueLockRef = useRef(false);
  const [createStatus, setCreateStatus] =
    useState<UrlImportCreateStatusData | null>(null);

  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountedRef = useRef(false);

  const clearPollTimer = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      clearPollTimer();
    };
  }, [clearPollTimer]);

  useEffect(() => {
    if (!locations?.length) return;
    const lastUsed = readLastUsedLocationId(businessId);
    setLocationId((prev) =>
      pickDefaultLocationId({
        locations,
        currentLocationId: prev,
        initialLocationId,
        lastUsedLocationId: lastUsed,
      })
    );
  }, [businessId, initialLocationId, locations]);

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === locationId),
    [locationId, locations]
  );

  const itemsPath = locationId
    ? `/business/items?location=${encodeURIComponent(locationId)}`
    : '/business/items';

  const pollScanSession = useCallback(
    async (sessionId: string) => {
      try {
        const nextSession = await getUrlImportSession(
          apiClient,
          sessionId,
          businessId
        );
        if (unmountedRef.current) return;

        setScanProgress(nextSession.progress ?? 0);
        setScanStage(nextSession.stage || 'scanning');

        if (nextSession.status === 'ready') {
          setScanning(false);
          setSession(nextSession);
          setSelectedIds(buildInitialSelection(nextSession.candidates));
          setPriceOverrides({});
          setStep('select');
          return;
        }

        if (nextSession.status === 'failed') {
          setScanning(false);
          setErrorCode(nextSession.errorCode ?? 'FETCH_FAILED');
          setRetryAfterSeconds(null);
          setErrorFallback(nextSession.errorMessage ?? null);
          return;
        }

        pollTimerRef.current = setTimeout(() => {
          void pollScanSession(sessionId);
        }, SCAN_POLL_MS);
      } catch (err) {
        if (unmountedRef.current) return;
        setScanning(false);
        setErrorCode(extractUrlImportErrorCode(err) ?? 'FETCH_FAILED');
        setRetryAfterSeconds(extractUrlImportRetryAfterSeconds(err) ?? null);
        setErrorFallback(err instanceof Error ? err.message : null);
      }
    },
    [apiClient, businessId]
  );

  const handleScan = useCallback(async () => {
    clearPollTimer();
    setErrorCode(null);
    setRetryAfterSeconds(null);
    setErrorFallback(null);

    const validated = normalizeAndValidateImportUrl(urlInput);
    if (!validated.ok) {
      setErrorCode(validated.errorCode);
      setRetryAfterSeconds(null);
      return;
    }

    setScanning(true);
    setScanProgress(10);
    setScanStage('fetching');

    try {
      const started = await startUrlImportScan(
        apiClient,
        validated.url,
        businessId
      );
      if (unmountedRef.current) return;
      await pollScanSession(started.sessionId);
    } catch (err) {
      if (unmountedRef.current) return;
      setScanning(false);
      setErrorCode(extractUrlImportErrorCode(err) ?? 'FETCH_FAILED');
      setRetryAfterSeconds(extractUrlImportRetryAfterSeconds(err) ?? null);
      setErrorFallback(err instanceof Error ? err.message : null);
    }
  }, [apiClient, businessId, clearPollTimer, pollScanSession, urlInput]);

  const handleCancelScan = useCallback(() => {
    clearPollTimer();
    setScanning(false);
  }, [clearPollTimer]);

  const handleToggleCandidate = useCallback((candidateId: string) => {
    setSelectedIds((prev) =>
      prev.includes(candidateId)
        ? prev.filter((id) => id !== candidateId)
        : [...prev, candidateId]
    );
  }, []);

  const handleToggleSelectAll = useCallback(
    (selectAll: boolean) => {
      if (!session) return;
      setSelectedIds(
        selectAll
          ? session.candidates
              .filter(isCandidateSelectable)
              .map((c) => c.candidateId)
          : []
      );
    },
    [session]
  );

  const handlePriceOverrideChange = useCallback(
    (candidateId: string, raw: string) => {
      setPriceOverrides((prev) => ({ ...prev, [candidateId]: raw }));
    },
    []
  );

  const pollCreateStatus = useCallback(
    async (sessionId: string) => {
      try {
        const statusData = await getUrlImportCreateStatus(
          apiClient,
          sessionId,
          businessId
        );
        if (unmountedRef.current) return;
        setCreateStatus(statusData);

        if (
          statusData.createStatus === 'idle' ||
          statusData.createStatus === 'creating'
        ) {
          pollTimerRef.current = setTimeout(() => {
            void pollCreateStatus(sessionId);
          }, CREATE_POLL_MS);
        }
      } catch {
        if (unmountedRef.current) return;
        setCreateStatus((prev) => ({
          sessionId,
          createStatus: 'failed',
          createProgress: prev?.createProgress ?? 0,
          createTotalSelected: prev?.createTotalSelected ?? selectedIds.length,
          createCompletedCount: prev?.createCompletedCount ?? 0,
          createResults: prev?.createResults ?? [],
          aiCleanupAvailable: false,
        }));
      }
    },
    [apiClient, businessId, selectedIds.length]
  );

  const handleContinueCreate = useCallback(async () => {
    if (!session || selectedIds.length === 0 || continueLockRef.current) return;
    continueLockRef.current = true;
    clearPollTimer();
    setStartingCreate(true);
    setEnriching(true);
    setEnrichmentFallback(false);

    try {
      let fallback = false;
      try {
        const enriched = await enrichUrlImport(
          apiClient,
          session,
          selectedIds,
          urlImportLanguage(i18n?.resolvedLanguage || i18n?.language),
          businessId
        );
        if (unmountedRef.current) return;
        setSession(enriched);
        fallback = enriched.candidates.some(
          (c) =>
            selectedIds.includes(c.candidateId) &&
            c.enrichment?.status !== 'enriched'
        );
      } catch {
        // Autofill is optional: continue with the scraped product data.
        fallback = true;
      } finally {
        if (!unmountedRef.current) setEnriching(false);
      }
      if (unmountedRef.current) return;
      setEnrichmentFallback(fallback);

      const overrides = buildCreateOverrides(
        selectedIds,
        session.candidates,
        priceOverrides
      );
      await startUrlImportCreate(
        apiClient,
        session.sessionId,
        {
          candidateIds: selectedIds,
          businessLocationId: locationId || undefined,
          overrides,
        },
        businessId
      );
      if (unmountedRef.current) return;

      setCreateStatus({
        sessionId: session.sessionId,
        createStatus: 'creating',
        createProgress: 0,
        createTotalSelected: selectedIds.length,
        createCompletedCount: 0,
        createResults: [],
        aiCleanupAvailable: false,
      });
      setStep('create');
      void pollCreateStatus(session.sessionId);
    } catch (err) {
      if (unmountedRef.current) return;
      setErrorCode(extractUrlImportErrorCode(err) ?? 'CREATE_FAILED');
      setRetryAfterSeconds(extractUrlImportRetryAfterSeconds(err) ?? null);
      setErrorFallback(err instanceof Error ? err.message : null);
      setStep('paste');
    } finally {
      continueLockRef.current = false;
      if (!unmountedRef.current) {
        setStartingCreate(false);
        setEnriching(false);
      }
    }
  }, [
    apiClient,
    businessId,
    i18n,
    clearPollTimer,
    locationId,
    pollCreateStatus,
    priceOverrides,
    selectedIds,
    session,
  ]);

  const handleImportAnother = useCallback(() => {
    clearPollTimer();
    setSession(null);
    setSelectedIds([]);
    setPriceOverrides({});
    setCreateStatus(null);
    setUrlInput('');
    setErrorCode(null);
    setRetryAfterSeconds(null);
    setErrorFallback(null);
    setStep('paste');
  }, [clearPollTimer]);

  const selectedCandidates = useMemo(() => {
    if (!session) return [];
    const set = new Set(selectedIds);
    return session.candidates.filter((c) => set.has(c.candidateId));
  }, [selectedIds, session]);

  if (!profile?.business) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <>
      <SEOHead
        title={t('business.urlImport.seoTitle', 'Import products from URL')}
        description={t(
          'business.urlImport.seoDescription',
          'Paste a product or store page link to import items into your Rendasua catalog.'
        )}
        keywords={t('seo.business-items.keywords')}
      />
      <Container
        maxWidth="md"
        sx={{
          py: { xs: 2, sm: 4 },
          px: { xs: 2, sm: 3 },
        }}
      >
        {step === 'paste' && (
          <>
            <Button
              startIcon={<BackIcon />}
              onClick={() => navigate(itemsPath)}
              sx={{ mb: 1.5, px: 1 }}
            >
              {t('business.onboarding.firstSale.backToItems', 'Back to items')}
            </Button>

            <Typography
              variant="h4"
              component="h1"
              sx={{ fontWeight: 700, mb: 0.5, fontSize: { xs: '1.5rem', sm: '2rem' } }}
            >
              {t('business.urlImport.chooser.pageTitle', 'Add an item')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
              {t(
                'business.urlImport.chooser.pageSubtitle',
                'Choose how you want to add your products.'
              )}
            </Typography>

            <AddItemMethodChooser active="url" locationId={locationId || undefined} />

            <UrlImportPasteStep
              locations={locations}
              locationsLoading={locationsLoading}
              locationId={locationId}
              onLocationChange={setLocationId}
              urlInput={urlInput}
              onUrlChange={(val) => {
                setUrlInput(val);
                if (errorCode) {
                  setErrorCode(null);
                  setRetryAfterSeconds(null);
                  setErrorFallback(null);
                }
              }}
              onScan={() => void handleScan()}
              scanning={scanning}
              scanProgress={scanProgress}
              scanStage={scanStage}
              onCancelScan={handleCancelScan}
              errorCode={errorCode}
              errorFallbackMessage={errorFallback}
              retryAfterSeconds={retryAfterSeconds}
            />
          </>
        )}

        {step === 'select' && session && (
          <UrlImportSelectStep
            session={session}
            locationName={
              selectedLocation
                ? [selectedLocation.name, selectedLocation.address?.city]
                    .filter(Boolean)
                    .join(' · ')
                : undefined
            }
            pricingMode={selectedLocation?.commission_pricing_mode ?? null}
            commissionPercent={commissionPercent}
            businessId={businessId}
            selectedIds={selectedIds}
            priceOverrides={priceOverrides}
            onToggleCandidate={handleToggleCandidate}
            onToggleSelectAll={handleToggleSelectAll}
            onPriceOverrideChange={handlePriceOverrideChange}
            onBackToLink={() => setStep('paste')}
            onCancel={() => navigate(itemsPath)}
            onContinue={() => void handleContinueCreate()}
            submitting={startingCreate}
            enriching={enriching}
          />
        )}

        {step === 'create' && session && (
          <UrlImportCreateReviewStep
            session={session}
            selectedCandidates={selectedCandidates}
            priceOverrides={priceOverrides}
            createStatus={createStatus}
            locations={locations}
            initialLocationId={locationId}
            businessId={businessId}
            enrichmentFallback={enrichmentFallback}
            onImportAnother={handleImportAnother}
            onViewMyItems={() => navigate(itemsPath)}
          />
        )}
      </Container>
    </>
  );
};

export default UrlProductImportPage;
