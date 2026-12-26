import React, { createContext, useContext } from 'react';
import type { CountryOnboardingUi, WizardStepId } from './types';

export interface SignupWizardUiContextValue {
  countries: CountryOnboardingUi[];
  countriesLoading: boolean;
  postalCodeRequired: boolean;
  signupCountryCodes: string[];
  onLoginInstead: () => void;
  emailTaken: boolean;
  setEmailTaken: (taken: boolean) => void;
  ownSignupEmail: string | null;
  phoneTaken: boolean;
  setPhoneTaken: (taken: boolean) => void;
  checkingPhone: boolean;
  setCheckingPhone: (checking: boolean) => void;
  goToStep?: (stepId: WizardStepId) => void;
}

const SignupWizardUiContext = createContext<SignupWizardUiContextValue>({
  countries: [],
  countriesLoading: false,
  postalCodeRequired: false,
  signupCountryCodes: [],
  onLoginInstead: () => undefined,
  emailTaken: false,
  setEmailTaken: () => undefined,
  ownSignupEmail: null,
  phoneTaken: false,
  setPhoneTaken: () => undefined,
  checkingPhone: false,
  setCheckingPhone: () => undefined,
  goToStep: undefined,
});

export const SignupWizardUiProvider: React.FC<{
  value: SignupWizardUiContextValue;
  children: React.ReactNode;
}> = ({ value, children }) => (
  <SignupWizardUiContext.Provider value={value}>
    {children}
  </SignupWizardUiContext.Provider>
);

export function useSignupWizardUi(): SignupWizardUiContextValue {
  return useContext(SignupWizardUiContext);
}
