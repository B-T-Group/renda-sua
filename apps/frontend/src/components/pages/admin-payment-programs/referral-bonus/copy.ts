import { useTranslation } from 'react-i18next';

const COPY = {
  "title": [
    "Referral bonuses",
    "Bonus de parrainage"
  ],
  "intro": [
    "Pay agents and businesses a fixed cash bonus for each new business they refer during a set period.",
    "Versez aux agents et aux commerces un bonus fixe pour chaque nouveau commerce parrainé sur une période donnée."
  ],
  "create": [
    "New referral bonus",
    "Nouveau bonus de parrainage"
  ],
  "empty": [
    "No referral bonus campaigns yet.",
    "Aucune campagne de bonus de parrainage pour l’instant."
  ],
  "noMarkets": [
    "No market currently supports Mobile Money payouts.",
    "Aucun marché ne prend en charge les paiements Mobile Money pour le moment."
  ],
  "failed": [
    "Something went wrong. Try again.",
    "Une erreur est survenue. Réessayez."
  ],
  "retry": [
    "Try again",
    "Réessayer"
  ],
  "back": [
    "All referral bonuses",
    "Tous les bonus de parrainage"
  ],
  "open": [
    "Open",
    "Ouvrir"
  ],
  "edit": [
    "Edit",
    "Modifier"
  ],
  "cancel": [
    "Cancel",
    "Annuler"
  ],
  "previous": [
    "Back",
    "Retour"
  ],
  "next": [
    "Continue",
    "Continuer"
  ],
  "saveDraft": [
    "Save draft",
    "Enregistrer le brouillon"
  ],
  "saved": [
    "Draft saved.",
    "Brouillon enregistré."
  ],
  "delete": [
    "Delete draft",
    "Supprimer le brouillon"
  ],
  "deleteTitle": [
    "Delete this draft?",
    "Supprimer ce brouillon\u00a0?"
  ],
  "deleteBody": [
    "This can’t be undone.",
    "Cette action est définitive."
  ],
  "campaign": [
    "Campaign",
    "Campagne"
  ],
  "status": [
    "Status",
    "Statut"
  ],
  "s_draft": [
    "Draft",
    "Brouillon"
  ],
  "s_scheduled": [
    "Scheduled",
    "Programmée"
  ],
  "s_live": [
    "Live",
    "En cours"
  ],
  "s_ended": [
    "Ended",
    "Terminée"
  ],
  "e_expired": [
    "Reached its end date",
    "Date de fin atteinte"
  ],
  "e_budget_exhausted": [
    "Budget used up",
    "Budget épuisé"
  ],
  "e_stopped": [
    "Stopped by an admin",
    "Arrêtée par un admin"
  ],
  "stepSetup": [
    "Setup",
    "Configuration"
  ],
  "stepMessages": [
    "Messages",
    "Messages"
  ],
  "stepReview": [
    "Review & launch",
    "Vérifier et lancer"
  ],
  "whoTitle": [
    "Who can earn it",
    "Qui peut le gagner"
  ],
  "whoHelp": [
    "Everyone in this audience gets the announcement when the campaign starts.",
    "Toute cette audience reçoit l’annonce au début de la campagne."
  ],
  "name": [
    "Internal name",
    "Nom interne"
  ],
  "market": [
    "Market",
    "Marché"
  ],
  "currency": [
    "Currency",
    "Devise"
  ],
  "audience": [
    "Audience",
    "Audience"
  ],
  "agents": [
    "Agents",
    "Agents"
  ],
  "businesses": [
    "Businesses",
    "Commerces"
  ],
  "agent": [
    "Agent",
    "Agent"
  ],
  "business": [
    "Business",
    "Commerce"
  ],
  "people": [
    "{{n}} people",
    "{{n}} personnes"
  ],
  "dualNote": [
    "Someone who is both an agent and a business owner takes part as an agent only.",
    "Une personne à la fois agent et commerçant participe uniquement en tant qu’agent."
  ],
  "bonusTitle": [
    "Bonus and dates",
    "Bonus et dates"
  ],
  "tzHelp": [
    "Times are in the market’s time zone ({{tz}}).",
    "Les heures sont dans le fuseau du marché ({{tz}})."
  ],
  "amount": [
    "Bonus per business",
    "Bonus par commerce"
  ],
  "starts": [
    "Starts",
    "Début"
  ],
  "ends": [
    "Ends",
    "Fin"
  ],
  "agentNote": [
    "Agents get this on top of their 10% of Rendasua’s net profit.",
    "Les agents le reçoivent en plus de leurs 10\u00a0% du bénéfice net de Rendasua."
  ],
  "bizNote": [
    "Businesses get only this bonus, not the 10% commission.",
    "Les commerces reçoivent uniquement ce bonus, pas la commission de 10\u00a0%."
  ],
  "payoutNote": [
    "Paid to the referrer’s verified Mobile Money number. With no number, a withdrawal PIN or a failed transfer, it stays in their Rendasua wallet.",
    "Versé sur le numéro Mobile Money vérifié du parrain. Sans numéro, avec un code PIN de retrait ou en cas d’échec du transfert, il reste sur son portefeuille Rendasua."
  ],
  "budgetTitle": [
    "Budget and limits",
    "Budget et limites"
  ],
  "budgetHelp": [
    "The campaign stops as soon as the remaining budget can’t cover another bonus.",
    "La campagne s’arrête dès que le budget restant ne couvre plus un bonus."
  ],
  "budget": [
    "Total budget",
    "Budget total"
  ],
  "covers": [
    "Covers {{n}} bonuses",
    "Couvre {{n}} bonus"
  ],
  "cap": [
    "Max bonuses per referrer",
    "Bonus max par parrain"
  ],
  "capHelp": [
    "Leave empty for no limit",
    "Laissez vide pour ne pas limiter"
  ],
  "capUpTo": [
    "Up to {{amount}} each",
    "Jusqu’à {{amount}} chacun"
  ],
  "noLimit": [
    "No limit",
    "Sans limite"
  ],
  "minItems": [
    "Approved items required",
    "Articles validés requis"
  ],
  "itemsHelp": [
    "Each with at least one photo",
    "Chacun avec au moins une photo"
  ],
  "remaining": [
    "{{amount}} left",
    "{{amount}} restants"
  ],
  "spent": [
    "{{n}} paid or committed · {{left}} left",
    "{{n}} versés ou engagés · {{left}} restants"
  ],
  "rulesTitle": [
    "Fraud protection",
    "Protection contre la fraude"
  ],
  "rule1": [
    "The business must sign its contract and have the required approved items before the campaign ends.",
    "Le commerce doit signer son contrat et avoir le nombre requis d’articles validés avant la fin de la campagne."
  ],
  "rule2": [
    "One bonus per business, phone number and Mobile Money number. Self-referrals and linked accounts are blocked.",
    "Un seul bonus par commerce, numéro de téléphone et numéro Mobile Money. L’auto-parrainage et les comptes liés sont bloqués."
  ],
  "review": [
    "Admin approval for each bonus",
    "Approbation d’un admin pour chaque bonus"
  ],
  "always": [
    "Always required",
    "Toujours requise"
  ],
  "reviewHelp": [
    "Always required. You approve each referral on the campaign page before it’s paid. Approvals must happen before the campaign ends.",
    "Toujours requise. Vous approuvez chaque parrainage sur la page de la campagne avant le paiement. Les approbations doivent avoir lieu avant la fin de la campagne."
  ],
  "yes": [
    "Yes",
    "Oui"
  ],
  "no": [
    "No",
    "Non"
  ],
  "summary": [
    "Summary",
    "Résumé"
  ],
  "reach": [
    "Estimated reach",
    "Portée estimée"
  ],
  "runs": [
    "Runs",
    "Période"
  ],
  "pushTitle": [
    "Push notification",
    "Notification push"
  ],
  "pushHelp": [
    "Each person gets it in their language. Use {{amount}} and {{deadline}} to insert the campaign values. It also appears in their notifications.",
    "Chaque personne la reçoit dans sa langue. Utilisez {{amount}} et {{deadline}} pour insérer les valeurs de la campagne. Elle apparaît aussi dans ses notifications."
  ],
  "forAgents": [
    "For agents",
    "Pour les agents"
  ],
  "forBusinesses": [
    "For businesses",
    "Pour les commerces"
  ],
  "msgTitle": [
    "Title",
    "Titre"
  ],
  "msgBody": [
    "Message",
    "Message"
  ],
  "preview": [
    "Preview",
    "Aperçu"
  ],
  "waTitle": [
    "Also send on WhatsApp",
    "Envoyer aussi sur WhatsApp"
  ],
  "waHelp": [
    "Uses a fixed template that Meta must approve first. If it isn’t approved, people still get the push notification.",
    "Utilise un modèle fixe que Meta doit d’abord approuver. S’il n’est pas approuvé, les personnes reçoivent quand même la notification push."
  ],
  "waButton": [
    "Open in app",
    "Ouvrir dans l’app"
  ],
  "reviewTitle": [
    "Check before launching",
    "Vérifiez avant de lancer"
  ],
  "frozen": [
    "After launch you can’t change the terms or messages. Only businesses that sign up after launch count.",
    "Après le lancement, vous ne pouvez plus modifier les conditions ni les messages. Seuls les commerces inscrits après le lancement comptent."
  ],
  "launch": [
    "Launch campaign",
    "Lancer la campagne"
  ],
  "launchTitle": [
    "Launch this campaign?",
    "Lancer cette campagne\u00a0?"
  ],
  "launchBody": [
    "About {{n}} people will be notified. Rendasua may pay out up to {{amount}}.",
    "Environ {{n}} personnes seront notifiées. Rendasua pourra verser jusqu’à {{amount}}."
  ],
  "launched": [
    "Campaign launched.",
    "Campagne lancée."
  ],
  "stop": [
    "Stop campaign",
    "Arrêter la campagne"
  ],
  "stopTitle": [
    "Stop this campaign now?",
    "Arrêter cette campagne maintenant\u00a0?"
  ],
  "stopBody": [
    "No new bonuses will be earned, including for referrals waiting for approval. Bonuses already approved are still paid. You can’t restart it.",
    "Aucun nouveau bonus ne sera gagné, y compris pour les parrainages en attente d’approbation. Les bonus déjà approuvés seront versés. Vous ne pourrez pas la relancer."
  ],
  "stopped": [
    "Campaign stopped.",
    "Campagne arrêtée."
  ],
  "sent": [
    "Announcement: {{push}} push sent, {{wa}} WhatsApp sent, {{failed}} WhatsApp failed ({{total}} people).",
    "Annonce\u00a0: {{push}} push envoyés, {{wa}} WhatsApp envoyés, {{failed}} WhatsApp en échec ({{total}} personnes)."
  ],
  "referrals": [
    "Referrals",
    "Parrainages"
  ],
  "noReferrals": [
    "No referrals yet.",
    "Aucun parrainage pour l’instant."
  ],
  "referred": [
    "New business",
    "Nouveau commerce"
  ],
  "referrer": [
    "Referred by",
    "Parrainé par"
  ],
  "progress": [
    "Progress",
    "Progression"
  ],
  "actions": [
    "Actions",
    "Actions"
  ],
  "contract": [
    "Contract",
    "Contrat"
  ],
  "itemsCount": [
    "{{done}}/{{n}} items",
    "{{done}}/{{n}} articles"
  ],
  "st_contract": [
    "Contract missing",
    "Contrat manquant"
  ],
  "st_items": [
    "Adding items",
    "Ajout d’articles"
  ],
  "st_review": [
    "Waiting for approval",
    "En attente d’approbation"
  ],
  "st_qualified": [
    "Qualified",
    "Qualifié"
  ],
  "st_ineligible": [
    "Not eligible",
    "Non éligible"
  ],
  "st_missed": [
    "Not completed in time",
    "Non terminé à temps"
  ],
  "p_processing": [
    "Payment in progress",
    "Paiement en cours"
  ],
  "p_paid": [
    "Paid to Mobile Money",
    "Versé sur Mobile Money"
  ],
  "p_wallet": [
    "Paid to wallet",
    "Versé sur le portefeuille"
  ],
  "approve": [
    "Approve & pay",
    "Approuver et payer"
  ],
  "approveTitle": [
    "Approve {{business}}?",
    "Approuver {{business}}\u00a0?"
  ],
  "approveBody": [
    "{{amount}} will be paid to {{referrer}} now. This can’t be undone.",
    "{{amount}} seront versés maintenant à {{referrer}}. Cette action est définitive."
  ],
  "reject": [
    "Reject",
    "Refuser"
  ],
  "rejectTitle": [
    "Reject {{business}}?",
    "Refuser {{business}}\u00a0?"
  ],
  "reason": [
    "Reason (shown to the referrer)",
    "Motif (visible par le parrain)"
  ],
  "o_reserved": [
    "Approved. The payment is on its way.",
    "Approuvé. Le paiement est en cours."
  ],
  "o_rejected": [
    "Referral rejected.",
    "Parrainage refusé."
  ],
  "o_other": [
    "Approved, but no bonus was paid ({{why}}).",
    "Approuvé, mais aucun bonus n’a été versé ({{why}})."
  ],
  "o_closed": [
    "campaign closed",
    "campagne fermée"
  ],
  "o_duplicate": [
    "already paid",
    "déjà payé"
  ],
  "o_not_qualified": [
    "no longer qualifies",
    "n’est plus éligible"
  ],
  "o_referrer_cap": [
    "referrer limit reached",
    "limite du parrain atteinte"
  ],
  "o_budget_exhausted": [
    "budget used up",
    "budget épuisé"
  ],
  "r_outside_window": [
    "Outside the campaign dates",
    "Hors des dates de la campagne"
  ],
  "r_wrong_market": [
    "Different market",
    "Autre marché"
  ],
  "r_persona_not_targeted": [
    "Referrer not in audience",
    "Parrain hors audience"
  ],
  "r_inactive_account": [
    "Inactive account",
    "Compte inactif"
  ],
  "r_suspended": [
    "Business suspended",
    "Commerce suspendu"
  ],
  "r_self_referral": [
    "Self-referral or linked account",
    "Auto-parrainage ou compte lié"
  ],
  "r_duplicate_identity": [
    "Phone number already rewarded",
    "Numéro déjà récompensé"
  ],
  "r_rejected": [
    "Rejected",
    "Refusé"
  ],
  "r_referrer_cap": [
    "Referrer limit reached",
    "Limite du parrain atteinte"
  ],
  "v_name": [
    "Enter a name.",
    "Saisissez un nom."
  ],
  "v_audience": [
    "Choose agents, businesses or both.",
    "Choisissez les agents, les commerces ou les deux."
  ],
  "v_amount": [
    "Enter a whole bonus amount up to 1,000,000.",
    "Saisissez un montant entier jusqu’à 1 000 000."
  ],
  "v_budget": [
    "The budget must be a whole amount that covers at least one bonus (max 100,000,000).",
    "Le budget doit être un montant entier couvrant au moins un bonus (max 100 000 000)."
  ],
  "v_items": [
    "Required items must be between 1 and 100.",
    "Le nombre d’articles doit être entre 1 et 100."
  ],
  "v_cap": [
    "The limit per referrer must be between 1 and 1000, or empty.",
    "La limite par parrain doit être entre 1 et 1000, ou vide."
  ],
  "v_dates": [
    "The end must be after the start and in the future.",
    "La fin doit être après le début et dans le futur."
  ],
  "v_copy": [
    "Fill in every title and message.",
    "Remplissez chaque titre et message."
  ],
  "v_placeholder": [
    "Only {{amount}} and {{deadline}} can be used inside braces.",
    "Seuls {{amount}} et {{deadline}} peuvent être utilisés entre accolades."
  ],
  "reviewAction": [
    "Review",
    "Examiner"
  ],
  "viewAction": [
    "View",
    "Voir"
  ],
  "close": [
    "Close",
    "Fermer"
  ],
  "rv_category": [
    "Category",
    "Catégorie"
  ],
  "rv_location": [
    "Location",
    "Lieu"
  ],
  "rv_signedUp": [
    "Signed up",
    "Inscription"
  ],
  "rv_signed": [
    "Signed",
    "Signé"
  ],
  "rv_signedOn": [
    "Signed {{date}}",
    "Signé le {{date}}"
  ],
  "rv_unsigned": [
    "Not signed",
    "Non signé"
  ],
  "rv_code": [
    "Referral code",
    "Code de parrainage"
  ],
  "rv_items": [
    "Approved items",
    "Articles approuvés"
  ],
  "rv_store": [
    "Open store page",
    "Ouvrir la boutique"
  ],
  "rv_noStore": [
    "Store page not public yet",
    "Boutique pas encore publique"
  ],
  "rv_restaurant": [
    "Restaurant",
    "Restaurant"
  ],
  "rv_sell_items": [
    "Sells items",
    "Vente d’articles"
  ],
  "rv_rent_items": [
    "Rents items",
    "Location d’articles"
  ],
  "rv_both": [
    "Sells and rents items",
    "Vente et location d’articles"
  ],
  "rv_itemsTitle": [
    "Items ({{n}})",
    "Articles ({{n}})"
  ],
  "rv_itemsHelp": [
    "Select a photo to enlarge it.",
    "Sélectionnez une photo pour l’agrandir."
  ],
  "rv_noItems": [
    "This business hasn’t added any items yet.",
    "Ce commerce n’a encore ajouté aucun article."
  ],
  "rv_more": [
    "Show more items",
    "Afficher plus d’articles"
  ],
  "rv_client": [
    "Client price",
    "Prix client"
  ],
  "rv_net": [
    "Business net",
    "Net commerce"
  ],
  "rv_img1": [
    "1 photo",
    "1 photo"
  ],
  "rv_imgs": [
    "{{n}} photos",
    "{{n}} photos"
  ],
  "rv_noImg": [
    "No photo",
    "Aucune photo"
  ],
  "rv_hidden": [
    "Hidden",
    "Masqué"
  ],
  "rv_enlarge": [
    "Enlarge photo of {{name}}",
    "Agrandir la photo de {{name}}"
  ],
  "m_approved": [
    "Approved",
    "Approuvé"
  ],
  "m_pending": [
    "Pending review",
    "En attente"
  ],
  "m_ai_reviewing": [
    "In AI review",
    "Vérification IA"
  ],
  "m_proposal_pending": [
    "Waiting on seller",
    "En attente du vendeur"
  ],
  "m_draft": [
    "Draft",
    "Brouillon"
  ],
  "m_rejected": [
    "Rejected",
    "Refusé"
  ],
  "g_prev": [
    "Previous photo",
    "Photo précédente"
  ],
  "g_next": [
    "Next photo",
    "Photo suivante"
  ],
  "g_zoomIn": [
    "Zoom in",
    "Zoomer"
  ],
  "g_zoomOut": [
    "Zoom out",
    "Dézoomer"
  ],
  "g_count": [
    "{{i}} of {{n}}",
    "{{i}} sur {{n}}"
  ],
  "g_before": [
    "Show photo before enhancement",
    "Voir la photo avant retouche"
  ],
  "g_after": [
    "Show enhanced photo",
    "Voir la photo retouchée"
  ],
  "g_broken": [
    "This photo can’t be displayed here.",
    "Cette photo ne peut pas s’afficher ici."
  ],
  "g_open": [
    "Open photo",
    "Ouvrir la photo"
  ],
  "rv_decision_approved": [
    "Approved",
    "Approuvé"
  ],
  "rv_decision_rejected": [
    "Rejected",
    "Refusé"
  ],
  "rv_by": [
    "by {{name}}",
    "par {{name}}"
  ],
  "rv_wait": [
    "You can approve once the contract is signed and {{n}} items are approved.",
    "Vous pourrez approuver une fois le contrat signé et {{n}} articles approuvés."
  ],
  "rj_help": [
    "Pick one or more reasons.",
    "Choisissez un ou plusieurs motifs."
  ],
  "rj_note": [
    "Note (optional)",
    "Note (facultatif)"
  ],
  "rj_noteRequired": [
    "Note (required if you pick no reason)",
    "Note (obligatoire sans motif choisi)"
  ],
  "rj_warn": [
    "{{referrer}} will be notified and will see these reasons and your note. The business isn’t notified. This can’t be undone.",
    "{{referrer}} recevra une notification et verra ces motifs ainsi que votre note. Le commerce n’est pas averti. Cette action est définitive."
  ],
  "rj_confirm": [
    "Reject referral",
    "Refuser le parrainage"
  ],
  "rj_back": [
    "Back to details",
    "Retour aux détails"
  ],
  "sending": [
    "Sending the announcement… {{total}} people so far.",
    "Envoi de l’annonce en cours… {{total}} personnes pour l’instant."
  ],
  "rj_images_blurry": [
    "Images blurry",
    "Images floues"
  ],
  "rj_images_unclear": [
    "Images not clear or not showing the product",
    "Images peu claires ou ne montrant pas le produit"
  ],
  "rj_prices_off": [
    "Prices don’t seem right",
    "Les prix semblent incorrects"
  ],
  "rj_duplicate_or_fake": [
    "Looks like a duplicate or fake business",
    "Commerce en double ou fictif"
  ],
  "rj_self_referral": [
    "Self-referral or same owner",
    "Auto-parrainage ou même propriétaire"
  ],
  "rj_listing_rules": [
    "Items don’t meet listing rules",
    "Articles non conformes aux règles"
  ]
} as const;

export type CopyKey = keyof typeof COPY;
export type Lang = 'en' | 'fr';
export type Tr = (key: CopyKey, vars?: Record<string, string | number>) => string;

export const hasCopy = (key: string): key is CopyKey => Object.prototype.hasOwnProperty.call(COPY, key);

export function translator(lang: Lang): Tr {
  return (key, vars = {}) =>
    COPY[key][lang === 'fr' ? 1 : 0].replace(/\{\{(\w+)\}\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));
}

export function useBonusCopy(): { tr: Tr; lang: Lang } {
  const { i18n } = useTranslation();
  const lang: Lang = (i18n?.language || 'en').startsWith('fr') ? 'fr' : 'en';
  return { tr: translator(lang), lang };
}

/** Mirrors the Meta templates rs_referral_bounty and rs_referral_bounty_business. */
export const WHATSAPP_PREVIEW = {
  "agent": {
    "en": "Earn {{1}} for every business you bring to Rendasua! Your network can pay off, {{2}}. 🚀\n\nKnow a shop, restaurant or seller who should be selling online? Invite them to Rendasua with your code *{{3}}*.\n\nThey sign up, sign their contract and add at least {{4}} items with clear photos. Once we approve the business, you get *{{5}}* straight to your Mobile Money account.\n\n⏳ All steps must be done by *{{6}}*. The bonus budget is limited, so don’t wait.\n\nUpdate Rendasua to the latest version, then tap below to see how it works.\n\nTerms apply. Reply STOP to opt out.",
    "fr": "Gagnez {{1}} pour chaque commerce que vous amenez sur Rendasua\u00a0! Votre réseau peut vous rapporter, {{2}}. 🚀\n\nVous connaissez une boutique, un restaurant ou un vendeur qui devrait vendre en ligne\u00a0? Invitez ce commerce sur Rendasua avec votre code *{{3}}*.\n\nLe commerçant s’inscrit, signe son contrat et ajoute au moins {{4}} articles avec des photos nettes. Dès que nous validons le commerce, vous recevez *{{5}}* directement sur votre compte Mobile Money.\n\n⏳ Toutes les étapes doivent être terminées au plus tard le *{{6}}*. Le budget de l’offre est limité, n’attendez pas.\n\nMettez Rendasua à jour, puis touchez le bouton ci-dessous pour découvrir comment participer.\n\nConditions applicables. Répondez STOP pour vous désabonner."
  },
  "business": {
    "en": "Your business can earn {{1}} for every other business you bring to Rendasua, {{2}}! 🚀\n\nKnow a fellow shop owner, restaurant or supplier who should be selling online too? Recommend Rendasua and share your code *{{3}}*.\n\nThey sign up, sign their contract and add at least {{4}} items with clear photos. Once we approve their business, you get *{{5}}* straight to your Mobile Money account.\n\n⏳ All steps must be done by *{{6}}*. The bonus budget is limited, so don’t wait.\n\nUpdate Rendasua to the latest version, then tap below to see how it works.\n\nTerms apply. Reply STOP to opt out.",
    "fr": "Votre commerce peut gagner {{1}} pour chaque autre commerce que vous amenez sur Rendasua, {{2}}\u00a0! 🚀\n\nVous connaissez un autre commerçant, restaurateur ou fournisseur qui devrait aussi vendre en ligne\u00a0? Recommandez-lui Rendasua et partagez votre code *{{3}}*.\n\nIl s’inscrit, signe son contrat et ajoute au moins {{4}} articles avec des photos nettes. Dès que nous validons son commerce, vous recevez *{{5}}* directement sur votre compte Mobile Money.\n\n⏳ Toutes les étapes doivent être terminées au plus tard le *{{6}}*. Le budget de l’offre est limité, n’attendez pas.\n\nMettez Rendasua à jour, puis touchez le bouton ci-dessous pour découvrir comment participer.\n\nConditions applicables. Répondez STOP pour vous désabonner."
  }
};
