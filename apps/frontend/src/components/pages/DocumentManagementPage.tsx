import {
  AccountBalanceOutlined,
  Add,
  ArrowBack,
  BadgeOutlined,
  BusinessOutlined,
  CheckCircleOutline,
  Close,
  DeleteOutline,
  DescriptionOutlined,
  DirectionsCarOutlined,
  DownloadOutlined,
  EditNote,
  ErrorOutline,
  HomeOutlined,
  InsertDriveFileOutlined,
  MoreHoriz,
  ReceiptLongOutlined,
  Schedule,
  ShareOutlined,
  UploadFileOutlined,
  VisibilityOutlined,
  WarningAmberOutlined,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  IconButton,
  InputAdornment,
  LinearProgress,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Paper,
  Skeleton,
  Snackbar,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useAgentContract } from '../../hooks/useAgentContract';
import { useApiClient } from '../../hooks/useApiClient';
import { useBusinessVerification } from '../../hooks/useBusinessVerification';
import { useDocumentUpload } from '../../hooks/useDocumentUpload';
import type {
  DocumentType,
  UserDocument,
} from '../../hooks/useDocumentManagement';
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
  type DocumentStatus,
} from '../../utils/documentLibrary';

type WebDocument = Omit<UserDocument, 'user_id' | 'key'> & {
  user_id?: string;
  key?: string;
};

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'application/zip',
  'application/x-rar-compressed',
];

function iconFor(type: string, persona: DocumentPersona): React.ReactElement {
  if (['proof_of_address', 'utility_bill'].includes(type))
    return <HomeOutlined />;
  switch (documentCategory(type, persona)) {
    case 'identity':
      return <BadgeOutlined />;
    case 'business':
      return <BusinessOutlined />;
    case 'vehicle':
      return <DirectionsCarOutlined />;
    case 'agreements':
      return <DescriptionOutlined />;
    case 'receipts':
      return <ReceiptLongOutlined />;
    case 'financial':
      return <AccountBalanceOutlined />;
    default:
      return <InsertDriveFileOutlined />;
  }
}

function StatusChip({
  status,
  label,
}: {
  status: DocumentStatus;
  label: string;
}) {
  const color =
    status === 'approved' || status === 'signed'
      ? 'success'
      : status === 'rejected' || status === 'expired'
      ? 'error'
      : status === 'available'
      ? 'info'
      : 'warning';
  const icon =
    color === 'success' ? (
      <CheckCircleOutline />
    ) : color === 'error' ? (
      <ErrorOutline />
    ) : color === 'info' ? (
      <DescriptionOutlined />
    ) : (
      <Schedule />
    );
  return (
    <Chip
      size="small"
      color={color}
      variant="outlined"
      icon={icon}
      label={label}
      sx={{
        backgroundColor: (theme) => alpha(theme.palette[color].main, 0.1),
        fontWeight: 600,
        height: 'auto',
        minHeight: 24,
        '& .MuiChip-label': { whiteSpace: 'normal' },
      }}
    />
  );
}

type UploadState = {
  typeId: number | '';
  identityOnly?: boolean;
  replacing?: boolean;
};

export const DocumentManagementPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const theme = useTheme();
  const smallScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const api = useApiClient();
  const {
    profile,
    userType,
    loading: profileLoading,
  } = useUserProfileContext();
  const persona: DocumentPersona =
    userType === 'business' || userType === 'agent' || userType === 'client'
      ? userType
      : profile?.business
      ? 'business'
      : profile?.agent
      ? 'agent'
      : 'client';
  const userId = profile?.id;

  const { status: verification, refresh: refreshVerification } =
    useBusinessVerification(persona === 'business' && !!profile?.business);
  const { status: agentContract } = useAgentContract(
    persona === 'agent' && !!profile?.agent
  );
  const { uploadFile, isUploading, uploadProgress } = useDocumentUpload();

  const [documents, setDocuments] = useState<WebDocument[]>([]);
  const [documentTypes, setDocumentTypes] = useState<
    Pick<DocumentType, 'id' | 'name' | 'description'>[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<DocumentCategory | 'all'>('all');
  const [menu, setMenu] = useState<{
    anchor: HTMLElement;
    doc: WebDocument;
  } | null>(null);
  const [upload, setUpload] = useState<UploadState | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [uploadNote, setUploadNote] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    title: string;
    contentType?: string;
    url: string | null;
    error: boolean;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WebDocument | null>(null);
  const [noteTarget, setNoteTarget] = useState<WebDocument | null>(null);
  const [note, setNote] = useState('');
  const [approveTarget, setApproveTarget] = useState<WebDocument | null>(null);
  const [shareFallback, setShareFallback] = useState<string | null>(null);
  const [mutating, setMutating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<{
    message: string;
    severity: 'success' | 'error';
  } | null>(null);
  const requestId = useRef(0);

  const notify = useCallback(
    (message: string, severity: 'success' | 'error' = 'success') => {
      setSnackbar({ message, severity });
    },
    []
  );

  useEffect(() => {
    if (!snackbar) return;
    const timer = window.setTimeout(() => setSnackbar(null), 4000);
    return () => window.clearTimeout(timer);
  }, [snackbar]);

  const load = useCallback(async () => {
    if (!userId) return;
    const id = ++requestId.current;
    setLoading(true);
    setLoadError(false);
    try {
      const [uploads, types] = await Promise.all([
        api.get<{ success: boolean; data: { uploads: WebDocument[] } }>(
          '/uploads/me'
        ),
        api.get<{
          success: boolean;
          data: {
            documentTypes: Pick<DocumentType, 'id' | 'name' | 'description'>[];
          };
        }>('/uploads/document-types'),
      ]);
      if (id !== requestId.current) return;
      setDocuments(uploads.data.data?.uploads ?? []);
      setDocumentTypes(types.data.data?.documentTypes ?? []);
    } catch {
      if (id === requestId.current) setLoadError(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [api, userId]);

  useEffect(() => {
    void load();
    return () => {
      requestId.current += 1;
    };
  }, [load]);

  const reloadDocuments = useCallback(async () => {
    try {
      const res = await api.get<{
        success: boolean;
        data: { uploads: WebDocument[] };
      }>('/uploads/me');
      setDocuments(res.data.data?.uploads ?? []);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, [api]);

  const agreement = useMemo(() => {
    if (persona === 'business') return businessAgreement(verification);
    if (persona === 'agent' && agentContract) {
      if (!agentContract.required && !agentContract.signed) return null;
      return { signed: agentContract.signed, status: agentContract.status };
    }
    return null;
  }, [persona, verification, agentContract]);

  const identityRequired =
    persona === 'agent'
      ? !!profile?.agent && !profile.agent.is_verified
      : persona === 'business'
      ? businessNeedsIdentity(verification)
      : false;

  // The REST list contains only the current user's documents.
  const library = useMemo(
    () =>
      buildDocumentLibrary({
        documents,
        persona,
        userId,
        identityRequired,
        agreement,
        loadFailed: loadError && documents.length === 0,
      }),
    [documents, persona, userId, identityRequired, agreement, loadError]
  );

  const uploadTypes = useMemo(
    () => uploadableDocumentTypes(documentTypes, persona),
    [documentTypes, persona]
  );

  const typeLabel = (name: string, fallback?: string): string =>
    KNOWN_DOCUMENT_TYPES.includes(name)
      ? String(t('documentLibrary.types.' + name))
      : fallback || name;

  const agreementTitle = String(
    t(
      persona === 'agent'
        ? 'documentLibrary.agentAgreement'
        : 'documentLibrary.merchantAgreement'
    )
  );

  const docTitle = (doc: WebDocument): string => {
    const ref = documentOrderReference(doc);
    if (ref) {
      return String(
        t(
          ref.kind === 'receipt'
            ? 'documentLibrary.receiptFor'
            : 'documentLibrary.statementFor',
          { order: ref.order }
        )
      );
    }
    if (documentTypeName(doc) === 'rendasua_contract_agreement')
      return agreementTitle;
    return typeLabel(documentTypeName(doc), doc.document_type?.description);
  };

  const getUrl = async (doc: WebDocument): Promise<string> => {
    const res = await api.get<{ success: boolean; presigned_url?: string }>(
      '/uploads/' + encodeURIComponent(doc.id) + '/view'
    );
    if (!res.data.success || !res.data.presigned_url) {
      throw new Error('Document URL unavailable');
    }
    return res.data.presigned_url;
  };

  const getAgreementUrl = async (): Promise<string> => {
    const id = verification?.contract?.contractId;
    if (!id) throw new Error('Contract unavailable');
    const res = await api.get<{ data?: { url?: string } }>(
      '/business-contracts/' + encodeURIComponent(id) + '/download'
    );
    const url = res.data.data?.url;
    if (!url) throw new Error('Contract unavailable');
    return url;
  };

  const openPreview = async (
    title: string,
    contentType: string | undefined,
    resolve: () => Promise<string>
  ) => {
    setPreview({ title, contentType, url: null, error: false });
    try {
      const url = await resolve();
      setPreview({ title, contentType, url, error: false });
    } catch {
      setPreview({ title, contentType, url: null, error: true });
    }
  };

  const viewDocument = (doc: WebDocument) =>
    void openPreview(docTitle(doc), doc.content_type, () => getUrl(doc));

  const downloadBlob = (blob: Blob, name: string) => {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  };

  const downloadDocument = async (doc: WebDocument) => {
    setMenu(null);
    setBusyId(doc.id);
    let url: string | null = null;
    try {
      url = await getUrl(doc);
      const response = await fetch(url);
      if (!response.ok) throw new Error('Download failed');
      downloadBlob(await response.blob(), doc.file_name);
    } catch {
      if (url) {
        const opened = window.open(url, '_blank', 'noopener,noreferrer');
        if (!opened)
          setPreview({
            title: docTitle(doc),
            contentType: doc.content_type,
            url,
            error: false,
          });
      } else {
        notify(String(t('documentLibrary.downloadError')), 'error');
      }
    } finally {
      setBusyId(null);
    }
  };

  const shareDocument = async (doc: WebDocument) => {
    setMenu(null);
    setBusyId(doc.id);
    let url: string | null = null;
    try {
      url = await getUrl(doc);
      if (typeof navigator.share === 'function') {
        try {
          const response = await fetch(url);
          if (response.ok) {
            const blob = await response.blob();
            const sharedFile = new File([blob], doc.file_name, {
              type: doc.content_type || blob.type,
            });
            if (navigator.canShare?.({ files: [sharedFile] })) {
              await navigator.share({
                files: [sharedFile],
                title: docTitle(doc),
              });
              return;
            }
          }
        } catch (e) {
          if (e instanceof Error && e.name === 'AbortError') return;
          // Fall back to showing the temporary link.
        }
      }
      setShareFallback(url);
    } catch {
      notify(String(t('documentLibrary.shareError')), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openUpload = (next: UploadState) => {
    setMenu(null);
    setFile(null);
    setUploadNote('');
    setUploadError(null);
    setUpload(next);
  };

  const startReplace = (doc: WebDocument) => {
    const type = documentTypeName(doc);
    if (isIdentityDocument(type) && documentStatus(doc) === 'rejected') {
      const id = documentTypes.find((dt) => dt.name === type)?.id ?? '';
      openUpload({ typeId: id, identityOnly: true, replacing: true });
      return;
    }
    const id =
      documentTypes.find(
        (dt) =>
          dt.id === doc.document_type_id || dt.id === doc.document_type?.id
      )?.id ?? '';
    openUpload({ typeId: id, replacing: true });
  };

  const submitUpload = async () => {
    if (!upload || !file || !upload.typeId || isUploading) return;
    if (file.size === 0) {
      setUploadError(String(t('documentLibrary.fileEmpty')));
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setUploadError(String(t('documentLibrary.fileTooLarge')));
      return;
    }
    if (!ALLOWED_TYPES.includes(file.type)) {
      setUploadError(String(t('documentLibrary.fileType')));
      return;
    }
    const type = documentTypes.find((dt) => dt.id === upload.typeId);
    if (!type) return;
    try {
      const record = await uploadFile(
        file,
        type.id,
        isIdentityDocument(type.name)
          ? undefined
          : uploadNote.trim() || undefined
      );
      if (record) {
        setDocuments((prev) => [
          {
            ...record,
            file_size: Number(record.file_size),
            document_type: { ...type, created_at: '', updated_at: '' },
          } as WebDocument,
          ...prev,
        ]);
      } else {
        await reloadDocuments();
      }
      setUpload(null);
      notify(String(t('documentLibrary.uploadSuccess')));
      if (persona === 'business' && isIdentityDocument(type.name)) {
        void refreshVerification();
      }
    } catch {
      setUploadError(String(t('documentLibrary.uploadError')));
      // The upload record is created before the file transfer; keep the list in sync.
      void reloadDocuments();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setMutating(true);
    try {
      const res = await api.delete<{ success: boolean }>(
        '/uploads/' + encodeURIComponent(deleteTarget.id)
      );
      if (!res.data.success) throw new Error('Delete failed');
      setDocuments((prev) => prev.filter((doc) => doc.id !== deleteTarget.id));
      notify(String(t('documentLibrary.deleteSuccess')));
    } catch {
      notify(String(t('documentLibrary.deleteError')), 'error');
      void reloadDocuments();
    } finally {
      setDeleteTarget(null);
      setMutating(false);
    }
  };

  const saveNote = async () => {
    if (!noteTarget) return;
    setMutating(true);
    try {
      const res = await api.patch<{
        success: boolean;
        data?: { note?: string };
      }>('/uploads/' + encodeURIComponent(noteTarget.id) + '/note', { note });
      if (!res.data.success) throw new Error('Note update failed');
      setDocuments((prev) =>
        prev.map((doc) =>
          doc.id === noteTarget.id
            ? { ...doc, note: res.data.data?.note ?? note }
            : doc
        )
      );
      setNoteTarget(null);
      notify(String(t('documentLibrary.noteSaved')));
    } catch {
      notify(String(t('documentLibrary.noteError')), 'error');
    } finally {
      setMutating(false);
    }
  };

  const confirmApprove = async () => {
    if (!approveTarget) return;
    setMutating(true);
    try {
      const res = await api.patch<{ success: boolean }>(
        '/uploads/' + encodeURIComponent(approveTarget.id) + '/approve'
      );
      if (!res.data.success) throw new Error('Approval failed');
      setDocuments((prev) =>
        prev.map((doc) =>
          doc.id === approveTarget.id ? { ...doc, is_approved: true } : doc
        )
      );
      notify(String(t('documentLibrary.approveSuccess')));
    } catch {
      notify(String(t('documentLibrary.approveError')), 'error');
    } finally {
      setApproveTarget(null);
      setMutating(false);
    }
  };

  const goToAgreement = () =>
    navigate(
      persona === 'agent' ? '/agent/agreement' : '/business/merchant-agreement'
    );

  const showSearch = documents.length >= DOCUMENT_SEARCH_THRESHOLD;
  const activeSearch = showSearch ? search : '';
  const activeCategory = showSearch ? category : 'all';
  const filtering = !!activeSearch.trim() || activeCategory !== 'all';

  const matchesDoc = (doc: WebDocument) => {
    const cat = documentCategory(documentTypeName(doc), persona);
    return (
      (activeCategory === 'all' || activeCategory === cat) &&
      matchesDocumentSearch(activeSearch, [
        docTitle(doc),
        doc.file_name,
        doc.document_type?.description,
        isGeneratedDocument(documentTypeName(doc)) ? null : doc.note,
        String(t('documentLibrary.categories.' + cat)),
      ])
    );
  };
  const matchesAgreement =
    (activeCategory === 'all' || activeCategory === 'agreements') &&
    matchesDocumentSearch(activeSearch, [
      agreementTitle,
      String(t('documentLibrary.categories.agreements')),
    ]);
  const matchesMissingIdentity =
    library.missingIdentity &&
    (activeCategory === 'all' || activeCategory === 'identity') &&
    matchesDocumentSearch(activeSearch, [
      String(t('documentLibrary.identityMissing')),
      String(t('documentLibrary.categories.identity')),
    ]);

  const renderRow = (props: {
    id: string;
    icon: React.ReactElement;
    title: string;
    meta?: string;
    detail?: string | null;
    error?: boolean;
    status: DocumentStatus;
    primary: string;
    emphasized?: boolean;
    onPrimary: () => void;
    doc?: WebDocument;
  }) => (
    <Box
      key={props.id}
      data-testid={'document-row-' + props.id}
      sx={{
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        alignItems: { xs: 'stretch', sm: 'center' },
        gap: { xs: 1, sm: 2 },
        px: { xs: 2, sm: 2.5 },
        py: 1.75,
        borderTop: 1,
        borderColor: 'divider',
        '&:first-of-type': { borderTop: 0 },
      }}
    >
      <Stack
        direction="row"
        spacing={1.5}
        alignItems="flex-start"
        sx={{ flex: 1, minWidth: 0 }}
      >
        <Box
          aria-hidden
          sx={{
            width: 40,
            height: 40,
            borderRadius: 1.5,
            bgcolor: 'action.hover',
            color: 'primary.main',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {props.icon}
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            variant="body1"
            fontWeight={600}
            sx={{ overflowWrap: 'anywhere' }}
          >
            {props.title}
          </Typography>
          {props.meta ? (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ overflowWrap: 'anywhere' }}
            >
              {props.meta}
            </Typography>
          ) : null}
          {props.detail ? (
            <Typography
              variant="body2"
              sx={{
                mt: 0.5,
                whiteSpace: 'pre-line',
                color: props.error ? 'error.main' : 'text.secondary',
              }}
            >
              {props.detail}
            </Typography>
          ) : null}
        </Box>
      </Stack>
      <Stack
        direction="row"
        alignItems="center"
        spacing={1}
        sx={{
          pl: { xs: 6.5, sm: 0 },
          justifyContent: { xs: 'flex-start', sm: 'flex-end' },
        }}
      >
        <Box sx={{ minWidth: { sm: 112 }, flex: { xs: 1, sm: 'none' } }}>
          <StatusChip
            status={props.status}
            label={String(t('documentLibrary.status.' + props.status))}
          />
        </Box>
        {busyId === props.id ? (
          <CircularProgress size={22} sx={{ mx: 3 }} />
        ) : (
          <Button
            size="small"
            variant={props.emphasized ? 'contained' : 'outlined'}
            onClick={props.onPrimary}
            data-testid={'document-primary-' + props.id}
            aria-label={String(
              t('documentLibrary.actionFor', {
                action: props.primary,
                name: props.title,
              })
            )}
            sx={{ minHeight: 36, minWidth: { sm: 96 } }}
          >
            {props.primary}
          </Button>
        )}
        {props.doc ? (
          <IconButton
            aria-label={String(
              t('documentLibrary.more', { name: props.title })
            )}
            aria-haspopup="menu"
            data-testid={'document-more-' + props.id}
            onClick={(event) =>
              props.doc &&
              setMenu({ anchor: event.currentTarget, doc: props.doc })
            }
          >
            <MoreHoriz />
          </IconButton>
        ) : null}
      </Stack>
    </Box>
  );

  const renderDocument = (doc: WebDocument) => {
    const status = documentStatus(doc);
    const type = documentTypeName(doc);
    const currentRejected = library.rejected.some((d) => d.id === doc.id);
    const actionNeeded =
      canReplaceDocument(doc, userId) &&
      (currentRejected || status === 'expiring');
    let detail: string | null = null;
    if (status === 'rejected') {
      const reason = rejectionReason(doc);
      detail = !currentRejected
        ? String(t('documentLibrary.olderRejected'))
        : reason
        ? String(t('documentLibrary.rejection', { reason }))
        : String(t('documentLibrary.rejectedGeneric'));
    } else if (!isGeneratedDocument(type) && doc.note?.trim()) {
      detail = doc.note;
    }
    return renderRow({
      id: doc.id,
      icon: iconFor(type, persona),
      title: docTitle(doc),
      meta: [
        formatDocumentDate(doc.created_at, i18n.language),
        isGeneratedDocument(type) ? '' : doc.file_name,
      ]
        .filter(Boolean)
        .join(' · '),
      detail,
      error: currentRejected,
      status,
      primary: String(
        t(actionNeeded ? 'documentLibrary.replace' : 'documentLibrary.view')
      ),
      emphasized: actionNeeded,
      onPrimary: () => (actionNeeded ? startReplace(doc) : viewDocument(doc)),
      doc,
    });
  };

  const renderAgreement = () => {
    if (!agreement) return null;
    const canDownload =
      persona === 'business' &&
      !!verification?.contract?.canDownload &&
      !!verification.contract.contractId;
    return renderRow({
      id: 'agreement',
      icon: <DescriptionOutlined />,
      title: agreementTitle,
      meta:
        agreement.signed && agreement.date
          ? String(
              t('documentLibrary.signedOn', {
                date: formatDocumentDate(agreement.date, i18n.language),
              })
            )
          : undefined,
      detail: !agreement.signed ? String(t('documentLibrary.signHint')) : null,
      status: agreement.signed
        ? 'signed'
        : agreement.status === 'expired'
        ? 'expired'
        : 'toSign',
      primary: String(
        t(
          !agreement.signed
            ? 'documentLibrary.sign'
            : canDownload
            ? 'documentLibrary.view'
            : 'documentLibrary.openAgreement'
        )
      ),
      emphasized: !agreement.signed,
      onPrimary: () => {
        if (agreement.signed && canDownload) {
          void openPreview(agreementTitle, 'application/pdf', getAgreementUrl);
        } else {
          goToAgreement();
        }
      },
    });
  };

  const todoRows: React.ReactNode[] = [];
  if (library.agreementNeedsSigning && matchesAgreement)
    todoRows.push(renderAgreement());
  if (matchesMissingIdentity) {
    const nameHint =
      persona === 'business' && verification?.accountFullName
        ? String(
            t('documentLibrary.nameHint', {
              fullName: verification.accountFullName,
            })
          )
        : '';
    todoRows.push(
      renderRow({
        id: 'missing-identity',
        icon: <BadgeOutlined />,
        title: String(t('documentLibrary.identityMissing')),
        detail: [String(t('documentLibrary.identityHint')), nameHint]
          .filter(Boolean)
          .join('\n'),
        status: 'missing',
        primary: String(t('documentLibrary.upload')),
        emphasized: true,
        onPrimary: () => openUpload({ typeId: '', identityOnly: true }),
      })
    );
  }
  library.rejected
    .filter(matchesDoc)
    .forEach((doc) => todoRows.push(renderDocument(doc)));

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

  const isLoading = loading || (!profile && profileLoading);
  const isEmpty =
    !isLoading &&
    !loadError &&
    documents.length === 0 &&
    !library.missingIdentity &&
    !library.virtualAgreement;

  const canApprove = (doc: WebDocument) =>
    !!profile &&
    profile.user_type_id === 'business' &&
    !!(
      profile.is_superuser ||
      profile.permissions?.includes('platform.ops.user_documents') ||
      profile.permissions?.includes('*')
    ) &&
    !doc.is_approved;

  const menuItems = (doc: WebDocument) => {
    const items: {
      key: string;
      label: string;
      icon: React.ReactElement;
      onClick: () => void;
      danger?: boolean;
      disabled?: boolean;
    }[] = [];
    if (library.rejected.some((d) => d.id === doc.id)) {
      items.push({
        key: 'view',
        label: String(t('documentLibrary.view')),
        icon: <VisibilityOutlined fontSize="small" />,
        onClick: () => {
          setMenu(null);
          viewDocument(doc);
        },
      });
    }
    items.push(
      {
        key: 'download',
        label: String(t('documentLibrary.download')),
        icon: <DownloadOutlined fontSize="small" />,
        onClick: () => void downloadDocument(doc),
      },
      {
        key: 'share',
        label: String(t('documentLibrary.share')),
        icon: <ShareOutlined fontSize="small" />,
        onClick: () => void shareDocument(doc),
      }
    );
    if (
      canReplaceDocument(doc, userId) &&
      !library.rejected.some((d) => d.id === doc.id)
    ) {
      items.push({
        key: 'replace',
        label: String(t('documentLibrary.replace')),
        icon: <UploadFileOutlined fontSize="small" />,
        onClick: () => startReplace(doc),
      });
    }
    if (canEditDocumentNote(doc, userId)) {
      items.push({
        key: 'note',
        label: String(t('documentLibrary.editNote')),
        icon: <EditNote fontSize="small" />,
        onClick: () => {
          setMenu(null);
          setNote(doc.note ?? '');
          setNoteTarget(doc);
        },
      });
    }
    if (canApprove(doc)) {
      items.push({
        key: 'approve',
        label: String(t('documentLibrary.approve')),
        icon: <CheckCircleOutline fontSize="small" />,
        onClick: () => {
          setMenu(null);
          setApproveTarget(doc);
        },
      });
    }
    if (canDeleteDocument(doc, documents, userId)) {
      items.push({
        key: 'delete',
        label: String(t('documentLibrary.delete')),
        icon: <DeleteOutline fontSize="small" />,
        danger: true,
        onClick: () => {
          setMenu(null);
          setDeleteTarget(doc);
        },
      });
    } else if (
      canReplaceDocument(doc, userId) &&
      sharesStoredFile(doc, documents)
    ) {
      items.push({
        key: 'shared',
        label: String(t('documentLibrary.sharedFile')),
        icon: <DeleteOutline fontSize="small" />,
        disabled: true,
        onClick: () => undefined,
      });
    }
    return items;
  };

  const dialogTypes = !upload
    ? []
    : upload.identityOnly
    ? documentTypes.filter((dt) => IDENTITY_DOCUMENT_TYPES.includes(dt.name))
    : upload.replacing
    ? documentTypes.filter(
        (dt) => !isGeneratedDocument(dt.name) && dt.id === upload.typeId
      )
    : uploadTypes;
  const selectedType = upload
    ? documentTypes.find((dt) => dt.id === upload.typeId)
    : undefined;

  const subtitle = String(
    t(
      persona === 'business'
        ? 'documentLibrary.subtitleBusiness'
        : persona === 'agent'
        ? 'documentLibrary.subtitleAgent'
        : 'documentLibrary.subtitleClient'
    )
  );

  return (
    <Container
      maxWidth="md"
      sx={{ py: { xs: 2, sm: 3, md: 4 }, px: { xs: 2, sm: 3 }, pb: 12 }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', sm: 'center' }}
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Stack direction="row" alignItems="center" spacing={1}>
            <IconButton
              component={RouterLink}
              to="/profile"
              aria-label={String(t('documentLibrary.backToProfile'))}
              size="small"
              sx={{ ml: -0.5 }}
            >
              <ArrowBack />
            </IconButton>
            <Typography variant="h4" component="h1" fontWeight={600}>
              {t('documentLibrary.title')}
            </Typography>
          </Stack>
          <Typography variant="body1" color="text.secondary" sx={{ mt: 1 }}>
            {subtitle}
          </Typography>
        </Box>
        {!isLoading && !isEmpty && uploadTypes.length > 0 ? (
          <Button
            variant={todoRows.length > 0 ? 'outlined' : 'contained'}
            startIcon={<Add />}
            onClick={() => openUpload({ typeId: '' })}
            data-testid="documents-add"
            sx={{ alignSelf: { xs: 'stretch', sm: 'center' }, flexShrink: 0 }}
          >
            {t('documentLibrary.add')}
          </Button>
        ) : null}
      </Stack>

      {loadError ? (
        <Alert
          severity="error"
          sx={{ mb: 3 }}
          action={
            <Button color="inherit" size="small" onClick={() => void load()}>
              {t('documentLibrary.retry')}
            </Button>
          }
        >
          {t('documentLibrary.loadError')}
        </Alert>
      ) : null}

      {isLoading ? (
        <Stack spacing={2} aria-label={String(t('documentLibrary.loading'))}>
          <Skeleton variant="rounded" height={96} />
          <Skeleton variant="rounded" height={96} />
          <Skeleton variant="rounded" height={96} />
        </Stack>
      ) : (
        <>
          {showSearch ? (
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1.5}
              sx={{ mb: 3 }}
            >
              <TextField
                size="small"
                fullWidth
                type="search"
                label={t('documentLibrary.search')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                InputProps={{
                  endAdornment: search ? (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        aria-label={String(t('documentLibrary.close'))}
                        onClick={() => setSearch('')}
                      >
                        <Close fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  ) : undefined,
                }}
              />
              <TextField
                select
                size="small"
                label={t('documentLibrary.filter')}
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as DocumentCategory | 'all')
                }
                sx={{ minWidth: { sm: 240 } }}
              >
                <MenuItem value="all">{t('documentLibrary.all')}</MenuItem>
                {availableCategories.map((cat) => (
                  <MenuItem key={cat} value={cat}>
                    {t('documentLibrary.categories.' + cat)}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
          ) : null}

          {todoRows.length > 0 ? (
            <Paper
              variant="outlined"
              data-testid="documents-todo"
              component="section"
              sx={{ mb: 3, overflow: 'hidden', borderColor: 'warning.main' }}
            >
              <Stack
                direction="row"
                alignItems="center"
                spacing={1}
                sx={{
                  px: { xs: 2, sm: 2.5 },
                  py: 1.25,
                  borderBottom: 1,
                  borderColor: 'divider',
                  color: 'warning.dark',
                }}
              >
                <WarningAmberOutlined fontSize="small" />
                <Typography
                  variant="subtitle1"
                  component="h2"
                  fontWeight={700}
                  color="text.primary"
                >
                  {t('documentLibrary.todo', { count: todoRows.length })}
                </Typography>
              </Stack>
              <Box>{todoRows}</Box>
            </Paper>
          ) : null}

          {sections.map((section) => (
            <Box component="section" key={section.category} sx={{ mb: 3 }}>
              <Typography
                variant="h6"
                component="h2"
                fontWeight={700}
                sx={{ mb: 1 }}
              >
                {t('documentLibrary.section', {
                  name: String(
                    t('documentLibrary.categories.' + section.category)
                  ),
                  count: section.documents.length + (section.agreement ? 1 : 0),
                })}
              </Typography>
              <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
                {section.agreement ? renderAgreement() : null}
                {section.documents.map(renderDocument)}
              </Paper>
            </Box>
          ))}

          {isEmpty ? (
            <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
              <InsertDriveFileOutlined
                sx={{ fontSize: 52, color: 'primary.main', mb: 1 }}
              />
              <Typography variant="h6" component="h2" gutterBottom>
                {t('documentLibrary.emptyTitle')}
              </Typography>
              <Typography color="text.secondary" sx={{ mb: 2 }}>
                {t(
                  persona === 'business'
                    ? 'documentLibrary.emptyBusiness'
                    : persona === 'agent'
                    ? 'documentLibrary.emptyAgent'
                    : 'documentLibrary.emptyClient'
                )}
              </Typography>
              {uploadTypes.length > 0 ? (
                <Button
                  variant="contained"
                  startIcon={<Add />}
                  onClick={() => openUpload({ typeId: '' })}
                >
                  {t('documentLibrary.add')}
                </Button>
              ) : null}
            </Paper>
          ) : null}

          {filtering && todoRows.length === 0 && sections.length === 0 ? (
            <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
              <Typography variant="h6" component="h2" gutterBottom>
                {t('documentLibrary.noResults')}
              </Typography>
              <Typography color="text.secondary" sx={{ mb: 2 }}>
                {t('documentLibrary.noResultsBody')}
              </Typography>
              <Button
                onClick={() => {
                  setSearch('');
                  setCategory('all');
                }}
              >
                {t('documentLibrary.clear')}
              </Button>
            </Paper>
          ) : null}
        </>
      )}

      {smallScreen ? (
        <Drawer
          anchor="bottom"
          open={!!menu}
          onClose={() => setMenu(null)}
          PaperProps={{
            sx: {
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              pb: 'calc(16px + env(safe-area-inset-bottom))',
            },
          }}
        >
          {menu ? (
            <>
              <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                sx={{ pl: 2, pr: 1, pt: 1 }}
              >
                <Typography variant="subtitle1" fontWeight={700}>
                  {docTitle(menu.doc)}
                </Typography>
                <IconButton
                  aria-label={String(t('documentLibrary.close'))}
                  onClick={() => setMenu(null)}
                >
                  <Close />
                </IconButton>
              </Stack>
              <Divider />
              <List>
                {menuItems(menu.doc).map((item) => (
                  <ListItemButton
                    key={item.key}
                    disabled={item.disabled}
                    onClick={item.onClick}
                    sx={{
                      minHeight: 52,
                      color: item.danger ? 'error.main' : undefined,
                    }}
                  >
                    <ListItemIcon sx={{ color: 'inherit', minWidth: 40 }}>
                      {item.icon}
                    </ListItemIcon>
                    <ListItemText primary={item.label} />
                  </ListItemButton>
                ))}
              </List>
            </>
          ) : null}
        </Drawer>
      ) : (
        <Menu
          anchorEl={menu?.anchor}
          open={!!menu}
          onClose={() => setMenu(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          {menu
            ? menuItems(menu.doc).map((item) => (
                <MenuItem
                  key={item.key}
                  disabled={item.disabled}
                  onClick={item.onClick}
                  sx={{
                    color: item.danger ? 'error.main' : undefined,
                    whiteSpace: 'normal',
                    maxWidth: 320,
                  }}
                >
                  <ListItemIcon sx={{ color: 'inherit' }}>
                    {item.icon}
                  </ListItemIcon>
                  <ListItemText>{item.label}</ListItemText>
                </MenuItem>
              ))
            : null}
        </Menu>
      )}

      <Dialog
        open={!!upload}
        onClose={() => (isUploading ? undefined : setUpload(null))}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {upload
            ? selectedType && upload.replacing
              ? t('documentLibrary.chooseSource', {
                  name: typeLabel(selectedType.name, selectedType.description),
                })
              : upload.identityOnly
              ? t('documentLibrary.chooseIdentity')
              : t('documentLibrary.add')
            : ''}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ pt: 1 }}>
            {upload?.replacing ? (
              <Alert severity="info">{t('documentLibrary.replaceHint')}</Alert>
            ) : null}
            <TextField
              select
              fullWidth
              label={t('documentLibrary.documentType')}
              value={upload?.typeId ?? ''}
              disabled={isUploading || dialogTypes.length === 1}
              onChange={(e) =>
                setUpload((prev) =>
                  prev ? { ...prev, typeId: Number(e.target.value) } : prev
                )
              }
              inputProps={{ 'data-testid': 'documents-upload-type' }}
            >
              {dialogTypes.flatMap((type, index) => {
                const cat = documentCategory(type.name, persona);
                const previous =
                  index > 0
                    ? documentCategory(dialogTypes[index - 1].name, persona)
                    : null;
                const item = (
                  <MenuItem key={type.id} value={type.id}>
                    {typeLabel(type.name, type.description)}
                  </MenuItem>
                );
                if (
                  !upload?.identityOnly &&
                  !upload?.replacing &&
                  cat !== previous
                ) {
                  return [
                    <ListSubheader key={'category-' + cat} disableSticky>
                      {t('documentLibrary.categories.' + cat)}
                    </ListSubheader>,
                    item,
                  ];
                }
                return [item];
              })}
            </TextField>
            <Box>
              <Button
                component="label"
                variant="outlined"
                fullWidth
                startIcon={<UploadFileOutlined />}
                disabled={isUploading}
                sx={{ py: 2, overflowWrap: 'anywhere' }}
              >
                {file ? file.name : t('documentLibrary.chooseFile')}
                <input
                  hidden
                  type="file"
                  accept={ALLOWED_TYPES.join(',')}
                  data-testid="documents-upload-file"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null);
                    setUploadError(null);
                  }}
                />
              </Button>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: 'block', mt: 0.75 }}
              >
                {t('documentLibrary.fileHint')}
              </Typography>
            </Box>
            {selectedType && !isIdentityDocument(selectedType.name) ? (
              <TextField
                fullWidth
                multiline
                rows={2}
                label={t('documentLibrary.note')}
                value={uploadNote}
                disabled={isUploading}
                onChange={(e) => setUploadNote(e.target.value)}
              />
            ) : null}
            {isUploading ? (
              <Box>
                <Typography variant="body2" sx={{ mb: 0.5 }}>
                  {t('documentLibrary.uploading')}
                </Typography>
                <LinearProgress
                  variant={uploadProgress ? 'determinate' : 'indeterminate'}
                  value={uploadProgress?.percentage ?? 0}
                />
              </Box>
            ) : null}
            {uploadError ? <Alert severity="error">{uploadError}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setUpload(null)} disabled={isUploading}>
            {t('documentLibrary.cancel')}
          </Button>
          <Button
            variant="contained"
            onClick={() => void submitUpload()}
            disabled={!file || !upload?.typeId || isUploading}
          >
            {t('documentLibrary.upload')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={!!preview}
        onClose={() => setPreview(null)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', pr: 1 }}>
          <Box sx={{ flex: 1, overflowWrap: 'anywhere' }}>{preview?.title}</Box>
          <IconButton
            aria-label={String(t('documentLibrary.close'))}
            onClick={() => setPreview(null)}
          >
            <Close />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          {preview?.error ? (
            <Alert severity="error">{t('documentLibrary.openError')}</Alert>
          ) : preview?.url ? (
            preview.contentType?.startsWith('image/') ? (
              <Box
                component="img"
                src={preview.url}
                alt={preview.title}
                sx={{
                  display: 'block',
                  maxWidth: '100%',
                  maxHeight: '70vh',
                  mx: 'auto',
                }}
              />
            ) : preview.contentType === 'application/pdf' && !smallScreen ? (
              <Box
                component="iframe"
                title={preview.title}
                src={preview.url}
                sx={{ width: '100%', height: '70vh', border: 0 }}
              />
            ) : (
              <Stack spacing={2} alignItems="center" sx={{ py: 3 }}>
                <InsertDriveFileOutlined
                  sx={{ fontSize: 48, color: 'text.secondary' }}
                />
              </Stack>
            )
          ) : (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
              <CircularProgress />
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          {preview?.url ? (
            <Button
              component="a"
              href={preview.url}
              target="_blank"
              rel="noopener noreferrer"
              variant="contained"
            >
              {t('documentLibrary.openNewTab')}
            </Button>
          ) : null}
          <Button onClick={() => setPreview(null)}>
            {t('documentLibrary.close')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={!!deleteTarget}
        onClose={() => (mutating ? undefined : setDeleteTarget(null))}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>{t('documentLibrary.deleteTitle')}</DialogTitle>
        <DialogContent>
          <Typography>
            {t('documentLibrary.deleteBody', {
              name: deleteTarget
                ? docTitle(deleteTarget) + ' (' + deleteTarget.file_name + ')'
                : '',
            })}
          </Typography>
          {deleteTarget?.is_approved &&
          isIdentityDocument(documentTypeName(deleteTarget)) ? (
            <Typography sx={{ mt: 1.5 }} fontWeight={600}>
              {t('documentLibrary.deleteVerified')}
            </Typography>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)} disabled={mutating}>
            {t('documentLibrary.cancel')}
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => void confirmDelete()}
            disabled={mutating}
            data-testid="documents-confirm-delete"
          >
            {t('documentLibrary.delete')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={!!noteTarget}
        onClose={() => (mutating ? undefined : setNoteTarget(null))}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{t('documentLibrary.editNote')}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            multiline
            rows={3}
            sx={{ mt: 1 }}
            label={t('documentLibrary.note')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNoteTarget(null)} disabled={mutating}>
            {t('documentLibrary.cancel')}
          </Button>
          <Button
            variant="contained"
            onClick={() => void saveNote()}
            disabled={mutating}
          >
            {t('documentLibrary.save')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={!!approveTarget}
        onClose={() => (mutating ? undefined : setApproveTarget(null))}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>{t('documentLibrary.approveTitle')}</DialogTitle>
        <DialogContent>
          <Typography>
            {t('documentLibrary.approveBody', {
              name: approveTarget ? docTitle(approveTarget) : '',
            })}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setApproveTarget(null)} disabled={mutating}>
            {t('documentLibrary.cancel')}
          </Button>
          <Button
            variant="contained"
            onClick={() => void confirmApprove()}
            disabled={mutating}
          >
            {t('documentLibrary.approve')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={!!shareFallback}
        onClose={() => setShareFallback(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{t('documentLibrary.share')}</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 2 }}>
            {t('documentLibrary.sharePrivateHint')}
          </Typography>
          <TextField
            fullWidth
            multiline
            value={shareFallback ?? ''}
            label={t('documentLibrary.temporaryLink')}
            InputProps={{ readOnly: true }}
            onFocus={(e) => e.target.select()}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShareFallback(null)}>
            {t('documentLibrary.close')}
          </Button>
          <Button
            variant="contained"
            onClick={async () => {
              if (!shareFallback) return;
              try {
                await navigator.clipboard.writeText(shareFallback);
                notify(String(t('documentLibrary.linkCopied')));
                setShareFallback(null);
              } catch {
                notify(String(t('documentLibrary.shareError')), 'error');
              }
            }}
          >
            {t('documentLibrary.copyLink')}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={!!snackbar}
        onClose={() => setSnackbar(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          severity={snackbar?.severity ?? 'success'}
          onClose={() => setSnackbar(null)}
          sx={{ width: '100%' }}
        >
          {snackbar?.message ?? ''}
        </Alert>
      </Snackbar>
    </Container>
  );
};
