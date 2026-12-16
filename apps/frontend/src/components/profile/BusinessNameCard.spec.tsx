import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BusinessNameCard } from './BusinessNameCard';

// Stable `t`, like the real i18next instance.
const mockT = (key: string, defaultValue?: string) =>
  typeof defaultValue === 'string' ? defaultValue : key;
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockT }),
}));

function setup(onRename = jest.fn().mockResolvedValue(undefined)) {
  render(<BusinessNameCard name="Acme Store" onRename={onRename} />);
  return onRename;
}

function openEditor() {
  fireEvent.click(screen.getByRole('button', { name: 'common.edit' }));
}

function type(value: string) {
  fireEvent.change(screen.getByLabelText('Business name'), { target: { value } });
}

describe('BusinessNameCard', () => {
  it('shows the current name with an Edit button', () => {
    setup();
    expect(screen.getByTestId('business-name-value').textContent).toBe('Acme Store');
    expect(screen.getByRole('button', { name: 'common.edit' })).toBeTruthy();
  });

  it('saves the trimmed name and closes the editor', async () => {
    const onRename = setup();
    openEditor();
    type('  New Name ');
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    await waitFor(() => expect(onRename).toHaveBeenCalledWith('New Name'));
    await waitFor(() => expect(screen.queryByLabelText('Business name')).toBeNull());
  });

  it('does not save a name that is too short', () => {
    const onRename = setup();
    openEditor();
    type('A');
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    expect(screen.getByText('The name needs at least 2 characters.')).toBeTruthy();
    expect(onRename).not.toHaveBeenCalled();
  });

  it('does not save when the name did not change', async () => {
    const onRename = setup();
    openEditor();
    type(' Acme Store ');
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    expect(onRename).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByLabelText('Business name')).toBeNull());
  });

  it('keeps the editor open and says so when saving fails', async () => {
    const onRename = setup(jest.fn().mockRejectedValue(new Error('boom')));
    openEditor();
    type('New Name');
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    await waitFor(() =>
      expect(screen.getByText('Could not save the name. Please try again.')).toBeTruthy()
    );
    expect(onRename).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Business name')).toBeTruthy();
  });
});
