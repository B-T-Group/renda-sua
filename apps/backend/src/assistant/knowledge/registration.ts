import type { KnowledgeLocale } from './types';

const APP_STORE = 'https://apps.apple.com/ca/app/rendasua/id6760085423';
const PLAY_STORE =
  'https://play.google.com/store/apps/details?id=com.rendasua.agent';
const WEB_SIGNUP = 'https://app.rendasua.com/signup';
const FOR_BUSINESS = 'https://www.rendasua.com/for-business';
const BECOME_AGENT = 'https://www.rendasua.com/become-a-delivery-agent';

const EN = `How to register on Rendasua (client, business, or agent):

Three personas:
- Client — buy goods, rent items, order food, pay, and track fulfilment.
- Business — sell products, rent out items, or run a restaurant menu online.
- Agent — deliver orders and grow a referral network of stores to earn.

Device guidance:
- On the website or in-app chat: prefer the store that matches their device (iPhone → App Store; Android → Google Play). If the device is unclear, share both store links and the website signup.
- On WhatsApp or other text-only channels: ask whether they use iPhone, Android, or the website before giving one primary link.
- App Store: ${APP_STORE}
- Google Play: ${PLAY_STORE}
- Website signup: ${WEB_SIGNUP} (clients can also use intent links such as /signup?intent=agent for agents). The signup chooser offers Buy, Sell, Restaurant, Rent out, and Agent.
- Restaurant signup: choose Restaurant on the signup chooser, or open /signup?intent=business_restaurant (short alias /signup?intent=restaurant). That creates a selling business and marks the first location as a restaurant. The /for-business page also has a Get started as a restaurant button.

Client (buy / rent / food):
1. Create an account on the website or in the Rendasua app.
2. Choose the Client role when asked.
3. Add a delivery or pickup address when you shop.
Primary shopping markets to mention when guiding shoppers: Cameroon (CM), Gabon (GA), and Canada. For live country lists always use the country tools. Other countries may be open to exports rather than local shopping — see the exports topic.

Business (sell / rent out / restaurant):
1. Download the app or open ${FOR_BUSINESS} / website signup and create an account as a business. Restaurants can start from the Restaurant choice on signup, /signup?intent=business_restaurant (short alias /signup?intent=restaurant), or the restaurant button on ${FOR_BUSINESS}. The first location is then a restaurant.
2. Provide first name, last name, and email.
3. Sign the contract in the app.
4. Add your first products (or menu / rental listings).
5. Set up payouts: if you are in Africa, confirm you can receive mobile money; otherwise set up a bank account via Stripe Connect so you can receive payments.
Businesses should use the app (not only the website) so order notifications arrive. More seller detail: seller_faq topic. Offices and contacts are in seller_faq and company_locations.

Agent (deliver + network):
1. Download the app or open ${BECOME_AGENT} / signup with agent intent.
2. Create an account and select Delivery Agent.
3. Complete onboarding in the app.
4. Sign the Independent Representative Agreement before claiming work or receiving offers. Agents who already signed an earlier agent agreement stay eligible.
Agents also earn by referring new stores — see agent_faq.

Enterprise / larger merchants:
We need: first name, last name, email; signed contract; products added; and payout readiness (mobile money receivable in Africa, or a Stripe bank account for card-rail markets). The team can walk them through setup and a test sale — use support_contact or seller_faq contacts when they want a human.

Do not invent markets, fees, or commission rates here. Point sellers to seller_faq and agents to agent_faq for money facts.`;

const FR = `Comment s'inscrire sur Rendasua (client, commerce ou agent) :

Trois profils :
- Client — acheter, louer, commander à manger, payer et suivre la remise.
- Commerce — vendre, louer des articles, ou publier un menu de restaurant en ligne.
- Agent — livrer des commandes et développer un réseau de magasins parrainés pour gagner.

Appareil :
- Sur le site ou dans le chat de l'application : privilégiez le magasin d'applications qui correspond à l'appareil (iPhone → App Store ; Android → Google Play). Si l'appareil n'est pas clair, donnez les deux liens et l'inscription web.
- Sur WhatsApp ou un canal texte seul : demandez s'ils utilisent iPhone, Android ou le site web avant de donner un lien principal.
- App Store : ${APP_STORE}
- Google Play : ${PLAY_STORE}
- Inscription web : ${WEB_SIGNUP} (les agents peuvent aussi utiliser /signup?intent=agent). Le choix d'inscription propose Acheter, Vendre, Restaurant, Mettre en location et Agent.
- Inscription restaurant : choisir Restaurant, ou ouvrir /signup?intent=business_restaurant (alias court /signup?intent=restaurant). Cela crée un commerce qui vend et marque le premier établissement comme restaurant. La page /for-business a aussi un bouton pour commencer en tant que restaurant.

Client (achat / location / repas) :
1. Créez un compte sur le site ou dans l'application Rendasua.
2. Choisissez le rôle Client.
3. Ajoutez une adresse de livraison ou de retrait quand vous commandez.
Marchés d'achat prioritaires à citer pour guider les acheteurs : Cameroun (CM), Gabon (GA) et Canada. Pour la liste live des pays, utilisez toujours les outils pays. D'autres pays peuvent être ouverts à l'export plutôt qu'à l'achat local — voir le sujet exports.

Commerce (vente / location / restaurant) :
1. Téléchargez l'application ou ouvrez ${FOR_BUSINESS} / l'inscription web et créez un compte commerce. Les restaurants peuvent commencer par le choix Restaurant, /signup?intent=business_restaurant (alias court /signup?intent=restaurant), ou le bouton restaurant sur ${FOR_BUSINESS}. Le premier établissement est alors un restaurant.
2. Indiquez prénom, nom et e-mail.
3. Signez le contrat dans l'application.
4. Ajoutez vos premiers produits (ou menu / annonces de location).
5. Configurez les paiements : en Afrique, confirmez que vous pouvez recevoir le mobile money ; sinon configurez un compte bancaire via Stripe Connect pour recevoir les paiements.
Les commerces doivent utiliser l'application (pas seulement le site) pour recevoir les notifications de commandes. Détails vendeur : sujet seller_faq. Bureaux et contacts dans seller_faq et company_locations.

Agent (livraison + réseau) :
1. Téléchargez l'application ou ouvrez ${BECOME_AGENT} / l'inscription avec l'intention agent.
2. Créez un compte et sélectionnez Agent de livraison.
3. Terminez l'onboarding dans l'application.
4. Signez le contrat de représentant indépendant avant de prendre des courses ou de recevoir des offres. Les agents qui ont déjà signé un contrat agent antérieur restent éligibles.
Les agents gagnent aussi en parrainant de nouveaux magasins — voir agent_faq.

Entreprise / grands commerces :
Nous avons besoin de : prénom, nom, e-mail ; contrat signé ; produits ajoutés ; et capacité de paiement (mobile money recevable en Afrique, ou compte bancaire Stripe pour les marchés carte). L'équipe peut accompagner la configuration et une vente d'essai — utilisez support_contact ou les contacts seller_faq pour un humain.

N'inventez ni marchés, ni frais, ni taux de commission ici. Orientez les vendeurs vers seller_faq et les agents vers agent_faq pour les faits monétaires.`;

export function getRegistrationKnowledge(locale: KnowledgeLocale): string {
  return locale === 'fr' ? FR : EN;
}
