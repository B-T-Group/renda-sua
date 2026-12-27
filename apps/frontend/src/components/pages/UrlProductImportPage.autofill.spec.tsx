import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import React from 'react';
import UrlProductImportPage from './UrlProductImportPage';

const mockApi = {
  enrichUrlImport: jest.fn(),
  getUrlImportCreateStatus: jest.fn(),
  getUrlImportSession: jest.fn(),
  startUrlImportCreate: jest.fn(),
  startUrlImportScan: jest.fn(),
};
const mockClient = {};
const mockLocations: unknown[] = [];
const mockSearchParams = new URLSearchParams();

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) =>
      typeof fallback === 'string' ? fallback : key,
    i18n: { language: 'fr-CA' },
  }),
}));
jest.mock('react-router-dom', () => ({
  Navigate: () => null,
  useNavigate: () => jest.fn(),
  useSearchParams: () => [mockSearchParams],
}));
jest.mock('../../hooks/useBusinessCatalogScope', () => ({
  useBusinessCatalogScope: () => ({ effectiveBusinessId: 'b1' }),
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => ({ profile: { business: { id: 'b1' } } }),
}));
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => mockClient,
}));
jest.mock('../../hooks/useBusinessLocations', () => ({
  useBusinessLocations: () => ({ locations: mockLocations, loading: false }),
}));
jest.mock('../../hooks/useSellerCommissionRate', () => ({
  useSellerCommissionRate: () => 7,
}));
jest.mock('../../services/urlImportApi', () => ({
  enrichUrlImport: (...args: unknown[]) => mockApi.enrichUrlImport(...args),
  getUrlImportCreateStatus: (...args: unknown[]) =>
    mockApi.getUrlImportCreateStatus(...args),
  getUrlImportSession: (...args: unknown[]) =>
    mockApi.getUrlImportSession(...args),
  startUrlImportCreate: (...args: unknown[]) =>
    mockApi.startUrlImportCreate(...args),
  startUrlImportScan: (...args: unknown[]) =>
    mockApi.startUrlImportScan(...args),
}));
jest.mock('../seo/SEOHead', () => ({ __esModule: true, default: () => null }));
jest.mock('../business/url-import/AddItemMethodChooser', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../business/url-import/UrlImportPasteStep', () => ({
  __esModule: true,
  default: (props: {
    onUrlChange: (url: string) => void;
    onScan: () => void;
  }) => (
    <div>
      <input
        data-testid="url"
        onChange={(e) => props.onUrlChange(e.target.value)}
      />
      <button onClick={props.onScan}>scan</button>
    </div>
  ),
}));
jest.mock('../business/url-import/UrlImportSelectStep', () => ({
  __esModule: true,
  default: (props: {
    onContinue: () => void;
    enriching?: boolean;
    onToggleCandidate: (id: string) => void;
  }) => (
    <div>
      {props.enriching && <span>enriching</span>}
      <button onClick={() => props.onToggleCandidate('c2')}>deselect</button>
      <button onClick={props.onContinue}>continue</button>
    </div>
  ),
}));
jest.mock('../business/url-import/UrlImportCreateReviewStep', () => ({
  __esModule: true,
  default: (props: {
    selectedCandidates: unknown[];
    enrichmentFallback?: boolean;
  }) => (
    <div data-testid="review">
      {JSON.stringify({
        candidates: props.selectedCandidates,
        fallback: props.enrichmentFallback,
      })}
    </div>
  ),
}));

const session = {
  sessionId: 's1',
  status: 'ready',
  candidates: [
    {
      candidateId: 'c1',
      name: 'Bag',
      description: 'Bag',
      selectedByDefault: true,
      duplicateStatus: 'none',
    },
    {
      candidateId: 'c2',
      name: 'Shoes',
      description: 'Shoes',
      selectedByDefault: true,
      duplicateStatus: 'none',
    },
  ],
};

async function openSelection() {
  render(<UrlProductImportPage />);
  fireEvent.change(screen.getByTestId('url'), {
    target: { value: 'https://example.com/products' },
  });
  fireEvent.click(screen.getByText('scan'));
  await screen.findByText('continue');
  fireEvent.click(screen.getByText('deselect'));
}

describe('web URL import autofill', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockApi.startUrlImportScan.mockResolvedValue({ sessionId: 's1' });
    mockApi.getUrlImportSession.mockResolvedValue(session);
    mockApi.startUrlImportCreate.mockResolvedValue({ sessionId: 's1' });
    mockApi.getUrlImportCreateStatus.mockResolvedValue({
      sessionId: 's1',
      createStatus: 'completed',
      createResults: [],
    });
  });

  it('enriches only selected products before creating drafts and prevents duplicate requests', async () => {
    let resolve!: (value: unknown) => void;
    mockApi.enrichUrlImport.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      })
    );
    await openSelection();
    fireEvent.click(screen.getByText('continue'));
    fireEvent.click(screen.getByText('continue'));

    expect(screen.getByText('enriching')).toBeTruthy();
    expect(mockApi.enrichUrlImport).toHaveBeenCalledTimes(1);
    expect(mockApi.enrichUrlImport).toHaveBeenCalledWith(
      mockClient,
      session,
      ['c1'],
      'fr',
      'b1'
    );
    expect(mockApi.startUrlImportCreate).not.toHaveBeenCalled();

    await act(async () => {
      resolve({
        ...session,
        candidates: [
          {
            ...session.candidates[0],
            dimensions: '30 × 20 × 10 cm',
            enrichment: { status: 'enriched', language: 'fr' },
          },
          session.candidates[1],
        ],
      });
    });

    const review = JSON.parse(
      (await screen.findByTestId('review')).textContent || '{}'
    );
    expect(review.candidates[0].dimensions).toBe('30 × 20 × 10 cm');
    expect(review.fallback).toBe(false);
    expect(mockApi.startUrlImportCreate).toHaveBeenCalledTimes(1);
    expect(mockApi.startUrlImportCreate.mock.calls[0][2].candidateIds).toEqual([
      'c1',
    ]);
  });

  it('continues to review with scraped values when autofill fails', async () => {
    mockApi.enrichUrlImport.mockRejectedValue(new Error('timeout'));
    await openSelection();
    fireEvent.click(screen.getByText('continue'));

    await waitFor(() => expect(screen.getByTestId('review')).toBeTruthy());
    const review = JSON.parse(screen.getByTestId('review').textContent || '{}');
    expect(review.candidates[0].description).toBe('Bag');
    expect(review.fallback).toBe(true);
    expect(mockApi.startUrlImportCreate).toHaveBeenCalledTimes(1);
  });
});
