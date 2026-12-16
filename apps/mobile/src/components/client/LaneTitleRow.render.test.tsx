import React from 'react';
import { StyleSheet } from 'react-native';
import { cleanup, fireEvent } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { CatalogShortcutButton } from '../browse/CatalogShortcutButton';
import { LANE_TITLE_SIDE_WIDTH, LaneTitleRow } from './LaneTitleRow';

afterEach(cleanup);

function renderRow(node: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{node}</ThemeProvider>);
}

describe('LaneTitleRow', () => {
  it('reserves the same width on both sides so the title stays centered', async () => {
    const view = await renderRow(
      <LaneTitleRow
        title="Exports"
        shortcut={
          <CatalogShortcutButton icon="airplane" label="My exports" onPress={jest.fn()} testID="s" />
        }
      />
    );
    const left = StyleSheet.flatten(view.getByTestId('lane-title-row-left').props.style);
    const right = StyleSheet.flatten(view.getByTestId('lane-title-row-shortcut-slot').props.style);
    expect(left.width).toBe(LANE_TITLE_SIDE_WIDTH);
    expect(right.width).toBe(LANE_TITLE_SIDE_WIDTH);
  });

  it('keeps the same slots and height when a lane has no shortcut or left control', async () => {
    const view = await renderRow(<LaneTitleRow title="Shop" />);
    const row = StyleSheet.flatten(view.getByTestId('lane-title-row').props.style);
    expect(row.minHeight).toBe(44);
    expect(view.getByTestId('lane-title-row-left')).toBeTruthy();
    expect(view.getByTestId('lane-title-row-shortcut-slot')).toBeTruthy();
  });

  it('shrinks one-line titles instead of colliding with the shortcut', async () => {
    const view = await renderRow(<LaneTitleRow title="Une très longue rubrique" />);
    const title = view.getByTestId('lane-title-row-title');
    expect(title.props.numberOfLines).toBe(1);
    expect(title.props.adjustsFontSizeToFit).toBe(true);
    expect(title.props.accessibilityRole).toBe('header');
  });

  it('gives the shortcut a 44pt tap target and an accessibility label', async () => {
    const onPress = jest.fn();
    const view = await renderRow(
      <LaneTitleRow
        title="Food"
        shortcut={
          <CatalogShortcutButton
            icon="clipboard-text-outline"
            label="My orders"
            onPress={onPress}
            testID="catalog-my-orders"
          />
        }
      />
    );
    const button = view.getByLabelText('My orders');
    const hit = StyleSheet.flatten(button.props.style);
    expect(hit.minWidth).toBeGreaterThanOrEqual(44);
    expect(hit.minHeight).toBeGreaterThanOrEqual(44);
    fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
