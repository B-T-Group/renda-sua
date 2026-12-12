/** The small green "ready" note that replaced the gold slide banner above the order card. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';
import { paperTheme } from '@/theme/paperTheme';
import { ThemeProvider } from '../../contexts/ThemeContext';
import { lightColors } from '../../theme/colors';
import { CompleteOrderReadyNote } from './CompleteOrderReadyNote';

async function show(message: string) {
  return render(
    <ThemeProvider>
      <PaperProvider theme={paperTheme}>
        <CompleteOrderReadyNote message={message} />
      </PaperProvider>
    </ThemeProvider>
  );
}

it('shows the ready message in English and French', async () => {
  expect((await show('Your order is ready to collect')).getByText('Your order is ready to collect')).toBeTruthy();
  expect(
    (await show('Votre commande est prête à récupérer')).getByText('Votre commande est prête à récupérer')
  ).toBeTruthy();
});

it('is a calm green note, not the gold slide banner', async () => {
  const screen = await show('Your order is ready to collect');
  const text = screen.getByText('Your order is ready to collect');
  const style = (StyleSheet.flatten(text.parent!.props.style as never) ?? {}) as Record<string, unknown>;
  expect(style.backgroundColor).toBe(lightColors.cta.soft);
  expect(style.backgroundColor).not.toBe(lightColors.accent.tint);
});

it('reads the message to screen readers', async () => {
  const screen = await show('Your order is ready to collect');
  expect(screen.getByLabelText('Your order is ready to collect')).toBeTruthy();
});
