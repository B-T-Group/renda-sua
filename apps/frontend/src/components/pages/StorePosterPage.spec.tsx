import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import StorePosterPage from './StorePosterPage';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, d?: unknown, o?: Record<string, unknown>) => {
      const s = typeof d === 'string' ? d : key;
      return o ? s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(o[k])) : s;
    },
  }),
}));
jest.mock('../../contexts/SessionAuthContext', () => ({
  useSessionAuth: () => ({ isAuthenticated: false }),
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => ({ profile: null }),
}));
jest.mock('../../hooks/useCatalogStores', () => ({
  useCatalogStore: () => ({
    loading: false,
    error: null,
    store: { business_location_id: 'loc-1', name: 'Morrey Market' },
  }),
}));
jest.mock('../seo/SEOHead', () => ({ __esModule: true, default: () => null }));
jest.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value, marginSize, ...props }: { value: string; marginSize?: number }) => (
    <svg data-value={value} data-margin={marginSize} data-testid={(props as Record<string, string>)['data-testid']} />
  ),
}));

function renderPoster(query = '') {
  return render(
    <MemoryRouter initialEntries={['/store-poster/loc-1' + query]}>
      <Routes>
        <Route path="/store-poster/:locationId" element={<StorePosterPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('StorePosterPage', () => {
  it('shows a simplified poster while the QR still opens the store', () => {
    renderPoster();
    expect(screen.getByText('Morrey Market')).toBeTruthy();
    expect(screen.getByText('Open your phone’s camera and point it at the code.')).toBeTruthy();
    expect(screen.queryByText('Scan the code')).toBeNull();
    expect(screen.queryByText('Pick what you want')).toBeNull();
    expect(screen.queryByText('Get it delivered or collect it')).toBeNull();
    expect(screen.queryByTestId('store-poster-label')).toBeNull();
    expect(screen.getByTestId('store-poster-url').textContent).toBe('https://www.rendasua.com');
    expect(screen.getByTestId('store-poster-qr').getAttribute('data-value')).toBe(
      window.location.origin + '/store/loc-1'
    );
    expect(screen.getByTestId('store-poster-qr').getAttribute('data-margin')).toBe('4');
  });

  it('prints an optional trimmed label and removes it when cleared', () => {
    renderPoster();
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    const input = screen.getByTestId('store-poster-label-input') as HTMLInputElement;
    expect(input.maxLength).toBe(15);
    expect(input.required).toBe(false);

    fireEvent.change(input, { target: { value: '  Table 4  ' } });
    expect(screen.getByTestId('store-poster-label').textContent).toBe('Table 4');
    expect(screen.getByTestId('store-poster-qr').getAttribute('data-value')).toBe(
      window.location.origin + '/store/loc-1'
    );

    fireEvent.click(screen.getByTestId('store-poster-print'));
    expect(print).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: '   ' } });
    expect(screen.queryByTestId('store-poster-label')).toBeNull();
    fireEvent.change(input, { target: { value: 'Counter 1' } });
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.queryByTestId('store-poster-label')).toBeNull();
    print.mockRestore();
  });

  it('limits labels to 15 characters, including labels passed by the mobile app', () => {
    const first = renderPoster('?label=' + encodeURIComponent('  1234567890123456789  '));
    expect(screen.getByTestId('store-poster-label').textContent).toBe('123456789012345');
    expect((screen.getByTestId('store-poster-label-input') as HTMLInputElement).value).toBe('123456789012345');
    first.unmount();

    renderPoster();
    fireEvent.change(screen.getByTestId('store-poster-label-input'), {
      target: { value: 'abcdefghijklmnop' },
    });
    expect(screen.getByTestId('store-poster-label').textContent).toBe('abcdefghijklmno');
  });

  it('renders a label from the mobile app as plain text', () => {
    const { container } = renderPoster('?label=' + encodeURIComponent('<b>Table & 1</b>'));
    expect(container.querySelector('[data-testid="store-poster-label"] b')).toBeNull();
    expect(screen.getByTestId('store-poster-label').textContent).toBe('<b>Table & 1</b'.slice(0, 15));
  });
});
