import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  buildDocumentLibrary,
  canDeleteDocument,
  canEditDocumentNote,
  canReplaceDocument,
  documentCategory,
  documentStatus,
  matchesDocumentSearch,
  rejectionReason,
  uploadableDocumentTypes,
  type DocumentLike,
} from './documentLibrary';

function doc(
  id: string,
  type: string,
  overrides: Partial<DocumentLike> = {}
): DocumentLike {
  return {
    id,
    file_name: id + '.pdf',
    file_size: 100,
    created_at: '2026-12-01T10:00:00Z',
    is_approved: true,
    document_type: { id: 1, name: type, description: type },
    ...overrides,
  };
}

describe('document library', () => {
  it('groups known and unknown documents for each persona', () => {
    expect(documentCategory('passport', 'client')).toBe('identity');
    expect(documentCategory('company_registration', 'business')).toBe(
      'business'
    );
    expect(documentCategory('vehicle_registration', 'agent')).toBe('vehicle');
    expect(documentCategory('export_invoice', 'business')).toBe('receipts');
    expect(documentCategory('rendasua_contract_agreement', 'business')).toBe(
      'agreements'
    );
    expect(documentCategory('future_type', 'client')).toBe('other');
    const docs = [doc('a', 'id_card'), doc('b', 'order_receipt')];
    const lib = buildDocumentLibrary({
      documents: docs,
      persona: 'client',
      identityRequired: false,
    });
    expect(lib.sections.map((s) => s.category)).toEqual([
      'receipts',
      'identity',
    ]);
  });

  it('distinguishes rejections from personal notes', () => {
    const rejected = doc('a', 'id_card', {
      is_approved: false,
      note: '[REJECTED] Photo floue',
    });
    expect(documentStatus(rejected)).toBe('rejected');
    expect(rejectionReason(rejected)).toBe('Photo floue');
    expect(
      documentStatus(
        doc('b', 'bank_statements', { is_approved: false, note: 'Décembre' })
      )
    ).toBe('pending');
    expect(
      documentStatus(doc('c', 'order_receipt', { note: 'Receipt for order 1' }))
    ).toBe('available');
    expect(documentStatus(doc('d', 'rendasua_contract_agreement'))).toBe(
      'signed'
    );
  });

  it('puts missing and rejected required documents first and clears them after resubmission', () => {
    const missing = buildDocumentLibrary({
      documents: [],
      persona: 'agent',
      identityRequired: true,
      agreement: { signed: false },
    });
    expect(missing.missingIdentity).toBe(true);
    expect(missing.agreementNeedsSigning).toBe(true);

    const rejected = doc('a', 'id_card', {
      is_approved: false,
      note: '[REJECTED] Flou',
    });
    const lib = buildDocumentLibrary({
      documents: [rejected],
      persona: 'agent',
      identityRequired: true,
    });
    expect(lib.rejected.map((d) => d.id)).toEqual(['a']);
    expect(lib.sections).toEqual([]);

    const replacement = doc('b', 'passport', {
      is_approved: false,
      created_at: '2026-12-02T10:00:00Z',
    });
    const after = buildDocumentLibrary({
      documents: [replacement, rejected],
      persona: 'agent',
      identityRequired: true,
    });
    expect(after.rejected).toEqual([]);
    expect(after.missingIdentity).toBe(false);
  });

  it('does not claim documents are missing when loading failed', () => {
    const lib = buildDocumentLibrary({
      documents: [],
      persona: 'agent',
      identityRequired: true,
      agreement: { signed: false },
      loadFailed: true,
    });
    expect(lib.missingIdentity).toBe(false);
    expect(lib.agreementNeedsSigning).toBe(false);
  });

  it('only allows changes to owned personal documents', () => {
    const own = doc('a', 'id_card', { user_id: 'u1' });
    const other = doc('b', 'passport', { user_id: 'u2' });
    const receipt = doc('c', 'order_receipt', { user_id: 'u1' });
    const duplicate = doc('d', 'id_card', {
      user_id: 'u1',
      file_name: own.file_name,
    });
    expect(canDeleteDocument(own, [own], 'u1')).toBe(true);
    expect(canDeleteDocument(other, [other], 'u1')).toBe(false);
    expect(canReplaceDocument(other, 'u1')).toBe(false);
    expect(canDeleteDocument(receipt, [receipt], 'u1')).toBe(false);
    expect(canReplaceDocument(receipt, 'u1')).toBe(false);
    expect(canEditDocumentNote(own, 'u1')).toBe(false);
    expect(canDeleteDocument(own, [own, duplicate], 'u1')).toBe(false);
  });

  it('offers uploads relevant to the persona and excludes generated documents', () => {
    const types = [
      'order_receipt',
      'company_registration',
      'vehicle_registration',
      'id_card',
      'other',
    ].map((name) => ({ name }));
    expect(uploadableDocumentTypes(types, 'client').map((t) => t.name)).toEqual(
      ['id_card', 'other']
    );
    expect(
      uploadableDocumentTypes(types, 'business').map((t) => t.name)
    ).toContain('company_registration');
    expect(
      uploadableDocumentTypes(types, 'agent').map((t) => t.name)
    ).toContain('vehicle_registration');
    expect(matchesDocumentSearch('identite', ['Carte d’identité'])).toBe(true);
  });
});


describe('document library parity', () => {
  it('uses the same categorization rules on web and mobile', () => {
    const web = readFileSync(resolve(__dirname, 'documentLibrary.ts'), 'utf8');
    const mobile = readFileSync(
      resolve(__dirname, '../../../mobile/src/utils/documentLibrary.ts'),
      'utf8'
    );
    expect(web).toBe(mobile);
  });
});
