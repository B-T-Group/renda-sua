type SocialContext = 'signin' | 'login' | 'send' | 'link' | 'finish';

export type LoginErrorDetails = {
  message?: unknown;
  code?: unknown;
  status?: unknown;
};

function textOf(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const message = (error as LoginErrorDetails).message;
    if (typeof message === 'string') return message;
  }
  return '';
}

export function isSocialCancellation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as LoginErrorDetails;
  return (
    e.code === 'SOCIAL_CANCELLED' ||
    String(e.code ?? '') === '12501' ||
    e.code === 'ERR_REQUEST_CANCELED' ||
    e.code === 'SIGN_IN_CANCELLED' ||
    /^(Google|Apple) sign-in was cancelled$/.test(textOf(error))
  );
}

export function logLoginError(context: string, error: unknown): void {
  const e =
    error && typeof error === 'object' ? (error as LoginErrorDetails) : {};
  // Keep diagnostic text without logging contact details or credentials.
  const detail = textOf(error)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[token]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]')
    .slice(0, 300);
  console.warn('[Login] ' + context, {
    detail,
    ...(typeof e.code === 'string' || typeof e.code === 'number'
      ? { code: e.code }
      : {}),
    ...(typeof e.status === 'number' ? { status: e.status } : {}),
  });
}

export function friendlyLoginError(
  error: unknown,
  isFr: boolean,
  context: SocialContext
): string {
  const e =
    error && typeof error === 'object' ? (error as LoginErrorDetails) : {};
  const lower = textOf(error).toLowerCase();
  const code = typeof e.code === 'string' ? e.code : '';
  const choose = (en: string, fr: string) => (isFr ? fr : en);

  if (
    e.status === 429 ||
    code === 'LOCKED' ||
    lower.includes('too many') ||
    lower.includes('trop de')
  ) {
    return choose(
      'Too many attempts. Please wait a few minutes and try again.',
      'Trop de tentatives. Patientez quelques minutes, puis réessayez.'
    );
  }
  if (
    lower.includes('network request failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network error') ||
    lower.includes('network failed') ||
    lower === 'erreur réseau' ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return choose(
      'Connection problem. Check your network and try again.',
      'Problème de connexion. Vérifiez votre réseau et réessayez.'
    );
  }
  if (code === 'TOKEN_EXPIRED' || lower.includes('session expired')) {
    return choose(
      'Your sign-in session expired. Please start again.',
      'Votre session de connexion a expiré. Veuillez recommencer.'
    );
  }
  if (context === 'login') {
    return choose(
      'Sign-in failed. Please try again or contact support.',
      'La connexion a échoué. Veuillez réessayer ou contacter le support.'
    );
  }
  if (context === 'send') {
    return choose(
      'Couldn’t send the code. Please try again.',
      'Impossible d’envoyer le code. Veuillez réessayer.'
    );
  }
  if (context === 'link') {
    return choose(
      'Couldn’t link your account. Check the code or request a new one.',
      'Impossible d’associer votre compte. Vérifiez le code ou demandez-en un nouveau.'
    );
  }
  if (context === 'finish') {
    return choose(
      'Couldn’t create your account. Please check your information and try again.',
      'Impossible de créer votre compte. Vérifiez vos informations et réessayez.'
    );
  }
  return choose(
    'Sign-in failed. Please try again or use another sign-in method.',
    'La connexion a échoué. Veuillez réessayer ou utiliser une autre méthode de connexion.'
  );
}

export function reportLoginError(
  error: unknown,
  isFr: boolean,
  context: SocialContext
): string {
  logLoginError(context, error);
  return friendlyLoginError(error, isFr, context);
}
