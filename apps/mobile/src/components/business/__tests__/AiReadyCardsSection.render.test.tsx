import React from 'react';
import { Image } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import { AiReadyCardsSection } from '../AiReadyCardsSection';
import type { AiReadyCard } from '../../../utils/aiReady/aiReadyCards';

const cleanup: AiReadyCard = {
  type: 'cleanup',
  id: 'r1',
  jobId: 'job-1',
  itemName: 'Red sneakers',
  cleanedUrl: 'https://img/c1.jpg',
  originalUrl: 'https://img/o1.jpg',
  at: 2,
};
const reel: AiReadyCard = {
  type: 'reel',
  id: 'reel-1',
  title: 'Red sneakers',
  thumbnailUrl: 'https://v/1.jpg',
  at: 1,
};

async function renderSection(
  cards: AiReadyCard[],
  extra: Record<string, unknown> = {}
) {
  const handlers = {
    onOpen: jest.fn(),
    onPrimary: jest.fn(),
    onSecondary: jest.fn(),
  };
  await renderWithProviders(
    <ThemeProvider>
      <AiReadyCardsSection
        cards={cards}
        busyId={null}
        failedId={null}
        done={{}}
        {...handlers}
        {...extra}
      />
    </ThemeProvider>
  );
  // Give the section a width, as the dashboard layout does.
  if (cards.length > 0) {
    await fireEvent(screen.getByTestId('ai-ready-section'), 'layout', {
      nativeEvent: { layout: { width: 360, height: 400 } },
    });
  }
  return handlers;
}

describe('AiReadyCardsSection', () => {
  beforeEach(() => {
    jest.spyOn(Image, 'getSize').mockImplementation(((uri: string, success?: (w: number, h: number) => void) => {
      success?.(320, 240);
    }) as typeof Image.getSize);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders nothing without cards', async () => {
    await renderSection([]);
    expect(screen.queryByTestId('ai-ready-section')).toBeNull();
  });

  it('shows a cleanup card with Accept and Keep original that call back with the card', async () => {
    const h = await renderSection([cleanup]);
    expect(screen.getByText('Your photo just got a glow-up')).toBeTruthy();
    await fireEvent.press(screen.getByText('Accept'));
    expect(h.onPrimary).toHaveBeenCalledWith(cleanup);
    await fireEvent.press(screen.getByText('Keep original'));
    expect(h.onSecondary).toHaveBeenCalledWith(cleanup);
    await fireEvent.press(screen.getByText('Your photo just got a glow-up'));
    expect(h.onOpen).toHaveBeenCalledWith(cleanup);
  });

  it('shows a reel card with Keep live and Hide', async () => {
    const h = await renderSection([reel]);
    expect(screen.getByText('Your reel is live')).toBeTruthy();
    await fireEvent.press(screen.getByText('Keep live'));
    expect(h.onPrimary).toHaveBeenCalledWith(reel);
    await fireEvent.press(screen.getByText('Hide'));
    expect(h.onSecondary).toHaveBeenCalledWith(reel);
  });

  it('swaps the buttons for a confirmation once the action is done', async () => {
    await renderSection([cleanup], { done: { r1: 'accepted' } });
    expect(screen.getByText('Photo updated')).toBeTruthy();
    expect(screen.queryByText('Accept')).toBeNull();
  });

  it('shows an inline error and keeps the buttons when an action failed', async () => {
    await renderSection([cleanup], { failedId: 'r1' });
    expect(screen.getByText('Something went wrong. Try again.')).toBeTruthy();
    expect(screen.getByText('Accept')).toBeTruthy();
  });

  it('counts every card in the header', async () => {
    await renderSection([cleanup, reel]);
    expect(screen.getByText('Ready for you')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
  });
});
