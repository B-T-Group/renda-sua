import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as WebBrowser from 'expo-web-browser';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Button,
  Chip,
  Dialog,
  Portal,
  Snackbar,
  Text,
  TextInput,
} from 'react-native-paper';
import { fetchUploadViewUrl } from '../../services/uploadsApi';
import { exportMobileDocument } from '../../services/documentExport';
import { api } from '../../services/apiClient';
import { UserDocumentPreviewModal } from '../../components/documents/UserDocumentPreviewModal';
import {
  DocumentLibraryRow,
  DocumentSheetAction,
  documentIcon,
} from '../../components/documents/DocumentLibraryRow';
import { BottomSheet } from '../../components/common/BottomSheet';
import { EmptyState } from '../../components/common/EmptyState';
import { SearchInput } from '../../components/common/SearchInput';
import { SectionCard } from '../../components/common/SectionCard';
import { useTheme } from '../../contexts/ThemeContext';
import {
  useBackendDocuments,
  type BackendDocumentType,
  type BackendUserDocument,
} from '../../hooks/useBackendDocuments';
import { useBusinessVerificationStatus } from '../../hooks/useBusinessVerificationStatus';
import { useAgentContractStatus } from '../../hooks/useAgentContractStatus';
import { useProfileMe } from '../../hooks/useProfileMe';
import { pickCameraPhoto, pickDocumentFile } from '../../utils/documentPickers';
import {
  DOCUMENT_SEARCH_THRESHOLD,
  IDENTITY_DOCUMENT_TYPES,
  KNOWN_DOCUMENT_TYPES,
  buildDocumentLibrary,
  businessAgreement,
  businessNeedsIdentity,
  canDeleteDocument,
  canEditDocumentNote,
  canReplaceDocument,
  documentCategory,
  documentOrderReference,
  documentStatus,
  documentTypeName,
  formatDocumentDate,
  isGeneratedDocument,
  isIdentityDocument,
  matchesDocumentSearch,
  rejectionReason,
  sharesStoredFile,
  uploadableDocumentTypes,
  type DocumentCategory,
  type DocumentPersona,
} from '../../utils/documentLibrary';

type SheetState =
  | { kind: 'types'; identityOnly?: boolean; replacing?: boolean }
  | { kind: 'source'; type: BackendDocumentType; replacing?: boolean }
  | { kind: 'actions'; doc: BackendUserDocument };

type DocumentNavigationRoutes = {
  AgentAgreement: undefined;
  BusinessMerchantAgreement: undefined;
  BusinessSetupStepSuccess: { step: 'identity'; variant: 'continue' };
  BusinessMainTabs: { screen: 'BusinessDashboard' };
};

interface PreviewState {
  doc: BackendUserDocument;
  url: string | null;
  loading: boolean;
  error: string | null;
}

function UserDocumentsView({
  persona,
  returnToDashboard,
  userId,
  agentVerified,
}: {
  persona: DocumentPersona;
  returnToDashboard: boolean;
  userId?: string;
  agentVerified: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { colors, typography, borderRadius } = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<DocumentNavigationRoutes>>();
  const {
    documents,
    documentTypes,
    loading,
    uploading,
    error,
    refetch,
    uploadFile,
    deleteDocument,
    updateDocumentNote,
  } = useBackendDocuments(true);
  const { status: businessStatus, refetch: refetchBusinessStatus } =
    useBusinessVerificationStatus(persona === 'business');
  const agentContract = useAgentContractStatus(persona === 'agent');

  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [snackbar, setSnackbar] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BackendUserDocument | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);
  const [noteTarget, setNoteTarget] = useState<BackendUserDocument | null>(
    null
  );
  const [note, setNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<DocumentCategory | 'all'>('all');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const showSheet = useCallback((next: SheetState) => {
    setSheet(next);
    setSheetOpen(true);
  }, []);

  const closeSheet = useCallback(() => setSheetOpen(false), []);

  // Let the sheet finish closing before presenting a native picker or dialog.
  const afterSheet = useCallback(
    (action: () => void) => {
      closeSheet();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(action, Platform.OS === 'ios' ? 400 : 150);
    },
    [closeSheet]
  );

  const agreement = useMemo(() => {
    if (persona === 'business') return businessAgreement(businessStatus);
    if (persona === 'agent' && agentContract) {
      if (!agentContract.required && !agentContract.signed) return null;
      return { signed: agentContract.signed, status: agentContract.status };
    }
    return null;
  }, [persona, businessStatus, agentContract]);

  const identityRequired =
    persona === 'agent'
      ? !agentVerified
      : persona === 'business'
      ? businessNeedsIdentity(businessStatus)
      : false;

  const library = useMemo(
    () =>
      buildDocumentLibrary({
        documents,
        persona,
        userId,
        identityRequired,
        agreement,
        loadFailed: !!error && documents.length === 0,
      }),
    [documents, persona, userId, identityRequired, agreement, error]
  );

  const uploadTypes = useMemo(
    () => uploadableDocumentTypes(documentTypes, persona),
    [documentTypes, persona]
  );

  const typeLabel = useCallback(
    (name: string, fallback?: string) =>
      KNOWN_DOCUMENT_TYPES.includes(name)
        ? t('documentLibrary.types.' + name)
        : fallback || name,
    [t]
  );

  const docTitle = useCallback(
    (doc: BackendUserDocument) => {
      const ref = documentOrderReference(doc);
      if (ref) {
        return t(
          ref.kind === 'receipt'
            ? 'documentLibrary.receiptFor'
            : 'documentLibrary.statementFor',
          { order: ref.order }
        );
      }
      if (documentTypeName(doc) === 'rendasua_contract_agreement') {
        return t(
          persona === 'agent'
            ? 'documentLibrary.agentAgreement'
            : 'documentLibrary.merchantAgreement'
        );
      }
      return typeLabel(documentTypeName(doc), doc.document_type?.description);
    },
    [t, persona, typeLabel]
  );

  const goToAgreement = useCallback(() => {
    navigation.navigate(
      persona === 'agent' ? 'AgentAgreement' : 'BusinessMerchantAgreement'
    );
  }, [navigation, persona]);

  const startAdd = useCallback(() => {
    showSheet({ kind: 'types' });
  }, [showSheet]);

  const startReplace = useCallback(
    (doc: BackendUserDocument) => {
      const name = documentTypeName(doc);
      if (isIdentityDocument(name) && documentStatus(doc) === 'rejected') {
        showSheet({ kind: 'types', identityOnly: true, replacing: true });
        return;
      }
      const type = documentTypes.find(
        (dt) =>
          dt.id === doc.document_type_id || dt.id === doc.document_type?.id
      );
      if (type) showSheet({ kind: 'source', type, replacing: true });
      else showSheet({ kind: 'types', replacing: true });
    },
    [documentTypes, showSheet]
  );

  const upload = useCallback(
    async (source: 'file' | 'camera', type: BackendDocumentType) => {
      const result =
        source === 'camera'
          ? await pickCameraPhoto()
          : await pickDocumentFile();
      if (!result.ok) {
        if (result.reason === 'permission_denied') {
          setSnackbar(
            t(
              'documents.cameraPermissionDenied',
              'Camera permission is required to take a photo.'
            )
          );
        } else if (result.reason === 'error') {
          setSnackbar(
            result.message ||
              t('documents.pickError', 'Could not select the file.')
          );
        }
        return;
      }
      const file = result.file;
      if (file.fileSize > 10 * 1024 * 1024) {
        setSnackbar(t('documentLibrary.fileTooLarge'));
        return;
      }
      const neededId =
        persona === 'business' &&
        businessStatus?.nextAction === 'upload_id' &&
        isIdentityDocument(type.name);
      const ok = await uploadFile(type.id, file);
      if (ok) {
        setSnackbar(t('documentLibrary.uploadSuccess'));
        if (neededId) {
          await refetchBusinessStatus();
          navigation.replace('BusinessSetupStepSuccess', {
            step: 'identity',
            variant: 'continue',
          });
          return;
        }
        if (returnToDashboard) {
          navigation.navigate('BusinessMainTabs', {
            screen: 'BusinessDashboard',
          });
        }
      } else {
        setSnackbar(t('documentLibrary.uploadError'));
      }
    },
    [
      t,
      persona,
      businessStatus?.nextAction,
      uploadFile,
      refetchBusinessStatus,
      navigation,
      returnToDashboard,
    ]
  );

  const contractUrl = useCallback(async (): Promise<string | null> => {
    const contract = businessStatus?.contract;
    if (!contract?.canDownload || !contract.contractId) return null;
    const res = await api.get<{ success: boolean; data: { url?: string } }>(
      '/business-contracts/' +
        encodeURIComponent(contract.contractId) +
        '/download'
    );
    return res.data?.url ?? null;
  }, [businessStatus?.contract]);

  const openDocument = useCallback(
    async (doc: BackendUserDocument) => {
      if (doc.content_type?.startsWith('image/')) {
        setPreview({ doc, url: null, loading: true, error: null });
        try {
          const url = await fetchUploadViewUrl(doc.id);
          if (!url) throw new Error();
          setPreview({ doc, url, loading: false, error: null });
        } catch {
          setPreview({
            doc,
            url: null,
            loading: false,
            error: t('documents.previewError', 'Could not load the preview.'),
          });
        }
        return;
      }
      setBusyId(doc.id);
      try {
        const url = await fetchUploadViewUrl(doc.id);
        if (!url) throw new Error();
        await WebBrowser.openBrowserAsync(url);
      } catch {
        setSnackbar(t('documentLibrary.openError'));
      } finally {
        setBusyId(null);
      }
    },
    [t]
  );

  const openVirtualAgreement = useCallback(async () => {
    if (persona === 'business' && businessStatus?.contract?.canDownload) {
      setBusyId('agreement');
      try {
        const url = await contractUrl();
        if (!url) throw new Error();
        await WebBrowser.openBrowserAsync(url);
      } catch {
        setSnackbar(t('documentLibrary.openError'));
      } finally {
        setBusyId(null);
      }
      return;
    }
    goToAgreement();
  }, [
    persona,
    businessStatus?.contract?.canDownload,
    contractUrl,
    goToAgreement,
    t,
  ]);

  const exportDocument = useCallback(
    async (doc: BackendUserDocument, mode: 'download' | 'share') => {
      setBusyId(doc.id);
      try {
        const result = await exportMobileDocument({
          doc,
          mode,
          getUrl: () => fetchUploadViewUrl(doc.id),
          title: docTitle(doc),
          temporaryLinkMessage: t('documentLibrary.shareTemporary'),
        });
        if (result === 'saved')
          setSnackbar(t('documentLibrary.downloadSuccess'));
      } catch {
        setSnackbar(
          t(
            mode === 'download'
              ? 'documentLibrary.downloadError'
              : 'documentLibrary.shareError'
          )
        );
      } finally {
        setBusyId(null);
      }
    },
    [docTitle, t]
  );

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const ok = await deleteDocument(deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);
    setSnackbar(
      t(ok ? 'documentLibrary.deleteSuccess' : 'documentLibrary.deleteError')
    );
  }, [deleteTarget, deleteDocument, t]);

  const saveNote = useCallback(async () => {
    if (!noteTarget) return;
    setSavingNote(true);
    const ok = await updateDocumentNote(noteTarget.id, note);
    setSavingNote(false);
    if (ok) setNoteTarget(null);
    setSnackbar(
      t(ok ? 'documentLibrary.noteSaved' : 'documentLibrary.noteError')
    );
  }, [noteTarget, note, updateDocumentNote, t]);

  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        refetch(),
        ...(persona === 'business'
          ? [refetchBusinessStatus({ silent: true })]
          : []),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [persona, refetch, refetchBusinessStatus]);

  if (loading && documents.length === 0 && !error) {
    return (
      <View
        style={[styles.centered, { backgroundColor: colors.pageBackground }]}
      >
        <ActivityIndicator size="large" color={colors.primary.main} />
        <Text
          style={[
            styles.loadingText,
            { color: colors.text.secondary },
            typography.body2,
          ]}
        >
          {t('common.loading', 'Loading…')}
        </Text>
      </View>
    );
  }

  const showSearch = documents.length >= DOCUMENT_SEARCH_THRESHOLD;
  const activeSearch = showSearch ? search : '';
  const activeCategory = showSearch ? category : 'all';
  const filtering = !!activeSearch.trim() || activeCategory !== 'all';
  const language = i18n.language;

  const matchesDoc = (doc: BackendUserDocument) => {
    const cat = documentCategory(documentTypeName(doc), persona);
    return (
      (activeCategory === 'all' || activeCategory === cat) &&
      matchesDocumentSearch(activeSearch, [
        docTitle(doc),
        doc.file_name,
        doc.document_type?.description,
        isGeneratedDocument(documentTypeName(doc)) ? null : doc.note,
        t('documentLibrary.categories.' + cat),
      ])
    );
  };

  const renderDocument = (doc: BackendUserDocument, index: number) => {
    const status = documentStatus(doc);
    const type = documentTypeName(doc);
    const replaceable = canReplaceDocument(doc, userId);
    const actionNeeded =
      replaceable &&
      ((status === 'rejected' &&
        library.rejected.some((d) => d.id === doc.id)) ||
        status === 'expiring');
    const reason = rejectionReason(doc);
    const superseded = status === 'rejected' && !actionNeeded;
    const date = formatDocumentDate(doc.created_at, language);
    const meta = [date, isGeneratedDocument(type) ? '' : doc.file_name]
      .filter(Boolean)
      .join(' · ');
    let detail: string | null = null;
    if (status === 'rejected') {
      detail = reason
        ? t('documentLibrary.rejection', { reason })
        : t('documentLibrary.rejectedGeneric');
      if (superseded) detail = t('documentLibrary.olderRejected');
    } else if (!isGeneratedDocument(type) && doc.note?.trim()) {
      detail = doc.note;
    }
    return (
      <DocumentLibraryRow
        key={doc.id}
        id={doc.id}
        title={docTitle(doc)}
        meta={meta}
        detail={detail}
        detailTone={status === 'rejected' && !superseded ? 'error' : 'normal'}
        icon={documentIcon(type, doc.content_type)}
        status={status}
        primaryLabel={t(
          actionNeeded ? 'documentLibrary.replace' : 'documentLibrary.view'
        )}
        primaryEmphasized={actionNeeded}
        onPrimary={() =>
          actionNeeded ? startReplace(doc) : void openDocument(doc)
        }
        onMore={() => showSheet({ kind: 'actions', doc })}
        busy={busyId === doc.id}
        disabled={uploading || deleting}
        divider={index > 0}
      />
    );
  };

  const agreementTitle = t(
    persona === 'agent'
      ? 'documentLibrary.agentAgreement'
      : 'documentLibrary.merchantAgreement'
  );
  const matchesAgreement =
    (activeCategory === 'all' || activeCategory === 'agreements') &&
    matchesDocumentSearch(activeSearch, [
      agreementTitle,
      t('documentLibrary.categories.agreements'),
    ]);
  const matchesMissingIdentity =
    library.missingIdentity &&
    (activeCategory === 'all' || activeCategory === 'identity') &&
    matchesDocumentSearch(activeSearch, [
      t('documentLibrary.identityMissing'),
      t('documentLibrary.categories.identity'),
    ]);

  const renderAgreement = (index: number) => {
    if (!agreement) return null;
    const canDownload =
      persona === 'business' && !!businessStatus?.contract?.canDownload;
    return (
      <DocumentLibraryRow
        key="agreement"
        id="agreement"
        title={agreementTitle}
        meta={
          agreement.signed && agreement.date
            ? t('documentLibrary.signedOn', {
                date: formatDocumentDate(agreement.date, language),
              })
            : undefined
        }
        detail={!agreement.signed ? t('documentLibrary.signHint') : null}
        icon="file-sign"
        status={
          agreement.signed
            ? 'signed'
            : agreement.status === 'expired'
            ? 'expired'
            : 'toSign'
        }
        primaryLabel={t(
          !agreement.signed
            ? 'documentLibrary.sign'
            : canDownload
            ? 'documentLibrary.view'
            : 'documentLibrary.openAgreement'
        )}
        primaryEmphasized={!agreement.signed}
        onPrimary={() => void openVirtualAgreement()}
        busy={busyId === 'agreement'}
        divider={index > 0}
      />
    );
  };

  const todoRows: React.ReactNode[] = [];
  if (library.agreementNeedsSigning && matchesAgreement) {
    todoRows.push(renderAgreement(todoRows.length));
  }
  const nameHint =
    persona === 'business' && businessStatus?.accountFullName
      ? t('documentLibrary.nameHint', {
          fullName: businessStatus.accountFullName,
        })
      : null;
  if (matchesMissingIdentity) {
    todoRows.push(
      <DocumentLibraryRow
        key="missing-identity"
        id="missing-identity"
        title={t('documentLibrary.identityMissing')}
        detail={[t('documentLibrary.identityHint'), nameHint]
          .filter(Boolean)
          .join('\n')}
        icon="card-account-details-outline"
        status="missing"
        primaryLabel={t('documentLibrary.upload')}
        primaryEmphasized
        onPrimary={() => showSheet({ kind: 'types', identityOnly: true })}
        disabled={uploading || documentTypes.length === 0}
        divider={todoRows.length > 0}
      />
    );
  }
  library.rejected.filter(matchesDoc).forEach((doc) => {
    todoRows.push(renderDocument(doc, todoRows.length));
  });

  const sections = library.sections
    .map((section) => ({
      category: section.category,
      documents: section.documents.filter(matchesDoc),
      agreement:
        section.category === 'agreements' &&
        library.virtualAgreement &&
        !library.agreementNeedsSigning &&
        matchesAgreement,
    }))
    .filter((section) => section.documents.length > 0 || section.agreement);

  const availableCategories = Array.from(
    new Set<DocumentCategory>([
      ...documents.map((doc) =>
        documentCategory(documentTypeName(doc), persona)
      ),
      ...(library.virtualAgreement
        ? (['agreements'] as DocumentCategory[])
        : []),
      ...(library.missingIdentity ? (['identity'] as DocumentCategory[]) : []),
    ])
  );

  const subtitle = t(
    persona === 'business'
      ? 'documentLibrary.subtitleBusiness'
      : persona === 'agent'
      ? 'documentLibrary.subtitleAgent'
      : 'documentLibrary.subtitleClient'
  );

  const isEmpty =
    documents.length === 0 &&
    !library.missingIdentity &&
    !library.virtualAgreement &&
    !error;

  const clearFilters = () => {
    setSearch('');
    setCategory('all');
  };

  const sheetTitle = !sheet
    ? undefined
    : sheet.kind === 'actions'
    ? docTitle(sheet.doc)
    : sheet.kind === 'source'
    ? t('documentLibrary.chooseSource', {
        name: typeLabel(sheet.type.name, sheet.type.description),
      })
    : t(
        sheet.identityOnly
          ? 'documentLibrary.chooseIdentity'
          : 'documentLibrary.chooseType'
      );

  let sheetContent: React.ReactNode = null;
  if (sheet?.kind === 'types') {
    const types = sheet.identityOnly
      ? documentTypes.filter((dt) => IDENTITY_DOCUMENT_TYPES.includes(dt.name))
      : sheet.replacing
      ? documentTypes.filter((dt) => !isGeneratedDocument(dt.name))
      : uploadTypes;
    let previous: DocumentCategory | null = null;
    sheetContent = (
      <>
        {sheet.replacing ? (
          <Text
            variant="bodySmall"
            style={[styles.sheetHint, { color: colors.text.secondary }]}
          >
            {t('documentLibrary.replaceHint')}
          </Text>
        ) : null}
        {types.map((type) => {
          const cat = documentCategory(type.name, persona);
          const header = !sheet.identityOnly && cat !== previous;
          previous = cat;
          return (
            <View key={type.id}>
              {header ? (
                <Text
                  accessibilityRole="header"
                  variant="labelLarge"
                  style={[
                    styles.categoryLabel,
                    { color: colors.text.secondary },
                  ]}
                >
                  {t('documentLibrary.categories.' + cat)}
                </Text>
              ) : null}
              <DocumentSheetAction
                icon={documentIcon(type.name)}
                label={typeLabel(type.name, type.description)}
                onPress={() =>
                  setSheet({ kind: 'source', type, replacing: sheet.replacing })
                }
              />
            </View>
          );
        })}
      </>
    );
  } else if (sheet?.kind === 'source') {
    const type = sheet.type;
    sheetContent = (
      <>
        {sheet.replacing ? (
          <Text
            variant="bodySmall"
            style={[styles.sheetHint, { color: colors.text.secondary }]}
          >
            {t('documentLibrary.replaceHint')}
          </Text>
        ) : null}
        <DocumentSheetAction
          icon="camera-outline"
          label={t('documentLibrary.takePhoto')}
          onPress={() => afterSheet(() => void upload('camera', type))}
        />
        <DocumentSheetAction
          icon="folder-open-outline"
          label={t('documentLibrary.chooseFile')}
          description={t('documentLibrary.fileHint')}
          onPress={() => afterSheet(() => void upload('file', type))}
        />
      </>
    );
  } else if (sheet?.kind === 'actions') {
    const doc = sheet.doc;
    const replaceable = canReplaceDocument(doc, userId);
    const deletable = canDeleteDocument(doc, documents, userId);
    const rejectedCurrent = library.rejected.some((d) => d.id === doc.id);
    sheetContent = (
      <>
        {rejectedCurrent ? (
          <DocumentSheetAction
            icon="eye-outline"
            label={t('documentLibrary.view')}
            onPress={() => afterSheet(() => void openDocument(doc))}
          />
        ) : null}
        <DocumentSheetAction
          icon="download"
          label={t('documentLibrary.download')}
          onPress={() => afterSheet(() => void exportDocument(doc, 'download'))}
        />
        <DocumentSheetAction
          icon="share-variant-outline"
          label={t('documentLibrary.share')}
          onPress={() => afterSheet(() => void exportDocument(doc, 'share'))}
        />
        {replaceable && !rejectedCurrent ? (
          <DocumentSheetAction
            icon="upload"
            label={t('documentLibrary.replace')}
            onPress={() => startReplace(doc)}
          />
        ) : null}
        {canEditDocumentNote(doc, userId) ? (
          <DocumentSheetAction
            icon="note-edit-outline"
            label={t('documentLibrary.editNote')}
            onPress={() =>
              afterSheet(() => {
                setNote(doc.note ?? '');
                setNoteTarget(doc);
              })
            }
          />
        ) : null}
        {deletable ? (
          <DocumentSheetAction
            icon="delete-outline"
            label={t('documentLibrary.delete')}
            destructive
            onPress={() => afterSheet(() => setDeleteTarget(doc))}
          />
        ) : replaceable && sharesStoredFile(doc, documents) ? (
          <Text
            variant="bodySmall"
            style={[styles.sheetHint, { color: colors.text.secondary }]}
          >
            {t('documentLibrary.sharedFile')}
          </Text>
        ) : null}
      </>
    );
  }

  return (
    <View
      style={[styles.container, { backgroundColor: colors.pageBackground }]}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
          />
        }
      >
        <View style={styles.header}>
          <Text
            style={[
              styles.title,
              { color: colors.text.primary },
              typography.h6,
            ]}
          >
            {t('documentLibrary.title')}
          </Text>
          <Text style={[{ color: colors.text.secondary }, typography.body2]}>
            {subtitle}
          </Text>
        </View>

        {error ? (
          <View
            style={[
              styles.errorBlock,
              {
                backgroundColor: colors.errorTint,
                borderRadius: borderRadius.md,
              },
            ]}
          >
            <Text style={{ color: colors.error.dark }}>
              {documents.length === 0 ? t('documentLibrary.loadError') : error}
            </Text>
            <Button
              mode="text"
              onPress={() => void refetch()}
              style={styles.retry}
            >
              {t('documentLibrary.retry')}
            </Button>
          </View>
        ) : null}

        {showSearch ? (
          <View style={styles.filters}>
            <SearchInput
              value={search}
              onChangeText={setSearch}
              onClear={() => setSearch('')}
              placeholder={t('documentLibrary.search')}
              accessibilityLabel={t('documentLibrary.search')}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              <Chip
                selected={category === 'all'}
                showSelectedCheck={false}
                onPress={() => setCategory('all')}
              >
                {t('documentLibrary.all')}
              </Chip>
              {availableCategories.map((cat) => (
                <Chip
                  key={cat}
                  selected={category === cat}
                  showSelectedCheck={false}
                  onPress={() => setCategory(cat)}
                >
                  {t('documentLibrary.categories.' + cat)}
                </Chip>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {todoRows.length > 0 ? (
          <View
            testID="documents-todo"
            style={[
              styles.section,
              styles.todo,
              {
                backgroundColor: colors.surface,
                borderColor: colors.warning.main,
                borderRadius: borderRadius.card ?? borderRadius.md,
              },
            ]}
          >
            <View
              style={[
                styles.todoHeader,
                { backgroundColor: colors.warningTint },
              ]}
            >
              <MaterialCommunityIcons
                name="alert-circle-outline"
                size={20}
                color={colors.warning.dark}
              />
              <Text
                accessibilityRole="header"
                style={[
                  styles.sectionTitle,
                  styles.todoTitle,
                  { color: colors.text.primary },
                ]}
              >
                {t('documentLibrary.todo', { count: todoRows.length })}
              </Text>
            </View>
            {todoRows}
          </View>
        ) : null}

        {!isEmpty && todoRows.length === 0 && uploadTypes.length > 0 ? (
          <Button
            mode="contained"
            icon="plus"
            onPress={startAdd}
            loading={uploading}
            disabled={uploading}
            style={styles.addButton}
            testID="documents-add"
          >
            {t('documentLibrary.add')}
          </Button>
        ) : null}

        {sections.map((section) => (
          <View key={section.category} style={styles.section}>
            <Text
              accessibilityRole="header"
              style={[styles.sectionTitle, { color: colors.text.primary }]}
            >
              {t('documentLibrary.section', {
                name: t('documentLibrary.categories.' + section.category),
                count: section.documents.length + (section.agreement ? 1 : 0),
              })}
            </Text>
            <SectionCard noPadding style={styles.card}>
              {section.agreement ? renderAgreement(0) : null}
              {section.documents.map((doc, index) =>
                renderDocument(doc, index + (section.agreement ? 1 : 0))
              )}
            </SectionCard>
          </View>
        ))}

        {isEmpty ? (
          <EmptyState
            title={t('documentLibrary.emptyTitle')}
            body={t(
              persona === 'business'
                ? 'documentLibrary.emptyBusiness'
                : persona === 'agent'
                ? 'documentLibrary.emptyAgent'
                : 'documentLibrary.emptyClient'
            )}
            illustration={
              <MaterialCommunityIcons
                name="file-document-multiple-outline"
                size={52}
                color={colors.primary.main}
              />
            }
            actionLabel={
              uploadTypes.length > 0 ? t('documentLibrary.add') : undefined
            }
            onAction={uploadTypes.length > 0 ? startAdd : undefined}
          />
        ) : null}

        {filtering && todoRows.length === 0 && sections.length === 0 ? (
          <EmptyState
            title={t('documentLibrary.noResults')}
            body={t('documentLibrary.noResultsBody')}
            actionLabel={t('documentLibrary.clear')}
            onAction={clearFilters}
          />
        ) : null}

        {!isEmpty && todoRows.length > 0 && uploadTypes.length > 0 ? (
          <Button
            mode="outlined"
            icon="plus"
            onPress={startAdd}
            loading={uploading}
            disabled={uploading}
            style={styles.addButton}
            testID="documents-add"
          >
            {t('documentLibrary.add')}
          </Button>
        ) : null}
        {uploading ? (
          <Text style={{ color: colors.text.secondary, textAlign: 'center' }}>
            {t('documentLibrary.uploading')}
          </Text>
        ) : null}
      </ScrollView>

      {sheet ? (
        <BottomSheet
          key={sheet.kind === 'types' ? 'types' : 'actions'}
          visible={sheetOpen}
          onClose={closeSheet}
          title={sheetTitle}
          snapPoints={sheet.kind === 'types' ? ['75%'] : undefined}
        >
          <View style={styles.sheetContent}>{sheetContent}</View>
        </BottomSheet>
      ) : null}

      <Portal>
        <Dialog
          visible={!!deleteTarget}
          onDismiss={() => (deleting ? undefined : setDeleteTarget(null))}
        >
          <Dialog.Title>{t('documentLibrary.deleteTitle')}</Dialog.Title>
          <Dialog.Content>
            <Text>
              {t('documentLibrary.deleteBody', {
                name: deleteTarget
                  ? docTitle(deleteTarget) + ' (' + deleteTarget.file_name + ')'
                  : '',
              })}
            </Text>
            {deleteTarget?.is_approved &&
            isIdentityDocument(documentTypeName(deleteTarget)) ? (
              <Text style={styles.dialogExtra}>
                {t('documentLibrary.deleteVerified')}
              </Text>
            ) : null}
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDeleteTarget(null)} disabled={deleting}>
              {t('documentLibrary.cancel')}
            </Button>
            <Button
              onPress={() => void confirmDelete()}
              loading={deleting}
              disabled={deleting}
              textColor={colors.error.dark}
              testID="documents-confirm-delete"
            >
              {t('documentLibrary.delete')}
            </Button>
          </Dialog.Actions>
        </Dialog>

        <Dialog
          visible={!!noteTarget}
          onDismiss={() => (savingNote ? undefined : setNoteTarget(null))}
        >
          <Dialog.Title>{t('documentLibrary.editNote')}</Dialog.Title>
          <Dialog.Content>
            <TextInput
              mode="outlined"
              multiline
              label={t('documentLibrary.note')}
              value={note}
              onChangeText={setNote}
            />
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setNoteTarget(null)} disabled={savingNote}>
              {t('documentLibrary.cancel')}
            </Button>
            <Button
              onPress={() => void saveNote()}
              loading={savingNote}
              disabled={savingNote}
            >
              {t('documentLibrary.save')}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <UserDocumentPreviewModal
        visible={!!preview}
        fileName={preview?.doc.file_name ?? null}
        url={preview?.url ?? null}
        loading={preview?.loading ?? false}
        error={preview?.error ?? null}
        onDismiss={() => setPreview(null)}
        onOpenExternally={() => {
          if (preview?.url) void WebBrowser.openBrowserAsync(preview.url);
        }}
      />

      <Snackbar
        visible={!!snackbar}
        onDismiss={() => setSnackbar(null)}
        duration={3000}
      >
        {snackbar ?? ''}
      </Snackbar>
    </View>
  );
}

export default function DocumentsScreen() {
  const { me, loading } = useProfileMe();
  const route = useRoute();
  const navigation = useNavigation();
  const returnToDashboard =
    (route.params as { returnToDashboard?: boolean } | undefined)
      ?.returnToDashboard === true;

  if (loading && !me) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator />
      </View>
    );
  }

  // Each persona has its own root navigator; use it so a user with several
  // roles sees the documents grouped for the role they are currently using.
  const routes = (navigation.getState?.()?.routeNames ?? []) as string[];
  const fallback: DocumentPersona = me?.business
    ? 'business'
    : me?.agent
    ? 'agent'
    : 'client';
  const persona: DocumentPersona =
    routes.includes('BusinessMerchantAgreement') && me?.business
      ? 'business'
      : routes.includes('AgentAgreement') && me?.agent
      ? 'agent'
      : routes.includes('ClientMainTabs')
      ? 'client'
      : fallback;

  return (
    <UserDocumentsView
      key={persona}
      persona={persona}
      returnToDashboard={returnToDashboard}
      userId={me?.id}
      agentVerified={!!me?.agent?.is_verified}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 48 },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  header: { marginBottom: 16 },
  title: { marginBottom: 6 },
  loadingText: { marginTop: 12 },
  errorBlock: { padding: 12, marginBottom: 16 },
  retry: { alignSelf: 'flex-start' },
  filters: { marginBottom: 16 },
  chips: { gap: 8, paddingTop: 10, paddingBottom: 2 },
  section: { marginBottom: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  card: { overflow: 'hidden' },
  todo: { borderWidth: 1, overflow: 'hidden' },
  todoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  todoTitle: { marginBottom: 0 },
  addButton: { marginBottom: 16, alignSelf: 'stretch' },
  sheetContent: { paddingBottom: 8 },
  sheetHint: { marginBottom: 8 },
  categoryLabel: { marginTop: 12, marginBottom: 2 },
  dialogExtra: { marginTop: 12, fontWeight: '600' },
});
