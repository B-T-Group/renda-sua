import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';

describe('agent contract and welcome copy', () => {
  it('FR agent contract screen uses curly apostrophes and NBSP before colons', () => {
    const text = JSON.stringify(fr.agentContract);
    expect(text).not.toContain("'");
    expect(fr.agentContract.title).toBe('Signez votre contrat d’agent');
    expect(fr.agentContract.idNumber).toBe('Numéro de pièce d’identité');
    expect(fr.agentContract.checkResult).toContain('Statut actuel\u00a0:');
  });

  it('Log out wording is consistent in both languages', () => {
    expect(en.persona.logout).toBe('Log out');
    expect(fr.persona.logout).toBe('Se déconnecter');
    expect(en.auth.logout).toBe('Log out');
    expect(fr.auth.logout).toBe('Se déconnecter');
  });

  it('agent welcome button opens the dashboard', () => {
    expect(en.auth.signupWelcome.cta.agent).toBe('Access dashboard');
    expect(fr.auth.signupWelcome.cta.agent).toBe('Accéder au tableau de bord');
  });
});
