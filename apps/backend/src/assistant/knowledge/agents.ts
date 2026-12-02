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
3. Complete onboarding in the app (identity and payout setup as shown there), then start accepting delivery requests near you.
Flexible hours; no fixed shifts or minimum hours described on the agent landing page. Secure delivery PIN, in-app navigation, chat with businesses and customers, and earnings history are part of the agent experience.

Delivery earnings:
- The customer pays the delivery fee to the courier side of the order.
- The delivering agent keeps 80% of the base delivery fee and 80% of the per-km fee; Rendasua keeps the remainder (before any partner delivery share).
- Exact trip amounts appear in the agent Money / Deliveries views in the app. Do not invent fee tables or city rates.

Network / referral earn (bringing stores onto Rendasua):
- Agents earn not only by delivering, but by referring new businesses with their referral code.
- When a referred merchant completes qualifying sales, the referring agent can earn referral compensation tracked in the app (Money → Commissions).
- Documented structure in Cameroon/Gabon-style XAF markets (legacy plan when the portfolio commission flag is off): a one-time first-sale bonus when a referred shop’s sale crosses 2,500 XAF — 7,500 XAF if someone other than the referring agent bought that crossing sale, or 5,000 XAF if the referring agent’s own purchase crossed the threshold — plus 1% of referred sales under that plan. Canada uses 25 CAD for that first-sale bonus either way under the documented Canada rule.
- Agents can enter a forgotten referral code in Profile within 30 days of signup; then it locks. Rewards apply only to activity after the code is applied.
- Newer portfolio-style commission grids may replace the 1% / first-sale bonus in some environments when enabled; if the customer asks which plan they are on, tell them to check Money in the app or escalate rather than guessing.

Concrete example (illustrative with documented XAF first-sale + 1% structure):
Suppose you refer Boutique Marie with your code. Marie lists products and later a customer (not you) completes the sale that crosses 2,500 XAF. Under the documented XAF first-sale rule you can earn the 7,500 XAF first-sale bonus for that crossing sale, and ongoing 1% of her later referred sales under that same plan — amounts land in your agent commissions view. Separately, when you deliver Marie’s customer orders, you keep 80% of those delivery fees. Exact balances and eligibility always follow what the app shows for your market.

If a number is not in this FAQ or the app, do not invent it — say we will confirm and use request_human_support when needed.`;

const FR = `FAQ agent — rejoindre, livrer et développer un réseau de magasins :

Page principale : partagez toujours ${BECOME_AGENT} quand on demande les avantages d'être agent, pourquoi devenir livreur, les bénéfices agent, un aperçu des gains de livraison, ou la commission / le réseau agent. Répondez brièvement avec cette FAQ, puis orientez vers cette page pour le pitch complet et l'inscription.

Comment rejoindre :
1. Ouvrez ${BECOME_AGENT} ou téléchargez l'application Rendasua (App Store : ${APP_STORE} ; Google Play : ${PLAY_STORE}).
2. Créez un compte et sélectionnez Agent de livraison (l'inscription web avec intention agent est aussi disponible).
3. Terminez l'onboarding dans l'application (identité et paiements comme indiqué), puis acceptez des livraisons près de vous.
Horaires flexibles ; pas d'horaires fixes ni d'heures minimales décrits sur la page agent. Code PIN de livraison, navigation dans l'app, chat avec commerces et clients, et historique des gains font partie de l'expérience.

Gains de livraison :
- Le client paie les frais de livraison côté livreur de la commande.
- L'agent livreur conserve 80 % des frais de base et 80 % des frais au km ; Rendasua conserve le reste (avant toute part partenaire).
- Les montants exacts par course apparaissent dans Argent / Livraisons dans l'application. N'inventez pas de grilles de frais urbains.

Gains réseau / parrainage (faire entrer des magasins) :
- Les agents gagnent aussi en parrainant de nouveaux commerces avec leur code de parrainage.
- Quand un commerce parrainé réalise des ventes éligibles, l'agent référent peut recevoir une compensation de parrainage suivie dans l'app (Argent → Commissions).
- Structure documentée sur les marchés XAF type Cameroun/Gabon (plan historique lorsque le drapeau portfolio est désactivé) : bonus unique de première vente quand la vente d'un magasin parrainé dépasse 2 500 XAF — 7 500 XAF si quelqu'un d'autre que l'agent référent a acheté cette vente seuil, ou 5 000 XAF si c'est l'achat de l'agent référent qui a franchi le seuil — plus 1 % des ventes parrainées sous ce plan. Au Canada, le bonus de première vente documenté est 25 CAD dans les deux cas.
- Les agents peuvent saisir un code oublié dans Profil dans les 30 jours suivant l'inscription ; ensuite il est verrouillé. Les récompenses ne portent que sur l'activité après l'application du code.
- Des grilles portfolio plus récentes peuvent remplacer le 1 % / bonus de première vente dans certains environnements lorsqu'elles sont activées ; si le client demande quel plan s'applique, orientez-le vers Argent dans l'app ou escaladez plutôt que de deviner.

Exemple concret (illustratif avec la structure XAF documentée) :
Vous parrainez Boutique Marie avec votre code. Marie publie des produits, puis un client (pas vous) réalise la vente qui dépasse 2 500 XAF. Sous la règle XAF de première vente documentée, vous pouvez gagner le bonus de 7 500 XAF pour cette vente seuil, puis 1 % de ses ventes parrainées suivantes sous le même plan — les montants apparaissent dans vos commissions agent. Séparément, quand vous livrez les commandes de Marie, vous gardez 80 % de ces frais de livraison. Les soldes et l'éligibilité suivent toujours ce que l'application affiche pour votre marché.

Si un chiffre n'est pas dans cette FAQ ou dans l'app, ne l'inventez pas — dites que nous confirmerons et utilisez request_human_support au besoin.`;

export function getAgentFaqKnowledge(locale: KnowledgeLocale): string {
  return locale === 'fr' ? FR : EN;
}
