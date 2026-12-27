import Module from 'node:module';
import React from 'react';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

type Listener = (payload?: unknown) => void;
type MockPlayer = {
  source: unknown;
  loop: boolean;
  muted: boolean;
  bufferOptions?: { preferredForwardBufferDuration?: number };
  released: boolean;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  listeners: Record<string, Set<Listener>>;
  addListener: (event: string, cb: Listener) => { remove: () => void };
};

const state = vi.hoisted(() => ({
  players: [] as MockPlayer[],
  focused: true,
  available: true,
  items: [] as Array<Record<string, unknown>>,
}));

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  BackHandler: { addEventListener: () => ({ remove: () => undefined }) },
  FlatList: (props: {
    data: Array<{ id: string }>;
    renderItem: (info: {
      item: { id: string };
      index: number;
    }) => React.ReactNode;
  }) => {
    const { data, renderItem } = props;
    return React.createElement(
      'FlatList',
      props,
      data.map((item, index) =>
        React.createElement(
          React.Fragment,
          { key: item.id },
          renderItem({ item, index })
        )
      )
    );
  },
  Image: 'Image',
  Platform: {
    OS: 'ios',
    select: (o: Record<string, unknown>) => o.ios ?? o.default,
  },
  Pressable: 'Pressable',
  RefreshControl: 'RefreshControl',
  ScrollView: 'ScrollView',
  View: 'View',
  StyleSheet: {
    create: (s: unknown) => s,
    absoluteFillObject: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    },
  },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));
vi.mock('expo-video', async () => {
  const R = await import('react');
  return {
    VideoView: 'VideoView',
    useVideoPlayer: (source: unknown, setup?: (p: MockPlayer) => void) => {
      const ref = R.useRef<MockPlayer | null>(null);
      if (!ref.current) {
        const player: MockPlayer = {
          source,
          loop: false,
          muted: false,
          released: false,
          play: vi.fn(),
          pause: vi.fn(),
          listeners: {},
          addListener(event, cb) {
            (this.listeners[event] ??= new Set()).add(cb);
            return { remove: () => this.listeners[event].delete(cb) };
          },
        };
        setup?.(player);
        ref.current = player;
        state.players.push(player);
      }
      const mountedPlayer = ref.current;
      R.useEffect(
        () => () => {
          mountedPlayer.released = true;
        },
        [mountedPlayer]
      );
      return ref.current;
    },
  };
});
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({
  default: 'Icon',
}));
vi.mock('react-native-reanimated', () => ({
  default: { View: 'AnimatedView' },
  ZoomIn: {},
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));
vi.mock('@/utils/expoVideoAvailability', () => ({
  isExpoVideoAvailable: () => state.available,
}));
vi.mock('react-native-paper', () => ({
  Button: 'Button',
  Snackbar: 'Snackbar',
  Text: 'Text',
}));
vi.mock('@react-navigation/native', () => ({
  useIsFocused: () => state.focused,
  useNavigation: () => ({ canGoBack: () => true, navigate: vi.fn() }),
  useRoute: () => ({ name: 'ReelsFeed' }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('mobx-react-lite', () => ({ observer: (c: unknown) => c }));
vi.mock('../../hooks/useMarket', () => ({
  useMarket: () => ({ selectedMarket: { countryCode: 'CM' }, hydrated: true }),
}));
vi.mock('../../hooks/useReelsFeed', () => ({
  useReelsFeed: () => ({
    items: state.items,
    loading: false,
    refreshing: false,
    error: null,
    loadMore: vi.fn(),
    refresh: vi.fn(),
    sessionId: 'session',
  }),
}));
vi.mock('./ReelOverlay', () => ({ ReelOverlay: 'ReelOverlay' }));
vi.mock('../browse/CatalogVariantPickerDialog', () => ({
  CatalogVariantPickerDialog: 'CatalogVariantPickerDialog',
}));
vi.mock('../illustrations/ReelsEmptyIllustration', () => ({
  ReelsEmptyIllustration: 'ReelsEmptyIllustration',
}));
vi.mock('../../services/reelsApi', () => ({ recordReelView: vi.fn() }));
vi.mock('@/services/haptics', () => ({ haptics: { success: vi.fn() } }));
vi.mock('../../services/inventoryItemsApi', () => ({
  fetchAuthenticatedInventoryItemById: vi.fn(),
  fetchPublicInventoryItemById: vi.fn(),
}));
vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ colors: {} }),
}));
vi.mock('../../hooks/useMainTabContentBottomPadding', () => ({
  useMainTabContentBottomPadding: () => 0,
}));
vi.mock('../../navigation/floatingTabBarVisibility', () => ({
  useReportTabBarScroll: () => ({ onScroll: vi.fn() }),
}));
vi.mock('../../hooks/useCatalogVariantFlow', () => ({
  useCatalogVariantFlow: () => ({
    requestAddToCart: vi.fn(),
    pickerOpen: false,
    item: null,
    closePicker: vi.fn(),
    onConfirm: vi.fn(),
    confirmLabel: '',
  }),
}));
vi.mock('../../stores/RootStore', () => ({
  useStore: () => ({
    persona: { activePersona: 'client' },
    auth: { isAuthenticated: false },
    cart: { isListingInCart: () => false },
  }),
}));
vi.mock('./ReelsFeedBackButton', () => ({
  ReelsFeedBackButton: 'ReelsFeedBackButton',
}));

import { ReelPlayer } from './ReelPlayer';
import * as Native from './ReelPlayerNative';
import ReelsFeedScreen from '../../screens/shared/ReelsFeedScreen';

const rendererModule: unknown = Module.createRequire(import.meta.url)(
  'react-test-renderer'
);

// The wrapper lazy-requires the native module; serve the same module in Vitest.
const nodeModule = Module as unknown as {
  _load: (request: string, ...args: unknown[]) => unknown;
};
const originalLoad = nodeModule._load;
beforeAll(() => {
  nodeModule._load = function (request: string, ...args: unknown[]) {
    if (request === './ReelPlayerNative') return Native;
    return originalLoad.call(this, request, ...args);
  };
});
afterAll(() => {
  nodeModule._load = originalLoad;
});

const tr = rendererModule as unknown as {
  create: (el: React.ReactElement) => Renderer;
  act: (cb: () => void) => void;
};

type Renderer = {
  root: TestInstance;
  update: (el: React.ReactElement) => void;
  unmount: () => void;
};
type TestInstance = {
  props: {
    source: { uri: string };
    testID?: string;
    onFirstFrameRender: () => void;
    onViewableItemsChanged: (info: {
      viewableItems: Array<{ isViewable: boolean; index: number }>;
    }) => void;
  };
  findAll: (
    predicate: (n: TestInstance & { type: unknown }) => boolean
  ) => TestInstance[];
};
const MP4 = 'https://cdn.example/reel-1.mp4';
const HLS = 'https://stream.mux.com/abc.m3u8?max_resolution=720p';

let renderer: Renderer | null = null;
function render(el: React.ReactElement) {
  tr.act(() => {
    if (renderer) renderer.update(el);
    else renderer = tr.create(el);
  });
}
function nodes(type: string) {
  if (!renderer) throw new Error('Not rendered');
  return renderer.root.findAll(
    (n) => (n as TestInstance & { type: unknown }).type === type
  );
}
function images() {
  return nodes('Image').map((n) => n.props.source.uri);
}
const livePlayers = () => state.players.filter((p) => !p.released);

beforeEach(() => {
  const originalError = console.error;
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (
      typeof args[0] === 'string' &&
      args[0].includes('react-test-renderer is deprecated')
    ) {
      return;
    }
    originalError(...args);
  });
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  state.players = [];
  state.focused = true;
  state.available = true;
  state.items = [MP4, HLS, 'https://cdn.example/reel-3.mp4'].map(
    (video_url, i) => ({
      id: String(i + 1),
      subject_type: 'item',
      video_url,
      thumbnail_url: 'https://cdn.example/poster-' + (i + 1) + '.jpg',
    })
  );
});

afterEach(() => {
  const current = renderer;
  if (current) tr.act(() => current.unmount());
  renderer = null;
  vi.restoreAllMocks();
});

describe('ReelsFeedScreen playback', () => {
  it('mounts only the active reel and shows posters for inactive cards', () => {
    render(<ReelsFeedScreen />);

    expect(state.players).toHaveLength(1);
    expect(state.players[0].source).toBe(MP4);
    expect(nodes('VideoView')).toHaveLength(1);
    expect(
      nodes('Image')
        .filter((n) => n.props.testID === 'reel-player-poster-image')
        .map((n) => n.props.source.uri)
    ).toEqual([
      'https://cdn.example/poster-2.jpg',
      'https://cdn.example/poster-3.jpg',
    ]);
  });

  it('releases the previous player when swiping and plays the next HLS reel', () => {
    render(<ReelsFeedScreen />);
    const first = state.players[0];

    tr.act(() => {
      nodes('FlatList')[0].props.onViewableItemsChanged({
        viewableItems: [{ isViewable: true, index: 1 }],
      });
    });

    expect(first.released).toBe(true);
    expect(livePlayers()).toHaveLength(1);
    expect(livePlayers()[0].source).toEqual({ uri: HLS, contentType: 'hls' });
    expect(livePlayers()[0].play).toHaveBeenCalled();
    expect(nodes('VideoView')).toHaveLength(1);
    expect(images()).toContain('https://cdn.example/poster-1.jpg');
  });

  it('releases the player and shows posters when the feed loses focus', () => {
    render(<ReelsFeedScreen />);
    state.focused = false;
    render(<ReelsFeedScreen />);

    expect(livePlayers()).toHaveLength(0);
    expect(nodes('VideoView')).toHaveLength(0);
    expect(images()).toEqual([
      'https://cdn.example/poster-1.jpg',
      'https://cdn.example/poster-2.jpg',
      'https://cdn.example/poster-3.jpg',
    ]);

    state.focused = true;
    render(<ReelsFeedScreen />);
    expect(livePlayers()).toHaveLength(1);
    expect(livePlayers()[0].play).toHaveBeenCalled();
  });
});

describe('ReelPlayer', () => {
  it.each([
    { name: 'legacy MP4', uri: MP4, expected: MP4 },
    {
      name: 'HLS with query parameters',
      uri: HLS,
      expected: { uri: HLS, contentType: 'hls' },
    },
  ])('plays $name with bounded buffering', ({ uri, expected }) => {
    render(
      <ReelPlayer
        uri={uri}
        active
        muted={false}
        posterUri="https://cdn.example/poster.jpg"
      />
    );

    expect(state.players).toHaveLength(1);
    const player = state.players[0];
    expect(player.source).toEqual(expected);
    expect(player.bufferOptions).toEqual({ preferredForwardBufferDuration: 6 });
    expect(player.loop).toBe(true);
    expect(player.muted).toBe(false);
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(images()).toEqual(['https://cdn.example/poster.jpg']);

    tr.act(() => nodes('VideoView')[0].props.onFirstFrameRender());
    expect(images()).toEqual([]);
  });

  it('creates no player for an inactive reel', () => {
    render(<ReelPlayer uri={HLS} active={false} posterUri={null} />);
    expect(state.players).toHaveLength(0);
    expect(nodes('VideoView')).toHaveLength(0);
  });

  it('keeps the upgrade fallback when expo-video is unavailable', () => {
    state.available = false;
    render(
      <ReelPlayer uri={MP4} active posterUri="https://cdn.example/poster.jpg" />
    );
    expect(state.players).toHaveLength(0);
    expect(images()).toEqual(['https://cdn.example/poster.jpg']);
  });
});
