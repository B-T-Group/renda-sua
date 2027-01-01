export type DocumentPersona = 'client' | 'agent' | 'business';
export type DocumentCategory =
  | 'identity'
  | 'business'
  | 'vehicle'
  | 'agreements'
  | 'receipts'
  | 'financial'
  | 'other';
export type DocumentStatus =
  | 'approved'
  | 'pending'
  | 'rejected'
  | 'missing'
  | 'signed'
  | 'toSign'
  | 'available'
  | 'expiring'
  | 'expired';

export interface DocumentLike {
  id: string;
  user_id?: string;
  document_type_id?: number;
  file_name: string;
  file_size: number;
  content_type?: string;
  created_at?: string;
  is_approved: boolean;
  note?: string | null;
  key?: string;
  document_type?: { id: number; name: string; description: string } | null;
}

export const DOCUMENT_SEARCH_THRESHOLD = 8;
export const IDENTITY_DOCUMENT_TYPES = [
  'id_card',
  'passport',
  'driver_license',
];
export const GENERATED_DOCUMENT_TYPES = [
  'order_receipt',
  'rendasua_contract_agreement',
  'rendasua_training_completion',
  'export_bc',
  'export_proforma',
  'export_invoice',
  'export_receipt',
  'export_credit_note',
];

const CATEGORY_TYPES: Record<Exclude<DocumentCategory, 'other'>, string[]> = {
  identity: [
    'id_card',
    'passport',
    'driver_license',
    'proof_of_address',
    'utility_bill',
  ],
  business: [
    'company_registration',
    'certificate_of_incorporation',
    'memorandum_of_association',
    'business_license',
    'trade_license',
    'import_export_license',
  ],
  vehicle: ['vehicle_registration', 'insurance_certificate'],
  agreements: [
    'rendasua_contract_agreement',
    'rental_agreement',
    'rendasua_training_completion',
  ],
  receipts: [
    'order_receipt',
    'export_bc',
    'export_proforma',
    'export_invoice',
    'export_receipt',
    'export_credit_note',
  ],
  financial: [
    'tax_clearance',
    'bank_statements',
    'bank_reference',
    'pay_slip',
    'employment_letter',
  ],
};

export const KNOWN_DOCUMENT_TYPES = [
  'other',
  ...Object.values(CATEGORY_TYPES).flat(),
];

export function documentTypeName(doc: DocumentLike): string {
  return doc.document_type?.name ?? 'other';
}

export function isIdentityDocument(type: string): boolean {
  return IDENTITY_DOCUMENT_TYPES.includes(type);
}

export function isGeneratedDocument(type: string): boolean {
  return GENERATED_DOCUMENT_TYPES.includes(type);
}

export function documentCategory(
  type: string,
  persona: DocumentPersona
): DocumentCategory {
  if (
    persona !== 'agent' &&
    (type === 'insurance_certificate' || type === 'vehicle_registration')
  ) {
    if (type === 'vehicle_registration') return 'vehicle';
    return persona === 'business' ? 'business' : 'other';
  }
  for (const [category, types] of Object.entries(CATEGORY_TYPES)) {
    if (types.includes(type)) return category as DocumentCategory;
  }
  return 'other';
}

export function categoryOrder(persona: DocumentPersona): DocumentCategory[] {
  if (persona === 'business') {
    return [
      'identity',
      'business',
      'agreements',
      'receipts',
      'financial',
      'vehicle',
      'other',
    ];
  }
  if (persona === 'agent') {
    return [
      'identity',
      'vehicle',
      'agreements',
      'receipts',
      'financial',
      'business',
      'other',
    ];
  }
  return [
    'receipts',
    'identity',
    'agreements',
    'financial',
    'business',
    'vehicle',
    'other',
  ];
}

export function rejectionReason(doc: DocumentLike): string | null {
  const type = documentTypeName(doc);
  if (doc.is_approved || isGeneratedDocument(type)) return null;
  const note = doc.note?.trim() ?? '';
  if (!note) return null;
  if (note.startsWith('[REJECTED]'))
    return note.slice('[REJECTED]'.length).trim() || null;
  // Legacy identity rejections stored the reason without a prefix.
  // Other notes on non-identity documents are personal notes from the owner.
  return isIdentityDocument(type) ? note : null;
}

export function documentStatus(doc: DocumentLike): DocumentStatus {
  const type = documentTypeName(doc);
  if (isGeneratedDocument(type)) {
    return type === 'rendasua_contract_agreement' ? 'signed' : 'available';
  }
  if (doc.is_approved) return 'approved';
  const note = doc.note?.trim() ?? '';
  if (note.startsWith('[REJECTED]') || (isIdentityDocument(type) && note))
    return 'rejected';
  return 'pending';
}

export function isOwnedDocument(
  doc: DocumentLike,
  userId?: string | null
): boolean {
  // Mobile gets its list from /uploads/me, which only returns the caller's files.
  if (doc.user_id === undefined) return true;
  return !!userId && doc.user_id === userId;
}

export function canReplaceDocument(
  doc: DocumentLike,
  userId?: string | null
): boolean {
  return (
    isOwnedDocument(doc, userId) && !isGeneratedDocument(documentTypeName(doc))
  );
}

export function canEditDocumentNote(
  doc: DocumentLike,
  userId?: string | null
): boolean {
  const type = documentTypeName(doc);
  return (
    isOwnedDocument(doc, userId) &&
    !isIdentityDocument(type) &&
    !isGeneratedDocument(type) &&
    documentStatus(doc) !== 'rejected'
  );
}

/**
 * The stored file name determines the storage path. Deleting one of two
 * uploads that share a path would also remove the other upload's file.
 */
export function sharesStoredFile<T extends DocumentLike>(
  doc: T,
  all: T[]
): boolean {
  return all.some((other) => {
    if (other.id === doc.id) return false;
    if (doc.key && other.key) return doc.key === other.key;
    const sameType =
      doc.document_type_id !== undefined && other.document_type_id !== undefined
        ? doc.document_type_id === other.document_type_id
        : documentTypeName(doc) === documentTypeName(other);
    return sameType && doc.file_name === other.file_name;
  });
}

export function canDeleteDocument<T extends DocumentLike>(
  doc: T,
  all: T[],
  userId?: string | null
): boolean {
  if (!isOwnedDocument(doc, userId)) return false;
  if (isGeneratedDocument(documentTypeName(doc))) return false;
  return !sharesStoredFile(doc, all);
}

export function sortDocuments<T extends DocumentLike>(docs: T[]): T[] {
  return [...docs].sort(
    (a, b) =>
      (Date.parse(b.created_at ?? '') || 0) -
      (Date.parse(a.created_at ?? '') || 0)
  );
}

export interface AgreementLike {
  signed: boolean;
  date?: string | null;
  status?: string | null;
}

export interface DocumentLibraryInput<T extends DocumentLike> {
  documents: T[];
  persona: DocumentPersona;
  userId?: string | null;
  /** Whether a missing identity document should be requested. */
  identityRequired: boolean;
  agreement?: AgreementLike | null;
  loadFailed?: boolean;
}

export interface DocumentLibrary<T extends DocumentLike> {
  sorted: T[];
  rejected: T[];
  missingIdentity: boolean;
  agreementNeedsSigning: boolean;
  /** Agreement shown from verification status because no uploaded copy exists. */
  virtualAgreement: boolean;
  sections: { category: DocumentCategory; documents: T[] }[];
}

export function buildDocumentLibrary<T extends DocumentLike>(
  input: DocumentLibraryInput<T>
): DocumentLibrary<T> {
  const { persona, agreement, userId } = input;
  const sorted = sortDocuments(input.documents);

  const rejected = sorted.filter((doc, index) => {
    if (documentStatus(doc) !== 'rejected' || !isOwnedDocument(doc, userId))
      return false;
    const type = documentTypeName(doc);
    const identity = isIdentityDocument(type);
    // A later upload replaces an earlier rejected one.
    const replaced = sorted.slice(0, index).some((newer) => {
      if (!isOwnedDocument(newer, userId)) return false;
      const newerType = documentTypeName(newer);
      return identity ? isIdentityDocument(newerType) : newerType === type;
    });
    if (replaced) return false;
    if (
      identity &&
      sorted.some(
        (other) =>
          isOwnedDocument(other, userId) &&
          isIdentityDocument(documentTypeName(other)) &&
          other.is_approved
      )
    ) {
      return false;
    }
    return true;
  });

  const hasIdentity = sorted.some(
    (doc) =>
      isOwnedDocument(doc, userId) && isIdentityDocument(documentTypeName(doc))
  );
  const missingIdentity =
    input.identityRequired && !hasIdentity && !input.loadFailed;
  const agreementNeedsSigning =
    !!agreement && !agreement.signed && !input.loadFailed;
  const hasAgreementFile = sorted.some(
    (doc) => documentTypeName(doc) === 'rendasua_contract_agreement'
  );
  const virtualAgreement =
    !!agreement &&
    !input.loadFailed &&
    (!agreement.signed || !hasAgreementFile || persona === 'agent');

  const rejectedIds = new Set(rejected.map((d) => d.id));
  const sections = categoryOrder(persona)
    .map((category) => ({
      category,
      documents: sorted.filter(
        (doc) =>
          !rejectedIds.has(doc.id) &&
          documentCategory(documentTypeName(doc), persona) === category
      ),
    }))
    .filter(
      (section) =>
        section.documents.length > 0 ||
        (section.category === 'agreements' &&
          virtualAgreement &&
          !agreementNeedsSigning)
    );

  return {
    sorted,
    rejected,
    missingIdentity,
    agreementNeedsSigning,
    virtualAgreement,
    sections,
  };
}

export function uploadableDocumentTypes<T extends { name: string }>(
  types: T[],
  persona: DocumentPersona
): T[] {
  const order = categoryOrder(persona);
  return types
    .filter((type) => !isGeneratedDocument(type.name))
    .filter((type) => {
      const category = documentCategory(type.name, persona);
      if (category === 'business') return persona === 'business';
      if (category === 'vehicle') return persona !== 'client';
      return true;
    })
    .sort(
      (a, b) =>
        order.indexOf(documentCategory(a.name, persona)) -
        order.indexOf(documentCategory(b.name, persona))
    );
}

export function formatDocumentDate(
  value: string | null | undefined,
  language: string | undefined
): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(
    language?.startsWith('en') ? 'en-CA' : 'fr-FR',
    {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }
  );
}

export function normalizeDocumentSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function matchesDocumentSearch(
  search: string,
  values: Array<string | null | undefined>
): boolean {
  const needle = normalizeDocumentSearch(search);
  if (!needle) return true;
  return values.some(
    (value) => !!value && normalizeDocumentSearch(value).includes(needle)
  );
}

/** Translate the standard English notes written by the PDF generator. */
export function documentOrderReference(
  doc: DocumentLike
): { kind: 'receipt' | 'statement'; order: string } | null {
  if (documentTypeName(doc) !== 'order_receipt') return null;
  const note = doc.note?.trim() ?? '';
  const receipt = note.match(/^Receipt for order (.+)$/);
  if (receipt) return { kind: 'receipt', order: receipt[1] };
  const statement = note.match(/^Statement for order (.+)$/);
  if (statement) return { kind: 'statement', order: statement[1] };
  return null;
}

export function businessNeedsIdentity(
  status:
    | {
        is_verified: boolean;
        paymentRail?: string;
        steps?: { identity?: { status: string } };
      }
    | null
    | undefined
): boolean {
  if (!status || status.is_verified || status.paymentRail === 'stripe')
    return false;
  const identity = status.steps?.identity?.status;
  return !!identity && identity !== 'approved' && identity !== 'pending';
}

export function businessAgreement(
  status:
    | {
        steps?: {
          agreement?: {
            complete: boolean;
            acceptedAt?: string | null;
            status?: string | null;
          };
        };
        contract?: {
          complete: boolean;
          acceptedAt: string | null;
          status: string | null;
        };
      }
    | null
    | undefined
): AgreementLike | null {
  if (!status) return null;
  const agreement = status.steps?.agreement;
  if (!agreement && !status.contract) return null;
  const signed = !!(agreement?.complete || status.contract?.complete);
  return {
    signed,
    date: status.contract?.acceptedAt ?? agreement?.acceptedAt ?? null,
    status: status.contract?.status ?? agreement?.status ?? null,
  };
}
