import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import { PaperProvider } from 'react-native-paper';
import { Platform, Pressable, Text, View } from 'react-native';
import i18n from '@/i18n';
import { paperTheme } from '@/theme/paperTheme';
import { ThemeProvider } from '../contexts/ThemeContext';
import { ConfirmActionDialog } from '../components/dialogs/ConfirmActionDialog';
import { ActionLoadingDialog } from '../components/feedback/ActionLoadingDialog';
import { launcherSuppressionCount } from '../components/assistant/launcher/launcherSignals';
import { useConfirmedActionTransition } from './useConfirmedActionTransition';

const mockDialog: { confirmVisible?: boolean; loadingVisible?: boolean; onClosed?: () => void } = {};

jest.mock('lottie-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { __esModule: true, default: (props: object) => React.createElement(View, props) };
});
jest.mock('../components/dialogs/ConfirmActionDialog', () => {
  const React = require('react');
  const actual = jest.requireActual('../components/dialogs/ConfirmActionDialog');
  return {
    ...actual,
    ConfirmActionDialog: (props: { visible: boolean; onClosed?: () => void }) => {
      mockDialog.confirmVisible = props.visible;
      mockDialog.onClosed = props.onClosed;
      return React.createElement(actual.ConfirmActionDialog, props);
    },
  };
});
jest.mock('../components/feedback/ActionLoadingDialog', () => {
  const React = require('react');
  const actual = jest.requireActual('../components/feedback/ActionLoadingDialog');
  return {
    ...actual,
    ActionLoadingDialog: (props: { visible: boolean }) => {
      mockDialog.loadingVisible = props.visible;
      return React.createElement(actual.ActionLoadingDialog, props);
    },
  };
});
jest.mock('expo-crypto', () => ({ digestStringAsync: jest.fn(), CryptoDigestAlgorithm: {} }));

function Harness({
  submit,
  fixedDelayMs,
}: {
  submit: () => Promise<void>;
  fixedDelayMs?: number;
}) {
  const [confirmOpen, setConfirmOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [taps, setTaps] = useState(0);
  const transition = useConfirmedActionTransition({ fixedDelayMs });
  const confirm = () =>
    transition.run(
      'order-1',
      () => setConfirmOpen(false),
      async () => {
        setLoading(true);
        try {
          await submit();
        } catch {
          // The screens display an error alert; the overlay must still close.
        } finally {
          setLoading(false);
        }
      }
    );
  return (
    <View>
      <Pressable testID="home-action" onPress={() => setTaps((n) => n + 1)}>
        <Text>Home taps {taps}</Text>
      </Pressable>
      <Text testID="pending">{transition.pendingOrderId ?? 'idle'}</Text>
      <ConfirmActionDialog
        visible={confirmOpen}
        title="Confirm out for delivery"
        message="Start delivery?"
        cancelLabel="Cancel"
        confirmLabel="Confirm"
        onDismiss={() => setConfirmOpen(false)}
        onClosed={transition.onClosed}
        onConfirm={() => void confirm()}
      />
      <ActionLoadingDialog visible={transition.pendingOrderId == null && loading} action="out_for_delivery" />
      <Pressable testID="repeat-confirm" onPress={() => void confirm()}>
        <Text>Repeat</Text>
      </Pressable>
    </View>
  );
}

function deferred() {
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const originalOS = Platform.OS;
function setOS(os: typeof Platform.OS) {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
}

beforeEach(() => {
  jest.useFakeTimers();
  setOS('ios');
});
afterEach(() => {
  jest.useRealTimers();
  setOS(originalOS);
});

async function setup(submit: () => Promise<void>, fixedDelayMs?: number) {
  return render(
    <ThemeProvider>
      <PaperProvider theme={paperTheme}>
        <I18nextProvider i18n={i18n}>
          <Harness submit={submit} fixedDelayMs={fixedDelayMs} />
        </I18nextProvider>
      </PaperProvider>
    </ThemeProvider>
  );
}

function visibleModals(_view?: Awaited<ReturnType<typeof setup>>) {
  return [mockDialog.confirmVisible, mockDialog.loadingVisible].filter(Boolean);
}

describe('agent confirmed action modal transition', () => {
  it('waits for the iOS confirmation to dismiss before presenting the loader, ignoring duplicate taps', async () => {
    const request = deferred();
    const submit = jest.fn(() => request.promise);
    const view = await setup(submit);

    let host = screen.getByText('Confirm out for delivery');
    while (host.parent && host.props.statusBarTranslucent === undefined) host = host.parent;
    const dismissNativeModal = host.props.onDismiss as (() => void) | undefined;
    expect(dismissNativeModal).toBe(mockDialog.onClosed);

    await fireEvent.press(screen.getByText('Confirm'));
    expect(submit).not.toHaveBeenCalled();
    expect(visibleModals(view)).toHaveLength(0);
    expect(screen.queryByText('Confirm out for delivery')).toBeNull();
    expect(screen.getByTestId('pending').props.children).toBe('order-1');

    await fireEvent.press(screen.getByTestId('repeat-confirm'));
    expect(submit).not.toHaveBeenCalled();

    await act(async () => {
      dismissNativeModal?.();
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(visibleModals(view)).toHaveLength(1);
    expect(mockDialog.loadingVisible).toBe(true);
    expect(launcherSuppressionCount()).toBe(1);

    await act(async () => {
      request.resolve();
      await request.promise;
    });
    expect(visibleModals(view)).toHaveLength(0);
    expect(screen.getByTestId('pending').props.children).toBe('idle');
    expect(launcherSuppressionCount()).toBe(0);

    await fireEvent.press(screen.getByTestId('home-action'));
    expect(screen.getByText('Home taps 1')).toBeTruthy();
    await view.unmount();
  });

  it('proceeds after the fallback delay if iOS never reports dismissal, and clears the loader on error', async () => {
    const request = deferred();
    const submit = jest.fn(() => request.promise);
    const view = await setup(submit);
    await fireEvent.press(screen.getByText('Confirm'));
    await act(async () => {
      jest.advanceTimersByTime(699);
    });
    expect(submit).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(visibleModals(view)).toHaveLength(1);
    await act(async () => {
      request.reject(new Error('failed'));
      await request.promise.catch(() => undefined);
    });
    expect(visibleModals(view)).toHaveLength(0);
    expect(launcherSuppressionCount()).toBe(0);
    await view.unmount();
  });

  it('waits for the Paper detail dialog animation', async () => {
    const submit = jest.fn(async () => undefined);
    const view = await setup(submit, 300);
    await fireEvent.press(screen.getByText('Confirm'));
    await act(async () => {
      jest.advanceTimersByTime(299);
    });
    expect(submit).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(visibleModals(view)).toHaveLength(0);
    await view.unmount();
  });

  it('runs immediately on Android and does not submit a cancelled confirmation', async () => {
    setOS('android');
    const submit = jest.fn(async () => undefined);
    const first = await setup(submit);
    await fireEvent.press(screen.getByText('Cancel'));
    expect(submit).not.toHaveBeenCalled();
    await first.unmount();

    const second = await setup(submit);
    await fireEvent.press(screen.getByText('Confirm'));
    expect(submit).toHaveBeenCalledTimes(1);
    expect(visibleModals(second)).toHaveLength(0);
    await second.unmount();
  });
});
