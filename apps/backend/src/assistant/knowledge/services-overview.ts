import type { KnowledgeLocale } from './types';

const EN = `Services Rendasua offers:

1. Online shop — Local goods (clothes, phones, cosmetics, and more) from stores on Rendasua. Browse Shop / Items: https://www.rendasua.com/items. Priority shopping markets for guidance: Cameroon, Gabon, and Canada. Confirm live coverage with the country tools; do not invent other shopping markets. How shopping works: shopping_food topic.

2. Online restaurant / food — Restaurants and home cooks publish menus so people order online, pay in-app, and skip the queue. Eat-in, takeaway, or delivery where available. Food: https://www.rendasua.com/foods. How food orders work: shopping_food topic.

3. Rentals — People and businesses list items to rent. Renters request dates, the business accepts, then the renter starts the rental on pickup day in the app. Rentals: https://www.rendasua.com/rentals. Full process: rentals topic. In-app rental search tools may be available; they are not offered on WhatsApp.

4. Export / import — Selected goods listed from Canada appear under Exports for shoppers in export destinations (not local cart checkout). When the export-orders workflow is on: purchase order (bon de commande) → Canada review → proforma → invoice → wire in CAD. Details: exports topic. Exports menu: https://www.rendasua.com/exports.

5. Social media ads for covered stores — Rendasua promotes merchants on social networks. Businesses can also publish short reels; each business gets one free AI ad (reel) for one product. Optional AI photo cleanup uses tokens (new businesses start with free image tokens — see seller_faq).

Who it is for: clients shop and rent; businesses sell, rent out, and cook; agents deliver and grow a store network. More persona detail: what_we_offer. How to join: registration. Seller money facts: seller_faq. Agent earn: agent_faq.

Live country coverage and payment rails come from the country and payment tools, not from this summary alone.`;

const FR = `Services proposés par Rendasua :

1. Boutique en ligne — Articles locaux (vêtements, téléphones, cosmétiques, etc.) des magasins sur Rendasua. Parcourir Shop / Articles : https://www.rendasua.com/items. Marchés d'achat prioritaires pour guider : Cameroun, Gabon et Canada. Confirmez la couverture live avec les outils pays ; n'inventez pas d'autres marchés d'achat. Parcours achat : sujet shopping_food.

2. Restaurant / repas en ligne — Les restaurants et cuisiniers publient un menu pour commander en ligne, payer dans l'app et éviter la file. Sur place, à emporter ou en livraison selon disponibilité. Food : https://www.rendasua.com/foods. Parcours repas : sujet shopping_food.

3. Locations — Particuliers et commerces publient des articles à louer. Le locataire demande des dates, le commerce accepte, puis le locataire démarre la location le jour du retrait dans l'app. Locations : https://www.rendasua.com/rentals. Parcours complet : sujet rentals. La recherche de locations dans l'assistant peut être disponible dans l'app ; elle n'est pas offerte sur WhatsApp.

4. Export / import — Certains produits listés depuis le Canada apparaissent sous Export pour les acheteurs des destinations d'export (pas de panier local). Quand le flux commandes export est actif : bon de commande → analyse Canada → proforma → facture → virement en CAD. Détails : sujet exports. Menu Export : https://www.rendasua.com/exports.

5. Publicités sur les réseaux sociaux pour les magasins couverts — Rendasua fait la promotion de ses marchands sur les réseaux sociaux. Les commerces peuvent aussi publier de courts reels ; chaque commerce reçoit une publicité IA gratuite (reel) pour un produit. La retouche photo IA optionnelle utilise des jetons (les nouveaux commerces commencent avec des jetons image gratuits — voir seller_faq).

Pour qui : les clients achètent et louent ; les commerces vendent, louent et cuisinent ; les agents livrent et développent un réseau de magasins. Personas : what_we_offer. Inscription : registration. Argent vendeur : seller_faq. Gains agent : agent_faq.

La couverture des pays et les moyens de paiement viennent des outils pays et paiement, pas de ce résumé seul.`;

export function getServicesOverviewKnowledge(locale: KnowledgeLocale): string {
  return locale === 'fr' ? FR : EN;
}
