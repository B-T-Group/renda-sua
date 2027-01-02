import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Snackbar } from 'react-native-paper';
import { UrlImportPasteStep } from '../../components/business/url-import/UrlImportPasteStep';
import { UrlImportReviewStep } from '../../components/business/url-import/UrlImportReviewStep';
import { UrlImportSelectStep } from '../../components/business/url-import/UrlImportSelectStep';
import {
  UrlImportStepHeader,
  type UrlImportStepIndex,
} from '../../components/business/url-import/UrlImportStepHeader';
import { useTheme } from '../../contexts/ThemeContext';
import { useLocationCommissionPricingMode } from '../../hooks/business/useLocationCommissionPricingMode';
import { useProfileMe } from '../../hooks/useProfileMe';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { businessApi } from '../../services/businessApi';
import {
  getUrlImportPreviewHeaders,
  urlImportApi,
} from '../../services/urlImportApi';
import type { BusinessLocation } from '../../types/business/locations';
import { urlImportLanguage } from '../../utils/urlImportEnrichment';
import type {
  UrlImportCreateStatusData,
  UrlImportSession,
} from '../../types/business/urlImport';
import {
  readLastUsedLocationId,
  writeLastUsedLocationId,
} from '../../utils/addItemLastLocationStorage';
import { pickDefaultLocationId } from '../../utils/addItemLocationDefault';
import {
  getDefaultSelectedCandidateIds,
  getUrlImportRetryAfterSeconds,
  localizeUrlImportError,
  normalizeUrlInput,
  toggleCandidateSelection,
  toggleSelectAllCandidates,
} from '../../utils/urlImport';

const POLL_INTERVAL_MS = 1500;
// Allow larger 40-product imports to finish scanning and creating drafts.
const MAX_POLL_ATTEMPTS = 120;

type Route = RouteProp<BusinessRootStackParamList, 'BusinessImportFromUrl'>;
type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

export default function BusinessImportFromUrlScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const route = useRoute<Route>();
  const navigation = useNavigation<Nav>();
  const { me } = useProfileMe();
  const businessId = me?.business?.id ?? '';
  const initialLocationId = route.params?.locationId;

  const [step, setStep] = useState<UrlImportStepIndex>(0);
  const [url, setUrl] = useState('');
  const [locations, setLocations] = useState<BusinessLocation[]>([]);
  const [locationsLoading, setLocationsLoading] = useState(true);
  const [selectedLocationId, setSelectedLocationId] = useState(
    initialLocationId ?? ''
  );

  // Step 1 scan state
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanStage, setScanStage] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);

  // Step 2 selection state
  const [session, setSession] = useState<UrlImportSession | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [authHeaders, setAuthHeaders] = useState<Record<string, string> | null>(
    null
  );
  const [startingCreate, setStartingCreate] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [enrichmentFallback, setEnrichmentFallback] = useState(false);
  const continueLockRef = useRef(false);

  // Step 3 create-status state
  const [createStatusData, setCreateStatusData] =
    useState<UrlImportCreateStatusData | null>(null);
  const [snackbar, setSnackbar] = useState<string | null>(null);

  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const activeRunRef = useRef(0);

  const clearPoll = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeRunRef.current += 1;
      clearPoll();
    };
  }, [clearPoll]);

  // Load locations once on mount
  useEffect(() => {
    let cancelled = false;
    setLocationsLoading(true);
    void Promise.all([
      businessApi.locations.list(),
      readLastUsedLocationId(businessId),
    ])
      .then(([res, lastUsed]) => {
        if (cancelled) return;
        const list = res.data?.business_locations ?? [];
        setLocations(list);
        const preferred = pickDefaultLocationId({
          locations: list,
          currentLocationId: initialLocationId ?? '',
          initialLocationId,
          lastUsedLocationId: lastUsed,
        });
        if (preferred) setSelectedLocationId(preferred);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLocationsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [businessId, initialLocationId]);

  // Load preview auth headers only when entering Step 2
  useEffect(() => {
    if (step < 1 || authHeaders) return;
    let cancelled = false;
    void getUrlImportPreviewHeaders()
      .then((headers) => {
        if (!cancelled) setAuthHeaders(headers);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [step, authHeaders]);

  const pricingMode = useLocationCommissionPricingMode(
    selectedLocationId,
    locations
  );

  const handleSelectLocation = useCallback(
    (id: string) => {
      setSelectedLocationId(id);
      if (businessId) {
        void writeLastUsedLocationId(businessId, id);
      }
    },
    [businessId]
  );

  const scanStageLabel = useMemo(() => {
    switch (scanStage) {
      case 'fetching':
        return t('business.urlImport.stages.fetching', 'Opening the web page…');
      case 'extracting':
        return t(
          'business.urlImport.stages.extracting',
          'Extracting product names, prices, and photos…'
        );
      case 'deduplicating':
        return t(
          'business.urlImport.stages.deduplicating',
          'Checking for duplicates in your catalog…'
        );
      default:
        return t(
          'business.urlImport.stages.default',
          'Looking for products on this page…'
        );
    }
  }, [scanStage, t]);

  const pollSession = useCallback(
    (sessionId: string, runId: number, attempt = 0) => {
      if (!mountedRef.current || activeRunRef.current !== runId) return;
      if (attempt >= MAX_POLL_ATTEMPTS) {
        setScanning(false);
        setScanError(localizeUrlImportError('FETCH_TIMEOUT', null, t));
        return;
      }

      pollTimerRef.current = setTimeout(() => {
        void urlImportApi
          .getSession(sessionId)
          .then((res) => {
            if (!mountedRef.current || activeRunRef.current !== runId) return;
            const s = res.data?.session;
            if (!s) {
              setScanning(false);
              setScanError(localizeUrlImportError('SESSION_NOT_FOUND', null, t));
              return;
            }
            setScanProgress(s.progress ?? 0);
            setScanStage(s.stage ?? '');

            if (s.status === 'ready') {
              setScanning(false);
              if (!s.candidates || s.candidates.length === 0) {
                setScanError(
                  localizeUrlImportError('NO_PRODUCTS_FOUND', null, t)
                );
                return;
              }
              setSession(s);
              setSelectedIds(getDefaultSelectedCandidateIds(s.candidates));
              setStep(1);
              return;
            }

            if (s.status === 'failed') {
              setScanning(false);
              setScanError(
                localizeUrlImportError(s.errorCode, s.errorMessage, t)
              );
              return;
            }

            pollSession(sessionId, runId, attempt + 1);
          })
          .catch((e: unknown) => {
            if (!mountedRef.current || activeRunRef.current !== runId) return;
            setScanning(false);
            const errObj = e as { code?: string; message?: string; retryAfterSeconds?: number };
            setScanError(
              localizeUrlImportError(errObj?.code, errObj?.message, t, getUrlImportRetryAfterSeconds(errObj))
            );
          });
      }, POLL_INTERVAL_MS);
    },
    [t]
  );

  const handleStartScan = useCallback(async () => {
    const normalized = normalizeUrlInput(url);
    if (!normalized) return;
    clearPoll();
    const runId = ++activeRunRef.current;
    setScanError(null);
    setScanning(true);
    setScanProgress(10);
    setScanStage('fetching');

    try {
      const res = await urlImportApi.startScan(normalized);
      if (!mountedRef.current || activeRunRef.current !== runId) return;
      const sessionId = res.data?.sessionId;
      if (!res.success || !sessionId) {
        setScanning(false);
        setScanError(localizeUrlImportError(null, res.error, t));
        return;
      }
      pollSession(sessionId, runId, 0);
    } catch (e: unknown) {
      if (!mountedRef.current || activeRunRef.current !== runId) return;
      setScanning(false);
      const errObj = e as { code?: string; message?: string; retryAfterSeconds?: number };
      setScanError(localizeUrlImportError(errObj?.code, errObj?.message, t, getUrlImportRetryAfterSeconds(errObj)));
    }
  }, [clearPoll, pollSession, t, url]);

  const handleCancelScan = useCallback(() => {
    activeRunRef.current += 1;
    clearPoll();
    setScanning(false);
  }, [clearPoll]);

  const pollCreateStatus = useCallback(
    (sessionId: string, runId: number, attempt = 0) => {
      if (!mountedRef.current || activeRunRef.current !== runId) return;
      if (attempt >= MAX_POLL_ATTEMPTS) {
        setSnackbar(localizeUrlImportError('CREATE_FAILED', null, t));
        return;
      }

      pollTimerRef.current = setTimeout(() => {
        void urlImportApi
          .getCreateStatus(sessionId)
          .then((res) => {
            if (!mountedRef.current || activeRunRef.current !== runId) return;
            const data = res.data;
            if (!data) return;
            setCreateStatusData(data);
            if (
              data.createStatus === 'completed' ||
              data.createStatus === 'partial' ||
              data.createStatus === 'failed'
            ) {
              return;
            }
            pollCreateStatus(sessionId, runId, attempt + 1);
          })
          .catch((e: unknown) => {
            if (!mountedRef.current || activeRunRef.current !== runId) return;
            const errObj = e as { code?: string; message?: string; retryAfterSeconds?: number };
            setSnackbar(
              localizeUrlImportError(errObj?.code, errObj?.message, t, getUrlImportRetryAfterSeconds(errObj))
            );
          });
      }, POLL_INTERVAL_MS);
    },
    [t]
  );

  const handleContinueToCreate = useCallback(async () => {
    if (!session || selectedIds.length === 0 || continueLockRef.current) return;
    continueLockRef.current = true;
    clearPoll();
    const runId = ++activeRunRef.current;
    setStartingCreate(true);
    setEnriching(true);
    setEnrichmentFallback(false);

    try {
      let fallback = false;
      try {
        const enriched = await urlImportApi.enrich(
          session,
          selectedIds,
          urlImportLanguage(i18n?.resolvedLanguage || i18n?.language)
        );
        if (!mountedRef.current || activeRunRef.current !== runId) return;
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
        if (mountedRef.current) setEnriching(false);
      }
      if (!mountedRef.current || activeRunRef.current !== runId) return;
      setEnrichmentFallback(fallback);

      const res = await urlImportApi.startCreate(session.sessionId, {
        candidateIds: selectedIds,
        businessLocationId: selectedLocationId || undefined,
      });
      if (!mountedRef.current || activeRunRef.current !== runId) return;
      if (!res.success) {
        throw new Error(res.error || 'Failed to start import');
      }
      setCreateStatusData({
        sessionId: session.sessionId,
        createStatus: 'creating',
        createProgress: 10,
        createTotalSelected: res.data?.totalSelected ?? selectedIds.length,
        createCompletedCount: 0,
        createResults: [],
        aiCleanupAvailable: false,
      });
      setStep(2);
      pollCreateStatus(session.sessionId, runId, 0);
    } catch (e: unknown) {
      const errObj = e as { code?: string; message?: string; retryAfterSeconds?: number };
      setSnackbar(localizeUrlImportError(errObj?.code, errObj?.message, t, getUrlImportRetryAfterSeconds(errObj)));
    } finally {
      continueLockRef.current = false;
      if (mountedRef.current) {
        setStartingCreate(false);
        setEnriching(false);
      }
    }
  }, [clearPoll, i18n, pollCreateStatus, selectedIds, selectedLocationId, session, t]);

  const handleResetToPaste = useCallback(() => {
    activeRunRef.current += 1;
    clearPoll();
    setStep(0);
    setSession(null);
    setSelectedIds([]);
    setCreateStatusData(null);
    setScanError(null);
    setScanning(false);
  }, [clearPoll]);

  return (
    <View style={[styles.container, { backgroundColor: colors.pageBackground }]}>
      <UrlImportStepHeader step={step} />

      {step === 0 ? (
        <UrlImportPasteStep
          url={url}
          onChangeUrl={setUrl}
          locations={locations}
          locationsLoading={locationsLoading}
          selectedLocationId={selectedLocationId}
          onSelectLocation={handleSelectLocation}
          scanning={scanning}
          scanProgress={scanProgress}
          scanStageLabel={scanStageLabel}
          errorMessage={scanError}
          onScan={() => void handleStartScan()}
          onCancelScan={handleCancelScan}
          onClearError={() => setScanError(null)}
          onSwitchToPhotos={() => {
            // Return to the photo screen the merchant came from, keeping its draft
            // and onboarding context instead of stacking a second photo screen.
            const state = navigation.getState();
            if (
              state.routes[state.index - 1]?.name === 'BusinessAddItemFromImage'
            ) {
              navigation.goBack();
              return;
            }
            navigation.replace(
              'BusinessAddItemFromImage',
              selectedLocationId ? { locationId: selectedLocationId } : undefined
            );
          }}
        />
      ) : null}

      {step === 1 && session ? (
        <UrlImportSelectStep
          session={session}
          selectedIds={selectedIds}
          pricingMode={pricingMode}
          authHeaders={authHeaders}
          submitting={startingCreate}
          enriching={enriching}
          onToggleCandidate={(id) =>
            setSelectedIds((prev) =>
              toggleCandidateSelection(session.candidates, prev, id)
            )
          }
          onToggleSelectAll={() =>
            setSelectedIds((prev) =>
              toggleSelectAllCandidates(session.candidates, prev)
            )
          }
          onChangeLink={handleResetToPaste}
          onContinue={() => void handleContinueToCreate()}
        />
      ) : null}

      {step === 2 && session ? (
        <UrlImportReviewStep
          sourceUrl={session.finalUrl || session.sourceUrl}
          businessCurrency={session.businessCurrency}
          candidates={session.candidates}
          selectedLocationId={selectedLocationId}
          locations={locations}
          createStatusData={createStatusData}
          enrichmentFallback={enrichmentFallback}
          authHeaders={authHeaders}
          onImportAnother={() => {
            setUrl('');
            handleResetToPaste();
          }}
          onViewItems={() =>
            navigation.navigate(
              'BusinessItemsList',
              selectedLocationId ? { locationId: selectedLocationId } : undefined
            )
          }
          onNotify={(msg) => setSnackbar(msg)}
        />
      ) : null}

      <Snackbar
        visible={!!snackbar}
        onDismiss={() => setSnackbar(null)}
        duration={4000}
      >
        {snackbar}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
