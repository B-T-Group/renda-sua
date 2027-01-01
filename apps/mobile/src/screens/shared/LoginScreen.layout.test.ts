import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../i18n/locales/en.json';
import fr from '../../i18n/locales/fr.json';

const source = readFileSync(new URL('./LoginScreen.tsx', import.meta.url), 'utf8');

describe('Login screen layout', () => {
  it('provides English and French signup copy with French typography', () => {
    const e = en.auth;
    const f = fr.auth;
    expect(e.newToRendasua + ' ' + e.createAccountLink).toBe('New to Rendasua? Create an account');
    expect(f.newToRendasua + ' ' + f.createAccountLink).toBe(
      'Nouveau sur Rendasua' + String.fromCharCode(160) + '? Créer un compte'
    );
    expect(e.welcomeBack).toBe('Welcome back');
    expect(f.welcomeBack).toBe('Bon retour');
  });

  it('opens a fresh signup flow from the link directly below the title', () => {
    const title = source.indexOf("{t('auth.login')}");
    const link = source.indexOf('testID="login-create-account"');
    const social = source.indexOf('<MobileSocialAuthButtons');
    const email = source.indexOf('{/* Email input */}');
    const welcome = source.indexOf("t('auth.welcomeBack', 'Welcome back')");
    expect(welcome).toBeGreaterThan(title);
    expect(link).toBeGreaterThan(welcome);
    expect(title).toBeGreaterThan(-1);
    expect(link).toBeGreaterThan(title);
    expect(social).toBeGreaterThan(link);
    expect(email).toBeGreaterThan(social);
    expect(source).toContain("navigation.push('Signup'");
    expect(source).toContain('presignup: undefined');
    expect(source).toContain('styles.createAccountText');
  });

  it('keeps secondary controls in separate sides of the top bar and removes the bottom signup block', () => {
    const top = source.indexOf('style={styles.topBarLeft}');
    const back = source.indexOf('testID="login-back-to-saved-accounts"');
    const settings = source.indexOf('<AuthSettingsMenu inline');
    const scroll = source.lastIndexOf('<ScrollView');
    expect(back).toBeGreaterThan(top);
    expect(settings).toBeGreaterThan(back);
    expect(scroll).toBeGreaterThan(settings);
    expect(source).not.toContain('styles.signupPrompt');
    expect(source).not.toContain('styles.signupButton');
  });
});
