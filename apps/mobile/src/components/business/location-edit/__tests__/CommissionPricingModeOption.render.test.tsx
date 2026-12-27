import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import { CommissionPricingModeOption } from '../CommissionPricingModeOption';

jest.mock('../../../../hooks/business/useSellerCommissionRate', () => ({
  useSellerCommissionRate: () => 7,
}));

function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

describe('CommissionPricingModeOption', () => {
  it('shows read-only badge and hides radios for delegates/managers', async () => {
    await wrap(
      <CommissionPricingModeOption
        mode="included_in_price"
        canEdit={false}
        saving={false}
        currency="XAF"
        onSave={jest.fn()}
      />
    );
    expect(screen.getByTestId('commission-pricing-mode-readonly')).toBeTruthy();
    expect(screen.queryByTestId('commission-mode-added')).toBeNull();
    expect(screen.queryByTestId('commission-mode-included')).toBeNull();
  });

  it('requires confirmation before switching modes and calls onSave on confirm', async () => {
    const onSave = jest.fn(async () => undefined);
    await wrap(
      <CommissionPricingModeOption
        mode="added_to_price"
        canEdit={true}
        saving={false}
        currency="XAF"
        onSave={onSave}
      />
    );

    expect(screen.queryByTestId('commission-mode-save')).toBeNull();
    fireEvent.press(screen.getByTestId('commission-mode-included'));
    const saveBtn = await screen.findByTestId('commission-mode-save');
    expect(saveBtn).toBeTruthy();

    fireEvent.press(saveBtn);
    expect(onSave).not.toHaveBeenCalled();

    const confirmBtn = await screen.findByText('Switch model');
    fireEvent.press(confirmBtn);

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith('included_in_price');
    });
  });
});
