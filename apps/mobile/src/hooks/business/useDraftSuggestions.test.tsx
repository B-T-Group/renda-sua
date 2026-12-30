import Module from 'node:module';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DraftSuggestionsView } from '../../utils/draftSuggestions';

const m = vi.hoisted(() => ({
  get: vi.fn(),
  start: vi.fn(),
  accept: vi.fn(),
  reject: vi.fn(),
  apply: vi.fn(),
  listeners: new Set<(state: string) => void>(),
  appState: 'active',
}));

vi.mock('../../services/businessApi', () => ({
  businessApi: {
    catalog: {
      getDraftSuggestions: m.get,
      applyDraftSuggestion: m.apply,
    },
    aiImageCleanup: {
      request: m.start,
      accept: m.accept,
      reject: m.reject,
    },
  },
}));

vi.mock('react-native', () => ({
  AppState: {
    get currentState() {
      return m.appState;
    },
    addEventListener: (_event: string, cb: (state: string) => void) => {
      m.listeners.add(cb);
      return { remove: () => m.listeners.delete(cb) };
    },
  },
}));

import {
  CLEANUP_POLL_INTERVAL_MS,
  CLEANUP_POLL_TIMEOUT_MS,
  useDraftSuggestions,
  type UseDraftSuggestionsOptions,
  type UseDraftSuggestionsResult,
} from './useDraftSuggestions';

type Renderer = {
  unmount: () => void;
  update: (el: React.ReactElement) => void;
};
const tr = Module.createRequire(import.meta.url)('react-test-renderer') as {
  create: (el: React.ReactElement) => Renderer;
  act: (cb: () => void | Promise<void>) => Promise<void>;
};
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const cleaned = {
  jobId: 'job-1',
  resultId: 'res-1',
  itemImageId: 'img-1',
  originalImageUrl: 'https://img/original.jpg',
  cleanedImageUrl: 'https://img/cleaned.jpg',
  confidenceTier: 'high',
  status: 'ready',
};

function makeView(
  status: string | null = null,
  ready = false
): DraftSuggestionsView {
  return {
    itemId: 'item-1',
    attestationId: 'att-1',
    verdict: 'propose',
    reason: null,
    issues: [],
    suggestions: {
      proposedTitle: 'New title',
      proposedDescription: null,
      imageActions: [{ imageId: 'img-1', action: 'cleanup' }],
    },
    suggestionDecisions: {},
    confidence: null,
    expiresAt: null,
    readyCleanedPhotos: ready ? [cleaned] : [],
    openCleanupJobStatus: status,
  };
}

let server: DraftSuggestionsView;
let renderer: Renderer | null;
let result: UseDraftSuggestionsResult;
let navEvents: Record<string, Set<() => void>>;
let navigation: NonNullable<UseDraftSuggestionsOptions['navigation']>;
let props: UseDraftSuggestionsOptions;

function Harness(p: UseDraftSuggestionsOptions) {
  result = useDraftSuggestions(p);
  return null;
}

async function mount(overrides: Partial<UseDraftSuggestionsOptions> = {}) {
  props = { itemId: 'item-1', enabled: true, navigation, ...overrides };
  await tr.act(async () => {
    renderer = tr.create(React.createElement(Harness, props));
  });
}

async function advance(ms: number) {
  await tr.act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function emitNav(event: 'focus' | 'blur') {
  await tr.act(async () => {
    navEvents[event].forEach((cb) => cb());
  });
}

async function setApp(state: string) {
  await tr.act(async () => {
    m.appState = state;
    m.listeners.forEach((cb) => cb(state));
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  m.appState = 'active';
  m.listeners.clear();
  server = makeView();
  m.get.mockImplementation(async () => ({ success: true, data: server }));
  m.start.mockImplementation(async () => {
    server = makeView('queued');
    return { success: true, data: { job: { id: 'job-1' } } };
  });
  m.accept.mockImplementation(async () => {
    server = makeView();
    return { success: true };
  });
  m.reject.mockImplementation(async () => {
    server = makeView();
    return { success: true };
  });
  navEvents = { focus: new Set(), blur: new Set() };
  navigation = {
    addListener: (event, cb) => {
      navEvents[event].add(cb);
      return () => navEvents[event].delete(cb);
    },
    isFocused: () => true,
  };
  renderer = null;
});

afterEach(async () => {
  if (renderer) {
    const r = renderer;
    renderer = null;
    await tr.act(async () => r.unmount());
  }
  vi.useRealTimers();
});

describe('useDraftSuggestions cleanup polling', () => {
  it('does not poll when no cleanup is running', async () => {
    await mount();
    await advance(90000);
    expect(m.get).toHaveBeenCalledTimes(1);
    expect(result.cleanup).toBeNull();
  });

  it('polls every 3 seconds and stops as soon as the cleaned photo is ready', async () => {
    await mount();
    await tr.act(async () => result.startCleanup('img-1'));
    expect(m.start).toHaveBeenCalledWith('item-1', { imageIds: ['img-1'] });
    expect(result.cleanup).toMatchObject({
      imageIds: ['img-1'],
      timedOut: false,
    });
    expect(m.get).toHaveBeenCalledTimes(1);

    await advance(CLEANUP_POLL_INTERVAL_MS - 1);
    expect(m.get).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(m.get).toHaveBeenCalledTimes(2);

    server = makeView('ready_for_review', true);
    await advance(CLEANUP_POLL_INTERVAL_MS);
    expect(m.get).toHaveBeenCalledTimes(3);
    expect(result.derived.readyCleanedPhotos).toEqual([cleaned]);
    expect(result.cleanup).toBeNull();

    await advance(30000);
    expect(m.get).toHaveBeenCalledTimes(3);
  });

  it('stops when the requested photo is ready before the job status changes', async () => {
    server = makeView('processing');
    await mount();
    server = makeView('processing', true);
    await advance(3000);
    expect(result.cleanup).toBeNull();
    await advance(12000);
    expect(m.get).toHaveBeenCalledTimes(2);
  });

  it('also polls for a cleanup that was already running when the screen opened', async () => {
    server = makeView('processing');
    await mount();
    expect(result.cleanup?.imageIds).toEqual(['img-1']);
    await advance(3000);
    expect(m.get).toHaveBeenCalledTimes(2);
  });

  it('stops after 60 seconds and keeps showing that cleanup timed out', async () => {
    server = makeView('queued');
    await mount();
    await advance(CLEANUP_POLL_TIMEOUT_MS);
    expect(result.cleanup).toMatchObject({ timedOut: true });
    const calls = m.get.mock.calls.length;
    expect(calls).toBeLessThanOrEqual(20);
    await advance(30000);
    expect(m.get).toHaveBeenCalledTimes(calls);
  });

  it('times out even if a request never returns', async () => {
    server = makeView('processing');
    await mount();
    m.get.mockImplementation(() => new Promise(() => undefined));
    await advance(3000);
    await advance(57000);
    expect(result.cleanup?.timedOut).toBe(true);
    expect(m.get).toHaveBeenCalledTimes(2);
  });

  it('never runs overlapping requests, including a refresh during a slow poll', async () => {
    server = makeView('processing');
    await mount();
    let active = 0;
    let max = 0;
    let resolve: (() => void) | undefined;
    m.get.mockImplementation(
      () =>
        new Promise((done) => {
          active += 1;
          max = Math.max(max, active);
          resolve = () => {
            active -= 1;
            done({ success: true, data: server });
          };
        })
    );
    await advance(3000);
    await advance(12000);
    expect(m.get).toHaveBeenCalledTimes(2);

    await tr.act(async () => {
      void result.refresh();
    });
    expect(m.get).toHaveBeenCalledTimes(2);

    await tr.act(async () => resolve?.());
    await advance(2999);
    expect(m.get).toHaveBeenCalledTimes(2);
    await advance(1);
    expect(m.get).toHaveBeenCalledTimes(3);
    expect(max).toBe(1);
    await tr.act(async () => resolve?.());
  });

  it('stops on unmount', async () => {
    server = makeView('processing');
    await mount();
    const r = renderer as Renderer;
    renderer = null;
    await tr.act(async () => r.unmount());
    await advance(15000);
    expect(m.get).toHaveBeenCalledTimes(1);
    expect(m.listeners.size).toBe(0);
  });

  it('stops when the screen blurs and resumes when it regains focus', async () => {
    server = makeView('processing');
    await mount();
    await emitNav('blur');
    await advance(12000);
    expect(m.get).toHaveBeenCalledTimes(1);

    server = makeView('ready_for_review', true);
    await emitNav('focus');
    await advance(0);
    expect(m.get).toHaveBeenCalledTimes(2);
    expect(result.cleanup).toBeNull();
    await advance(12000);
    expect(m.get).toHaveBeenCalledTimes(2);
  });

  it('stops while the app is backgrounded, even if an in-flight read finishes', async () => {
    server = makeView('processing');
    await mount();
    let resolve: (() => void) | undefined;
    m.get.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = () => done({ success: true, data: server });
        })
    );
    await advance(3000);
    await setApp('background');
    await tr.act(async () => resolve?.());
    await advance(12000);
    expect(m.get).toHaveBeenCalledTimes(2);

    await setApp('active');
    await advance(0);
    expect(m.get).toHaveBeenCalledTimes(3);
  });

  it('catches up with a single read if the seller returns after 60 seconds', async () => {
    server = makeView('processing');
    await mount();
    await setApp('background');
    await advance(70000);
    expect(m.get).toHaveBeenCalledTimes(1);
    await setApp('active');
    await advance(0);
    expect(m.get).toHaveBeenCalledTimes(2);
    expect(result.cleanup?.timedOut).toBe(true);
    await advance(12000);
    expect(m.get).toHaveBeenCalledTimes(2);
  });

  it('stops when the seller leaves the Check & Publish step', async () => {
    server = makeView('processing');
    await mount();
    await tr.act(async () => {
      renderer?.update(
        React.createElement(Harness, { ...props, enabled: false })
      );
    });
    await advance(12000);
    expect(m.get).toHaveBeenCalledTimes(1);
  });

  it('stops and shows an error if cleanup cannot start', async () => {
    m.start.mockResolvedValueOnce({ success: false, error: 'No AI tokens' });
    await mount();
    await tr.act(async () => result.startCleanup('img-1'));
    expect(result.cleanup).toBeNull();
    expect(result.error).toBe('No AI tokens');
    await advance(12000);
    expect(m.get).toHaveBeenCalledTimes(1);
  });

  it('retries transient read errors and stops when the job fails', async () => {
    server = makeView('processing');
    await mount();
    m.get.mockRejectedValueOnce(new Error('offline'));
    await advance(3000);
    expect(result.cleanup?.timedOut).toBe(false);
    server = makeView(null);
    await advance(3000);
    expect(result.cleanup).toBeNull();
    await advance(12000);
    expect(m.get).toHaveBeenCalledTimes(3);
  });

  it('uses one read for photo-quality recheck while cleanup is polling', async () => {
    server = {
      ...makeView('processing'),
      photoQuality: [
        {
          imageId: 'img-1',
          imageUrl: 'https://img/original.jpg',
          isMain: true,
          status: 'pending',
          score: null,
          issues: [],
          aiIssues: [],
        },
      ],
    };
    await mount();
    await advance(6000);
    expect(m.get).toHaveBeenCalledTimes(3);
  });

  it('fetches fresh data after accepting a photo during an in-flight read', async () => {
    server = makeView('ready_for_review', true);
    await mount();
    expect(m.get).toHaveBeenCalledTimes(1);
    const stale = server;
    let resolve: (() => void) | undefined;
    m.get.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = () => done({ success: true, data: stale });
        })
    );
    let accepting: Promise<void> | undefined;
    await tr.act(async () => {
      void result.refresh();
    });
    await tr.act(async () => {
      accepting = result.acceptCleanedPhoto(cleaned);
    });
    expect(m.get).toHaveBeenCalledTimes(2);
    await tr.act(async () => {
      resolve?.();
      await accepting;
    });
    expect(m.get).toHaveBeenCalledTimes(3);
    expect(result.derived.readyCleanedPhotos).toEqual([]);
  });
});
