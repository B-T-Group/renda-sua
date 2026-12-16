import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { BusinessFocusChoice } from './BusinessFocusChoice';
import type { BusinessFocus } from '@/types/businessFocus';

function ui(initial: BusinessFocus | null, onContinue = jest.fn()) {
  return (
    <ThemeProvider>
      <BusinessFocusChoice initial={initial} saving={false} error={null} onContinue={onContinue} />
    </ThemeProvider>
  );
}

const checked = (id: BusinessFocus) =>
  screen.getByTestId(`business-focus-choice-${id}`).props.accessibilityState.checked;

describe('BusinessFocusChoice pre-selection', () => {
  it('pre-selects the given focus', async () => {
    await renderWithProviders(ui('rent_items'));
    expect([checked('sell_items'), checked('rent_items'), checked('both')]).toEqual([false, true, false]);
  });

  it('follows the pre-selection when it changes after the catalog counts load', async () => {
    const view = await renderWithProviders(ui('sell_items'));
    expect(checked('sell_items')).toBe(true);
    // Aggregates arrive: the business has items and rentals, so Both is pre-selected.
    await view.rerender(ui('both'));
    expect([checked('sell_items'), checked('both')]).toEqual([false, true]);
  });

  it('keeps what the user tapped when the pre-selection changes later', async () => {
    const onContinue = jest.fn();
    const view = await renderWithProviders(ui('sell_items', onContinue));
    await fireEvent.press(screen.getByTestId('business-focus-choice-rent_items'));
    await view.rerender(ui('both', onContinue));
    expect([checked('rent_items'), checked('both')]).toEqual([true, false]);
    await fireEvent.press(screen.getByTestId('business-focus-choice-continue'));
    expect(onContinue).toHaveBeenCalledWith('rent_items');
  });

  it('disables Continue until something is picked', async () => {
    await renderWithProviders(ui(null));
    const cta = screen.getByTestId('business-focus-choice-continue');
    expect(cta.props.accessibilityState?.disabled ?? cta.props.disabled).toBe(true);
  });
});
