import type { KnowledgeTopic } from './assistant.types';

/** Guest questions that need an account. Public shopping questions do not match. */
export function guestAsksForPersonalData(text: string): boolean {
  const normalized = text.trim();
  if (!normalized) return false;
  if (PERSONAL_PHRASE.test(normalized)) return true;
  return POSSESSIVE.test(normalized) && PERSONAL_NOUN.test(normalized);
}

export type StaticKnowledgeTopic = Extract<
  KnowledgeTopic,
  | 'what_we_offer'
  | 'support_contact'
  | 'seller_faq'
  | 'registration'
  | 'services_overview'
  | 'exports'
  | 'agent_faq'
  | 'rentals'
  | 'shopping_food'
>;

export function staticKnowledgeTopic(text: string): StaticKnowledgeTopic | null {
  if (AGENT.test(text)) return 'agent_faq';
  if (SELLER.test(text)) return 'seller_faq';
  if (EXPORTS.test(text)) return 'exports';
  if (RENTALS.test(text)) return 'rentals';
  if (SHOPPING_FOOD.test(text)) return 'shopping_food';
  if (REGISTRATION.test(text)) return 'registration';
  if (SERVICES.test(text)) return 'services_overview';
  if (OFFER.test(text)) return 'what_we_offer';
  if (CONTACT.test(text)) return 'support_contact';
  return null;
}

const PERSONAL_PHRASE =
  /\b(my orders|recent orders|my credits|credits do i have|my wallet|my addresses|my profile|my earnings|my deliveries|my store|my catalog|my bookings|mes commandes|commandes récentes|mes crédits|crédits ai-je|mon portefeuille|mes adresses|mon profil|mes gains|mes livraisons|ma boutique|mon catalogue|mes réservations)\b/i;

const POSSESSIVE = /\b(my|mes|mon|ma)\b/i;

const PERSONAL_NOUN =
  /\b(order|orders|commande|commandes|credit|credits|crédit|crédits|address|addresses|adresse|adresses|profile|profil|wallet|portefeuille|earning|earnings|gain|gains|deliveries|livraisons|boutique|catalog|catalogue|booking|bookings|réservation|réservations)\b/i;

const SELLER =
  /\b(commission|15 premi[eè]res ventes|first 15 sales|devenir (un )?(vendeur|restaurant|marchand|partenaire)|se d[eé]sabonner|qu['’]est-ce que (je gagne|vous y gagnez)|frais mensuels?|how much do you (take|charge)|your commission|votre (commission|pourcentage)|join as a (seller|restaurant|merchant)|sign up (my |a )?(store|restaurant|business)|enterprise (onboarding|account|seller)|grand commerce|ouvrir (une |ma )?boutique)\b/i;

const AGENT =
  /\b(become (a |an )?(delivery )?agent|join as (a |an )?(delivery )?agent|devenir (un )?agent|livreur|delivery agent|agent (network|referral|earnings|faq|commission|benefits?)|advantages? of (being )?(an )?agent|why (become|be) (a |an )?(delivery )?agent|avantages? (d['’]être |de (devenir )?|du )?agent|parrainage (agent|livreur)|réseau (d['’])?agents?|bring(ing)? (stores|shops|merchants)|referral (network|code) for agents?)\b/i;

const REGISTRATION =
  /\b(how (do|can) i (register|sign up|join|download)|register|sign up|create (an )?account|download (the )?app|m['’]inscrire|s['’]inscrire|cr[eé]er (un )?compte|t[eé]l[eé]charger (l['’])?app(lication)?|comment (m['’]inscrire|s['’]inscrire|rejoindre)|which (device|phone)|quel (appareil|t[eé]l[eé]phone)|app store|google play|play store)\b/i;

const SERVICES =
  /\b(what services|services (do you|you) offer|services overview|online shop|online restaurant|export(?:\/)?import|social media ads|publicit[eé]s? (sur )?(les )?r[eé]seaux|quels services|que proposez[- ]vous comme services)\b/i;

const EXPORTS =
  /\b(how (do|does) export|export (order|process|workflow)|exports? work|bon de commande|proforma|wire (transfer|payment)|virement (cad|export)|mes commandes export|my export orders|commande export)\b/i;

const RENTALS =
  /\b(how (do|does) (renting|rental|rentals)|how (do|can) i rent|rental process|what is renting|rentals? work|comment (ça |ca )?marche (la |une )?location|comment louer|processus (de )?location|qu['’]est-ce que (la )?location|location sur rendasua)\b/i;

const SHOPPING_FOOD =
  /\b(how (do|does) (shopping|food|ordering) work|how (do|can) i (shop|order food|buy)|shopping (process|vs food)|shop vs food|food (order )?process|how (do|does) (the )?shop work|comment (ça |ca )?marche (l['’])?(achat|boutique|food|commande)|comment (acheter|commander (à manger|de la nourriture))|magasin vs food|shop vs food|parcours (achat|food|nourriture))\b/i;

const OFFER =
  /\b(what does rendasua offer|what do you offer|what is rendasua|what are you|que propose rendasua|qu['’]est-ce que rendasua|c['’]est quoi rendasua)\b/i;

const CONTACT =
  /\b(how can i contact|how can you contact|contact us|contact you|comment (vous )?contacter|nous contacter|phone number|numéro de téléphone|adresse e-mail)\b/i;
