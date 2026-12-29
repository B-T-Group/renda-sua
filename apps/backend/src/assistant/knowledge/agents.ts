import type { KnowledgeLocale } from './types';

const APP_STORE = 'https://apps.apple.com/ca/app/rendasua/id6760085423';
const PLAY_STORE =
  'https://play.google.com/store/apps/details?id=com.rendasua.agent';
const BECOME_AGENT = 'https://www.rendasua.com/become-a-delivery-agent';

const EN = `Agent FAQ — join, deliver, and grow a store network:

Primary page: always share ${BECOME_AGENT} when someone asks about the advantages of being an agent, why join as a delivery agent, agent benefits, delivery earnings overview, or agent/network commission. Give a short answer from this FAQ, then point them to that page for the full pitch and signup.

How to join:
1. Open ${BECOME_AGENT} or download the Rendasua app (App Store: ${APP_STORE}; Google Play: ${PLAY_STORE}).
2. Create an account and select Delivery Agent as your role (web signup with agent intent is also available).
3. Complete onboarding in the app (identity and payout setup as shown there).
4. Sign the Independent Representative Agreement before claiming work or receiving offers. Choose English or French, fill ID type, ID number, issue date, and expiry, and pick one activity (Business Development Agent, Courier, or Both). The agreement is emailed for signature. Agents who already signed an earlier agent agreement stay eligible and do not need to sign again.
Flexible hours; no fixed shifts or minimum hours described on the agent landing page. Secure delivery PIN, in-app navigation, chat with businesses and customers, and earnings history are part of the agent experience.

Delivery earnings:
- The customer pays the delivery fee to the courier side of the order.
- The delivering agent keeps most of the delivery fee (documented share: 80%); Rendasua keeps the remainder (before any partner delivery share).
- Exact trip amounts appear in the agent Money / Deliveries views in the app. Do not invent fee tables or city rates.

Network / referral earn (bringing stores onto Rendasua):
- Agents earn not only by delivering, but by referring new businesses with their referral code.
- When a referred merchant completes qualifying sales, the referring agent can earn referral compensation tracked in the app (Money → Commissions), including an ongoing commission on referred sales under the documented plan for their market.
- Rendasua sometimes runs limited-time referral bonus campaigns: a fixed bonus per new business referred and approved before the deadline, sent to Mobile Money (or the wallet if that is not possible). It is on top of the usual commission, the budget is limited, and the exact amount and rules are in the app while a campaign is live.
- Agents can enter a forgotten referral code in Profile within 30 days of signup; then it locks. Rewards apply only to activity after the code is applied.
- Newer portfolio-style commission grids may apply in some environments when enabled; if the customer asks which plan they are on, tell them to check Money in the app or escalate rather than guessing.

Concrete example:
Suppose you refer Boutique Marie with your code. Marie lists products and later completes sales. Under the documented referral plan you can earn an ongoing commission on her referred sales — amounts land in your agent commissions view. Separately, when you deliver Marie’s customer orders, you keep most of those delivery fees. Exact balances and eligibility always follow what the app shows for your market.

If a number is not in this FAQ or the app, do not invent it — say we will confirm and use request_human_support when needed.`;

const FR = `FAQ agent — rejoindre, livrer et développer un réseau de magasins :

Page principale : partagez toujours ${BECOME_AGENT} quand on demande les avantages d'être agent, pourquoi devenir livreur, les bénéfices agent, un aperçu des gains de livraison, ou la commission / le réseau agent. Répondez brièvement avec cette FAQ, puis orientez vers cette page pour le pitch complet et l'inscription.

Comment rejoindre :
1. Ouvrez ${BECOME_AGENT} ou téléchargez l'application Rendasua (App Store : ${APP_STORE} ; Google Play : ${PLAY_STORE}).
2. Créez un compte et sélectionnez Agent de livraison (l'inscription web avec intention agent est aussi disponible).
3. Terminez l'onboarding dans l'application (identité et paiements comme indiqué).
4. Signez le contrat de représentant indépendant avant de prendre des courses ou de recevoir des offres. Choisissez l'anglais ou le français, indiquez le type de pièce, le numéro, la date de délivrance et la date d'expiration, et choisissez une activité (agent de développement commercial, livreur, ou les deux). Le contrat est envoyé par e-mail pour signature. Les agents qui ont déjà signé un contrat agent antérieur restent éligibles et n'ont pas à signer à nouveau.
Horaires flexibles ; pas d'horaires fixes ni d'heures minimales décrits sur la page agent. Code PIN de livraison, navigation dans l'app, chat avec commerces et clients, et historique des gains font partie de l'expérience.

Gains de livraison :
- Le client paie les frais de livraison côté livreur de la commande.
- L'agent livreur conserve la majeure partie des frais de livraison (part documentée : 80 %) ; Rendasua conserve le reste (avant toute part partenaire).
- Les montants exacts par course apparaissent dans Argent / Livraisons dans l'application. N'inventez pas de grilles de frais urbains.

Gains réseau / parrainage (faire entrer des magasins) :
- Les agents gagnent aussi en parrainant de nouveaux commerces avec leur code de parrainage.
- Quand un commerce parrainé réalise des ventes éligibles, l'agent référent peut recevoir une compensation de parrainage suivie dans l'app (Argent → Commissions), y compris une commission continue sur les ventes parrainées selon le plan documenté de son marché.
- Rendasua organise parfois des campagnes de bonus de parrainage à durée limitée : un bonus fixe par nouveau commerce parrainé et validé avant l'échéance, envoyé sur Mobile Money (ou sur le portefeuille si ce n'est pas possible). Il s'ajoute à la commission habituelle, le budget est limité, et le montant et les règles exacts sont dans l'app pendant la campagne.
- Les agents peuvent saisir un code oublié dans Profil dans les 30 jours suivant l'inscription ; ensuite il est verrouillé. Les récompenses ne portent que sur l'activité après l'application du code.
- Des grilles portfolio plus récentes peuvent s'appliquer dans certains environnements lorsqu'elles sont activées ; si le client demande quel plan s'applique, orientez-le vers Argent dans l'app ou escaladez plutôt que de deviner.

Exemple concret :
Vous parrainez Boutique Marie avec votre code. Marie publie des produits, puis réalise des ventes. Sous le plan de parrainage documenté, vous pouvez gagner une commission continue sur ses ventes parrainées — les montants apparaissent dans vos commissions agent. Séparément, quand vous livrez les commandes de Marie, vous gardez la majeure partie de ces frais de livraison. Les soldes et l'éligibilité suivent toujours ce que l'application affiche pour votre marché.

Si un chiffre n'est pas dans cette FAQ ou dans l'app, ne l'inventez pas — dites que nous confirmerons et utilisez request_human_support au besoin.`;

export function getAgentFaqKnowledge(locale: KnowledgeLocale): string {
  return locale === 'fr' ? FR : EN;
}
