import { screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { useBackgroundRemovalEnabled } from '@/hooks/useBackgroundRemovalEnabled';
import { ImageCleanupKindChips, ImageCleanupKindLegend } from './ImageCleanupKindChips';

jest.mock('@/hooks/useBackgroundRemovalEnabled', () => ({
  useBackgroundRemovalEnabled: jest.fn(),
}));

const enabled = useBackgroundRemovalEnabled as jest.Mock;

function ui() {
  return (
    <ThemeProvider>
      <ImageCleanupKindChips value={null} onChange={jest.fn()} />
      <ImageCleanupKindLegend />
    </ThemeProvider>
  );
}

describe('ImageCleanupKindChips background removal flag', () => {
  it('offers only AI cleanup, with a matching hint, while background removal is off', async () => {
    enabled.mockReturnValue(false);
    await renderWithProviders(ui());
    expect(screen.queryByText('Remove background')).toBeNull();
    expect(screen.getByText('AI cleanup')).toBeTruthy();
    expect(screen.queryByText(/Remove background/)).toBeNull();
    expect(screen.getByText(/Choose AI cleanup \(1 token\)/)).toBeTruthy();
  });

  it('offers both choices again when the flag is on', async () => {
    enabled.mockReturnValue(true);
    await renderWithProviders(ui());
    expect(screen.getByText('Remove background')).toBeTruthy();
    expect(screen.getByText('AI cleanup')).toBeTruthy();
  });
});
