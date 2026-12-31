export type SocialSignupPrefill = {
  name?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  isPrivateRelay?: boolean;
};

export function socialSignupNames(prefill: SocialSignupPrefill) {
  const parts = (prefill.name || '').trim().split(/\s+/).filter(Boolean);
  return {
    firstName: prefill.firstName?.trim() || parts[0] || '',
    lastName: prefill.lastName?.trim() || parts.slice(1).join(' '),
  };
}

export type SocialSignupValidation = 'firstName' | 'country' | 'terms' | null;

export function validateSocialSignup(
  input: { firstName: string; country: string; acceptedTerms: boolean },
  countries: readonly string[]
): SocialSignupValidation {
  if (!input.firstName.trim()) return 'firstName';
  if (!countries.includes(input.country)) return 'country';
  if (!input.acceptedTerms) return 'terms';
  return null;
}

const en = {
  title: 'New to Rendasua?',
  back: 'Back to login',
  firstName: 'First name',
  lastName: 'Last name',
  firstNameRequired: 'Please enter your first name.',
  countryRequired: 'Please select your country.',
  termsRequired: 'Please accept the Terms of Service and Privacy Policy.',
  accept: 'I accept the ',
  terms: 'Terms of Service',
  and: ' and ',
  privacy: 'Privacy Policy',
  end: '.',
  create: 'Create my account',
  creating: 'Creating your account…',
  link: 'I already have an account with my phone',
  backToForm: 'Back to account creation',
  cancel: 'Cancel and return to login',
  createFailed: 'Could not complete sign-up. Please try again.',
  roleFailed: 'Could not finish setting up your account. Please try again.',
  finish: 'Go to my dashboard',
  fallbackBody: 'Create your account',
};

type Copy = typeof en;

const fr: Copy = {
  title: 'Nouveau sur Rendasua\u00a0?',
  back: 'Retour à la connexion',
  firstName: 'Prénom',
  lastName: 'Nom',
  firstNameRequired: 'Veuillez entrer votre prénom.',
  countryRequired: 'Veuillez sélectionner votre pays.',
  termsRequired:
    'Veuillez accepter les conditions d’utilisation et la politique de confidentialité.',
  accept: 'J’accepte les ',
  terms: 'conditions d’utilisation',
  and: ' et la ',
  privacy: 'politique de confidentialité',
  end: '.',
  create: 'Créer mon compte',
  creating: 'Création de votre compte…',
  link: 'J’ai déjà un compte avec mon téléphone',
  backToForm: 'Retour à la création du compte',
  cancel: 'Annuler et revenir à la connexion',
  createFailed: 'Impossible de terminer l’inscription. Veuillez réessayer.',
  roleFailed:
    'Impossible de terminer la configuration de votre compte. Veuillez réessayer.',
  finish: 'Accéder à mon tableau de bord',
  fallbackBody: 'Créer votre compte',
};

export function socialSignupCopy(language?: string): Copy {
  return language?.toLowerCase().startsWith('fr') ? fr : en;
}

export function socialSignupBody(
  email: string | undefined,
  language?: string
): string {
  const isFr = language?.toLowerCase().startsWith('fr');
  if (!email?.trim()) return socialSignupCopy(language).fallbackBody;
  return isFr
    ? 'Créer votre compte avec ' + email.trim()
    : 'Create your account as ' + email.trim();
}

export type SocialSignupState = {
  userId: string;
  country: string;
  referralCode?: string;
  promptAddPhone?: boolean;
};

export type SocialRoleDetails = {
  role: 'business' | 'agent';
  country: string;
  activities: Array<'store' | 'restaurant' | 'rentals'>;
  businessName: string;
  referralCode: string;
  agentFocus?: 'delivery' | 'commercial' | 'both';
  storeLocation?: {
    street: string;
    city: string;
    region: string;
    postal_code?: string;
    latitude?: number;
    longitude?: number;
  };
};
