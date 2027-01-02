export interface PushCopy {
  title: string;
  body: string;
}

function isFrench(lang?: string | null): boolean {
  return (lang ?? '').toLowerCase().startsWith('fr');
}

export function buildNewInquiryPushCopy(params: {
  clientFirstName: string;
  itemName: string;
  questionPreview: string;
  preferredLanguage?: string | null;
}): PushCopy {
  const client = params.clientFirstName.trim() || (isFrench(params.preferredLanguage) ? 'Un client' : 'A shopper');
  if (isFrench(params.preferredLanguage)) {
    return {
      title: 'Nouvelle question de disponibilité',
      body: `${client}\u00A0: ${params.questionPreview || params.itemName}`,
    };
  }
  return {
    title: 'New availability question',
    body: `${client}: ${params.questionPreview || params.itemName}`,
  };
}

export function buildAvailabilityConfirmedPushCopy(params: {
  businessName: string;
  itemName: string;
  preferredLanguage?: string | null;
}): PushCopy {
  if (isFrench(params.preferredLanguage)) {
    return {
      title: 'Bonne nouvelle, l’article est disponible',
      body: `${params.businessName} a confirmé le stock pour ${params.itemName}. Touchez pour commander.`,
    };
  }
  return {
    title: 'Good news, it’s available',
    body: `${params.businessName} confirmed stock for ${params.itemName}. Tap to order.`,
  };
}

export function buildAvailabilityUnavailablePushCopy(params: {
  businessName: string;
  itemName: string;
  preferredLanguage?: string | null;
}): PushCopy {
  if (isFrench(params.preferredLanguage)) {
    return {
      title: `${params.businessName} a répondu`,
      body: `${params.itemName} est actuellement indisponible. Découvrez des articles similaires.`,
    };
  }
  return {
    title: `${params.businessName} replied`,
    body: `Sorry, ${params.itemName} is currently unavailable. See similar items.`,
  };
}

export function buildInquiryReminderPushCopy(params: {
  clientFirstName: string;
  itemName: string;
  preferredLanguage?: string | null;
}): PushCopy {
  const client = params.clientFirstName.trim() || (isFrench(params.preferredLanguage) ? 'Un client' : 'A shopper');
  if (isFrench(params.preferredLanguage)) {
    return {
      title: `${client} attend votre réponse`,
      body: `Rappel\u00A0: répondez à ${client} au sujet de ${params.itemName}.`,
    };
  }
  return {
    title: `${client} is waiting for your answer`,
    body: `Reminder: reply to ${client} about ${params.itemName}.`,
  };
}

export function buildInquiryAutoClosedPushCopy(params: {
  businessName: string;
  itemName: string;
  preferredLanguage?: string | null;
}): PushCopy {
  if (isFrench(params.preferredLanguage)) {
    return {
      title: 'Votre question est clôturée',
      body: `${params.businessName} n’a pas répondu dans les 24 heures pour ${params.itemName}. Découvrez des articles similaires.`,
    };
  }
  return {
    title: 'Your question has closed',
    body: `${params.businessName} didn’t reply within 24 hours about ${params.itemName}. Take a look at similar items.`,
  };
}

export function buildNewMessagePushCopy(params: {
  senderDisplayName: string;
  itemName: string;
  bodyPreview: string;
  preferredLanguage?: string | null;
}): PushCopy {
  if (isFrench(params.preferredLanguage)) {
    return {
      title: `${params.senderDisplayName} — ${params.itemName}`,
      body: params.bodyPreview,
    };
  }
  return {
    title: `${params.senderDisplayName} — ${params.itemName}`,
    body: params.bodyPreview,
  };
}
