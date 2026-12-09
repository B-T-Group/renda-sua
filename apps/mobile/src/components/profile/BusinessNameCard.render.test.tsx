import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { businessApi } from '@/services/businessApi';
import { BusinessNameCard } from './BusinessNameCard';

jest.mock('@/services/businessApi', () => ({
  businessApi: { name: { update: jest.fn() } },
}));

const update = businessApi.name.update as jest.Mock;

async function renderCard(onSaved = jest.fn()) {
  await renderWithProviders(
    <ThemeProvider>
      <BusinessNameCard name="Acme Store" onSaved={onSaved} />
    </ThemeProvider>
  );
  return onSaved;
}

async function openEditor() {
  await fireEvent.press(screen.getByText('Edit'));
}

describe('BusinessNameCard', () => {
  beforeEach(() => update.mockReset());

  it('shows the current name with an Edit button', async () => {
    await renderCard();
    expect(screen.getByTestId('business-name-value').props.children).toBe('Acme Store');
    expect(screen.getByText('Edit')).toBeTruthy();
  });

  it('saves the trimmed name, reloads the profile and closes the editor', async () => {
    update.mockResolvedValue({ success: true, business: { id: 'b1', name: 'New Name' } });
    const onSaved = await renderCard();
    await openEditor();
    await fireEvent.changeText(screen.getByTestId('business-name-input'), '  New Name ');
    await fireEvent.press(screen.getByText('Save'));
    await waitFor(() => expect(update).toHaveBeenCalledWith('New Name'));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByTestId('business-name-input')).toBeNull());
  });

  it('does not call the server for a name that is too short', async () => {
    await renderCard();
    await openEditor();
    await fireEvent.changeText(screen.getByTestId('business-name-input'), 'A');
    await fireEvent.press(screen.getByText('Save'));
    expect(screen.getByText('The name needs at least 2 characters.')).toBeTruthy();
    expect(update).not.toHaveBeenCalled();
  });

  it('does not call the server when the name did not change', async () => {
    await renderCard();
    await openEditor();
    await fireEvent.changeText(screen.getByTestId('business-name-input'), ' Acme Store ');
    await fireEvent.press(screen.getByText('Save'));
    expect(update).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('business-name-input')).toBeNull());
  });

  it('keeps the editor open and says so when saving fails', async () => {
    update.mockRejectedValue(new Error('API 500'));
    const onSaved = await renderCard();
    await openEditor();
    await fireEvent.changeText(screen.getByTestId('business-name-input'), 'New Name');
    await fireEvent.press(screen.getByText('Save'));
    await waitFor(() =>
      expect(screen.getByText('Could not save the name. Please try again.')).toBeTruthy()
    );
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByTestId('business-name-input')).toBeTruthy();
  });
});
