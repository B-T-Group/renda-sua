import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  params: undefined as
    | { locationId?: string; returnToDashboard?: boolean }
    | undefined,
  formLocationId: '',
  routes: [] as { name: string }[],
  navigation: {
    navigate: vi.fn(),
    replace: vi.fn(),
    goBack: vi.fn(),
    reset: vi.fn(),
    getState: vi.fn(),
  },
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const mocked = {
    ...actual,
    useState: (initial: unknown) => [
      typeof initial === 'function' ? (initial as () => unknown)() : initial,
      () => undefined,
    ],
    useEffect: () => undefined,
    useRef: (initial: unknown) => ({ current: initial }),
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
  };
  return { ...mocked, default: mocked };
});
vi.mock('react-native', () => ({
  Alert: { alert: vi.fn() },
  View: 'View',
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
}));
vi.mock('react-native-paper', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Snackbar: 'Snackbar',
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback ?? key,
  }),
}));
vi.mock('@react-navigation/native', () => ({
  useRoute: () => ({ params: state.params }),
  useNavigation: () => state.navigation,
}));
vi.mock('../../hooks/business/useBusinessAddItemFromImage', () => ({
  SALE_STEP: { photos: 0, building: 1, looks: 2, done: 3 },
  SALE_STEP_COUNT: 4,
  useBusinessAddItemFromImage: () => ({
    step: 0,
    assets: [],
    imageIds: [],
    createdItem: null,
    editingPhotoDetails: false,
    sellerDetails: {},
    form: { locationId: state.formLocationId },
    navigation: state.navigation,
  }),
}));
vi.mock('../../hooks/business/useRestaurantPrompt', () => ({
  useRestaurantPrompt: () => ({}),
}));
vi.mock('../../components/business/add-item/AddItemBuildingStep', () => ({
  AddItemBuildingStep: 'AddItemBuildingStep',
}));
vi.mock('../../components/business/add-item/AddItemExtraDetailsForm', () => ({
  AddItemExtraDetailsForm: 'AddItemExtraDetailsForm',
}));
vi.mock('../../components/business/add-item/AddItemLooksRightStep', () => ({
  AddItemLooksRightStep: 'AddItemLooksRightStep',
}));
vi.mock('../../components/business/add-item/AddItemSuccessStep', () => ({
  AddItemSuccessStep: 'AddItemSuccessStep',
}));
vi.mock('../../components/business/add-item/AddItemUploadStep', () => ({
  AddItemUploadStep: 'AddItemUploadStep',
}));
vi.mock('../../components/business/add-item/RestaurantPromptCard', () => ({
  RestaurantPromptCard: 'RestaurantPromptCard',
}));
vi.mock('../../components/business/BusinessListingWizardShell', () => ({
  BusinessListingWizardShell: 'BusinessListingWizardShell',
}));
vi.mock('../../components/business/url-import/UrlImportPasteStep', () => ({
  UrlImportPasteStep: 'UrlImportPasteStep',
}));
vi.mock('../../components/business/url-import/UrlImportReviewStep', () => ({
  UrlImportReviewStep: 'UrlImportReviewStep',
}));
vi.mock('../../components/business/url-import/UrlImportSelectStep', () => ({
  UrlImportSelectStep: 'UrlImportSelectStep',
}));
vi.mock('../../components/business/url-import/UrlImportStepHeader', () => ({
  UrlImportStepHeader: 'UrlImportStepHeader',
}));
vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ colors: {} }),
}));
vi.mock('../../hooks/business/useLocationCommissionPricingMode', () => ({
  useLocationCommissionPricingMode: () => undefined,
}));
vi.mock('../../hooks/useProfileMe', () => ({
  useProfileMe: () => ({ me: { business: { id: 'biz-1' } } }),
}));
vi.mock('../../services/businessApi', () => ({ businessApi: {} }));
vi.mock('../../services/urlImportApi', () => ({
  getUrlImportPreviewHeaders: vi.fn(),
  urlImportApi: {},
}));
vi.mock('../../utils/addItemLastLocationStorage', () => ({
  readLastUsedLocationId: vi.fn(),
  writeLastUsedLocationId: vi.fn(),
}));

import BusinessAddItemFromImageScreen from './BusinessAddItemFromImageScreen';
import BusinessImportFromUrlScreen from './BusinessImportFromUrlScreen';

type Node = {
  type: unknown;
  props: Record<string, unknown> & { children?: unknown };
};

function find(node: unknown, type: string): Node | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = find(child, type);
      if (found) return found;
    }
    return undefined;
  }
  if (!node || typeof node !== 'object' || !('props' in node)) return undefined;
  const el = node as Node;
  if (el.type === type) return el;
  return find(el.props.children, type);
}

beforeEach(() => {
  vi.clearAllMocks();
  state.params = undefined;
  state.formLocationId = '';
  state.routes = [];
  state.navigation.getState.mockImplementation(() => ({
    routes: state.routes,
    index: state.routes.length - 1,
  }));
});

describe('add-item photo screen to URL import', () => {
  function openImport() {
    const upload = find(BusinessAddItemFromImageScreen(), 'AddItemUploadStep');
    expect(upload).toBeTruthy();
    (upload!.props.onImportFromUrl as () => void)();
  }

  it('passes the route location to URL import', () => {
    state.params = { locationId: 'loc-route' };
    state.formLocationId = 'loc-draft';
    openImport();
    expect(state.navigation.navigate).toHaveBeenCalledWith(
      'BusinessImportFromUrl',
      { locationId: 'loc-route' }
    );
  });

  it('passes the draft location when the route has none', () => {
    state.formLocationId = 'loc-draft';
    openImport();
    expect(state.navigation.navigate).toHaveBeenCalledWith(
      'BusinessImportFromUrl',
      { locationId: 'loc-draft' }
    );
  });

  it('opens URL import without params when no location is known', () => {
    openImport();
    expect(state.navigation.navigate).toHaveBeenCalledWith(
      'BusinessImportFromUrl',
      undefined
    );
  });
});

describe('URL import back to photos after a failed scan', () => {
  function switchToPhotos() {
    const paste = find(BusinessImportFromUrlScreen(), 'UrlImportPasteStep');
    expect(paste).toBeTruthy();
    (paste!.props.onSwitchToPhotos as () => void)();
  }

  it('returns to the previous photo screen when opened from it', () => {
    state.routes = [
      { name: 'BusinessItemsList' },
      { name: 'BusinessAddItemFromImage' },
      { name: 'BusinessImportFromUrl' },
    ];
    switchToPhotos();
    expect(state.navigation.goBack).toHaveBeenCalledTimes(1);
    expect(state.navigation.replace).not.toHaveBeenCalled();
  });

  it('opens a photo screen when URL import was opened directly', () => {
    state.params = { locationId: 'loc-1' };
    state.routes = [
      { name: 'BusinessItemsList' },
      { name: 'BusinessImportFromUrl' },
    ];
    switchToPhotos();
    expect(state.navigation.replace).toHaveBeenCalledWith(
      'BusinessAddItemFromImage',
      { locationId: 'loc-1' }
    );
    expect(state.navigation.goBack).not.toHaveBeenCalled();
  });
});
