import { ThemeProvider } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import { theme } from '../../theme/theme';
import { todoActionItems } from '../../utils/businessTodoChecklist';
import {
  clearOrderAlertsTodoCompleted,
  isOrderAlertsTodoCompleted,
} from '../../utils/orderAlertsTodoStorage';
import NotificationPreferencesPage from './NotificationPreferencesPage';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

jest.mock('../../hooks/useNotificationPreferences', () => ({
  useNotificationPreferences: () => ({
    prefs: {
      pushEnabled: true,
      emailEnabled: true,
      smsEnabled: false,
      whatsappEnabled: false,
      whatsappInformationalEnabled: false,
      orderUpdates: true,
      chat: true,
      marketplace: true,
      reminders: true,
      marketingEnabled: false,
      phoneNumber: '+15145550000',
      phoneNumberVerified: true,
    },
    loading: false,
    saving: false,
    error: null,
    update: jest.fn(async () => undefined),
  }),
}));

jest.mock('../../hooks/useRestockAlerts', () => ({
  useRestockAlertsEnabled: () => ({ enabled: false }),
  useRestockAlertsApi: () => ({
    getPreferences: jest.fn(async () => null),
    patchPreferences: jest.fn(async () => null),
  }),
}));

jest.mock('../../hooks/useTrackSiteEvent', () => ({
  SITE_EVENT_RESTOCK_OPT_OUT: 'restock_opt_out',
  useTrackSiteEvent: () => ({ trackSiteEvent: jest.fn() }),
}));

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en }, fr: { translation: fr } },
  });
}

function renderPage() {
  return render(
    <MemoryRouter>
      <I18nextProvider i18n={i18n}>
        <ThemeProvider theme={theme}>
          <NotificationPreferencesPage />
        </ThemeProvider>
      </I18nextProvider>
    </MemoryRouter>
  );
}

describe('NotificationPreferencesPage', () => {
  beforeEach(() => {
    clearOrderAlertsTodoCompleted();
    mockNavigate.mockClear();
  });

  afterEach(async () => {
    cleanup();
    clearOrderAlertsTodoCompleted();
    await i18n.changeLanguage('en');
  });

  it('marks order alerts to-do complete on open and renders Done button', () => {
    expect(isOrderAlertsTodoCompleted()).toBe(false);
    renderPage();
    expect(isOrderAlertsTodoCompleted()).toBe(true);

    const doneBtn = screen.getByTestId('notification-preferences-done-button');
    expect(doneBtn).toBeTruthy();
    expect(doneBtn.textContent).toBe('Done');

    fireEvent.click(doneBtn);
    expect(mockNavigate).toHaveBeenCalledTimes(1);

    // Order alerts to-do item is filtered out once completed.
    expect(
      todoActionItems([{ kind: 'order_alerts', count: 1 }, { kind: 'item_rejected', count: 1 }], {
        aiCoversCleanup: false,
      }).map((r) => r.kind)
    ).toEqual(['item_rejected']);
  });

  it('shows Terminé on Done button in French', async () => {
    await i18n.changeLanguage('fr');
    renderPage();
    expect(screen.getByTestId('notification-preferences-done-button').textContent).toBe('Terminé');
  });
});
