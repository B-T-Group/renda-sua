import type { KnowledgeLocale } from './types';

const EN = `Rendasua is a super app that brings three personas together: a client, an agent, and a business. We help people find the products they need and help stores reach those people.

What each persona does:
- Clients shop, rent, order food, pay, and follow the order until it arrives or they pick it up.
- Businesses get an online presence for the goods they sell, the things they rent out, and the meals they cook.
- Independent agents earn by delivering orders and by bringing new stores onto Rendasua.

How the product lanes work (high level):
- Online shop — local goods in Shop / Items (not meals, not export-only). Process: shopping_food topic.
- Online restaurant / food — menus for eat-in, takeaway, or delivery. Process: shopping_food topic.
- Rentals — request dates, business accepts, renter starts on pickup day in the app. Process: rentals topic. WhatsApp cannot search rentals.
- Export / import — Canada-listed goods on Exports; when orders are on: PO → proforma → invoice → CAD wire. Process: exports topic.
- Reels and social promotion — businesses can publish short reels; Rendasua also promotes covered stores on social networks. Services menu: services_overview.

Payments and fulfilment are part of local sale orders. Depending on the store and the country, a client can pay now, pay at delivery, or pay at pickup. Mobile money and card payments exist only where that rail is configured. Fulfilment is delivery, store pickup, or eat-in for food. Details: payments, delivery, pickup.

Store credits apply to item subtotals. They are not cash and cannot be withdrawn. Live country coverage and payment rails come from the country and payment tools, not from this summary. How to join: registration. Seller money: seller_faq. Agent earn: agent_faq.`;

const FR = `Rendasua est une super-app qui réunit trois profils : le client, l'agent et le commerce. Nous aidons les gens à trouver les produits dont ils ont besoin et les magasins à les rejoindre.

Ce que fait chaque profil :
- Les clients achètent, louent, commandent à manger, paient et suivent la commande jusqu'à la livraison ou le retrait.
- Les commerces ont une présence en ligne pour ce qu'ils vendent, ce qu'ils louent et les repas qu'ils préparent.
- Les agents indépendants gagnent de l'argent en livrant des commandes et en faisant entrer de nouveaux magasins sur Rendasua.

Comment marchent les voies du produit (vue d'ensemble) :
- Boutique en ligne — biens locaux dans Shop / Articles (pas les plats, pas l'export seul). Parcours : sujet shopping_food.
- Restaurant / repas — menus pour sur place, à emporter ou livraison. Parcours : sujet shopping_food.
- Locations — demander des dates, le commerce accepte, le locataire démarre le jour du retrait dans l'app. Parcours : sujet rentals. WhatsApp ne cherche pas de locations.
- Export / import — produits listés depuis le Canada sous Export ; quand les commandes sont actives : bon de commande → proforma → facture → virement CAD. Parcours : sujet exports.
- Reels et promotion — les commerces publient de courts reels ; Rendasua promeut aussi les magasins couverts sur les réseaux. Menu des services : services_overview.

Le paiement et la remise font partie des commandes de vente locales. Selon le magasin et le pays, un client peut payer maintenant, à la livraison ou au retrait. Le mobile money et la carte n'existent que là où ce moyen est configuré. Remise : livraison, retrait en magasin, ou sur place pour la nourriture. Détails : payments, delivery, pickup.

Les crédits magasin s'appliquent au sous-total des articles. Ce n'est pas de l'argent retirable. La couverture des pays et les moyens de paiement viennent des outils pays et paiement, pas de ce résumé. Inscription : registration. Argent vendeur : seller_faq. Gains agent : agent_faq.`;

export function getWhatWeOfferKnowledge(locale: KnowledgeLocale): string {
  return locale === 'fr' ? FR : EN;
}
