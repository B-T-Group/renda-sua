import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import BusinessItemAiProposalPage from './BusinessItemAiProposalPage';

const mockNavigate = jest.fn();
const mockEnqueueSnackbar = jest.fn();
const mockFetchItemAiProposal = jest.fn();
const mockAcceptItemAiProposal = jest.fn();
const mockDeclineItemAiProposal = jest.fn();

jest.mock('react-router-dom', () => ({
  useParams: () => ({ itemId: 'item-1' }),
  useNavigate: () => mockNavigate,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (_key: string, fallback?: string, opts?: Record<string, unknown>) => {
      if (!fallback) return _key;
      if (!opts) return fallback;
      return Object.entries(opts).reduce(
        (acc, [k, v]) => acc.replace(`{{${k}}}`, String(v)),
        fallback
      );
    },
  }),
}));

jest.mock('notistack', () => ({
  useSnackbar: () => ({ enqueueSnackbar: mockEnqueueSnackbar }),
}));

jest.mock('../../hooks/useBusinessCatalogScope', () => ({
  useBusinessCatalogScope: () => ({ effectiveBusinessId: 'biz-1' }),
}));

jest.mock('../../hooks/useItems', () => ({
  useItems: () => ({
    fetchItemAiProposal: mockFetchItemAiProposal,
    acceptItemAiProposal: mockAcceptItemAiProposal,
    declineItemAiProposal: mockDeclineItemAiProposal,
  }),
}));

jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => ({
    profile: { business: { id: 'biz-1' } },
  }),
}));

jest.mock('../../hooks/useAiImageCleanup', () => ({
  useAiImageCleanup: () => ({
    getOpenForItem: jest.fn().mockResolvedValue({
      open: false,
      jobId: null,
      status: null,
      waiting_on_photo_review: false,
    }),
  }),
}));

jest.mock('../seo/SEOHead', () => () => null);
jest.mock('../common/LoadingPage', () => () => <div>Loading</div>);

describe('BusinessItemAiProposalPage (approved with non-blocking suggestions)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.sessionStorage.clear();
    mockFetchItemAiProposal.mockResolvedValue({
      item: {
        id: 'item-1',
        name: 'Nivea Lotion',
        description: 'Moisturizing lotion',
        price: 3000,
        currency: 'XAF',
        moderation_status: 'approved',
        item_images: [],
      },
      proposal: {
        id: 'rev-1',
        decision_reason: 'Optional title improvement',
        proposed_title: 'Nivea Body Lotion 400ml',
        proposed_description: null,
        price_review: { flagged: false, message: null, suggested_price: null },
      },
    });
    mockAcceptItemAiProposal.mockResolvedValue(true);
    mockDeclineItemAiProposal.mockResolvedValue(true);
  });

  it('shows Approved & live banner and lets the merchant accept optional suggestions', async () => {
    render(<BusinessItemAiProposalPage />);

    expect(
      await screen.findByTestId('proposal-approved-live-banner')
    ).toBeTruthy();

    const acceptBtn = screen.getByRole('button', {
      name: /Accept 1 suggestions/i,
    });
    fireEvent.click(acceptBtn);

    await waitFor(() => {
      expect(mockAcceptItemAiProposal).toHaveBeenCalledWith(
        'item-1',
        expect.objectContaining({
          applyTitle: true,
          title: 'Nivea Body Lotion 400ml',
          applyDescription: false,
        })
      );
    });
  });

  it('lets the merchant reject optional suggestions while keeping the item live', async () => {
    render(<BusinessItemAiProposalPage />);

    expect(
      await screen.findByTestId('proposal-approved-live-banner')
    ).toBeTruthy();

    const rejectBtn = screen.getByRole('button', {
      name: /Reject suggestions/i,
    });
    fireEvent.click(rejectBtn);

    await waitFor(() => {
      expect(mockDeclineItemAiProposal).toHaveBeenCalledWith('item-1');
    });
    expect(mockEnqueueSnackbar).toHaveBeenCalledWith(
      'Suggestions dismissed. Your item remains live.',
      { variant: 'success' }
    );
  });
});
