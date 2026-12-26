/**
 * "Confirm mobile money number" prompt shown before accepting an order:
 * long FR labels must stack full width instead of pushing "Annuler" off the edge.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import { PaperProvider } from 'react-native-paper';
import i18n from '@/i18n';
import { paperTheme } from '@/theme/paperTheme';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import { ConfirmActionDialog } from '../ConfirmActionDialog';

let view: Awaited<ReturnType<typeof render>>;

async function renderDialog(actionsLayout?: 'row' | 'stacked') {
  view = await render(
    <ThemeProvider>
      <PaperProvider theme={paperTheme}>
        <I18nextProvider i18n={i18n}>
          <ConfirmActionDialog
            visible
            title="Confirmer le numéro Mobile Money"
            message="Confirmez que votre numéro Mobile Money peut recevoir des paiements avant d’accepter cette commande."
            cancelLabel="Annuler"
            confirmLabel="Confirmer le numéro Mobile Money"
            actionsLayout={actionsLayout}
            onDismiss={jest.fn()}
            onConfirm={jest.fn()}
          />
        </I18nextProvider>
      </PaperProvider>
    </ThemeProvider>
  );
}

describe('ConfirmActionDialog', () => {
  it('stacks the buttons vertically when actionsLayout is stacked', async () => {
    await renderDialog('stacked');
    expect(view.getByText('Annuler')).toBeTruthy();
    expect(view.getByTestId('confirm-dialog-actions-stacked')).toBeTruthy();
    expect(view.queryByTestId('confirm-dialog-actions-row')).toBeNull();
    expect(view.getAllByText('Confirmer le numéro Mobile Money')).toHaveLength(2);
  });

  it('keeps the side-by-side row by default', async () => {
    await renderDialog();
    expect(view.getByTestId('confirm-dialog-actions-row')).toBeTruthy();
    expect(view.queryByTestId('confirm-dialog-actions-stacked')).toBeNull();
  });

  it('shows the French body copy for the Mobile Money prompt', async () => {
    await renderDialog('stacked');
    expect(
      view.getByText(
        'Confirmez que votre numéro Mobile Money peut recevoir des paiements avant d’accepter cette commande.'
      )
    ).toBeTruthy();
  });
});
