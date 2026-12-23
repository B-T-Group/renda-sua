import type { KnowledgeLocale } from './types';

const EN = `How shopping and food work on Rendasua:

Separate product lanes (do not mix them):
- Shop / Items — local goods that are neither cooked meals nor export-only listings. https://www.rendasua.com/items
- Food — cooked restaurant meals and home-cook menus only. https://www.rendasua.com/foods
- Exports — goods listed from Canada for export destinations (not local cart checkout). https://www.rendasua.com/exports — process details: exports topic
- Rentals — date-based rentals (not cart checkout): https://www.rendasua.com/rentals — process details: rentals topic

Priority shopping markets for guidance: Cameroon (CM), Gabon (GA), and Canada. Confirm live shopping coverage with list_supported_country_states. Other countries may be open to exports rather than full local shopping — use the exports topic; never invent shopping coverage.

Shopping (local goods) process:
1. Browse Shop, open a store or product, add to cart.
2. Checkout: choose delivery or in-store pickup when the merchant offers it.
3. Pay now, pay at delivery, or pay at pickup — only where that rail and merchant setting allow it (details: payments, delivery, pickup topics).
4. Store products usually take 24–48 hours from confirmation for delivery; no minute-level ETA until an agent is assigned and out for delivery.
5. Confirm receipt in the app when delivery arrives (or complete pickup in the app). Payment success alone does not always finish the order.
6. Store credits apply to item subtotals only; they are not cash and cannot be withdrawn.
7. Track sale orders under My orders (not My export orders, not My rentals).

Food / restaurant process:
1. Open Food, pick a restaurant or dish while the restaurant is open. Each item follows the restaurant hours unless the restaurant set a shorter schedule for that item. An item cannot be ordered outside the restaurant hours.
2. Food is ASAP only while a dish is being served — no future-slot scheduling for cooked food.
3. Fulfilment: delivery where available, takeaway, or eat-in. Eat-in asks for a table and stays a pickup-style flow; the kitchen may say no table is free.
4. Typical cooked-food pay-after flow: merchant confirms → you pay → kitchen prepares → ready → complete pickup/delivery steps in the app.
5. Cancelling once ready can keep a cancellation fee and refund the rest (same idea if the merchant marks a no-show). Details: pickup and payments topics.

Contrast checklist:
- Local Shop/Food = cart + local payment rails + delivery/pickup.
- Exports = interest / B2B order → PO → proforma → invoice → CAD wire (not MoMo cart checkout).
- Rentals = date request → accept → Start rental on pickup day (no delivery PIN).

Do not invent markets, fees, SLAs, or payment methods. Use country and payment tools for live lists.`;

const FR = `Comment fonctionnent l'achat et la nourriture sur Rendasua :

Voies produit séparées (ne les mélangez pas) :
- Shop / Articles — biens locaux qui ne sont ni des plats cuisinés ni des listes export seules. https://www.rendasua.com/items
- Food — plats de restaurant et menus de cuisiniers uniquement. https://www.rendasua.com/foods
- Export — produits listés depuis le Canada pour les destinations d'export (pas de panier local). https://www.rendasua.com/exports — détails : sujet exports
- Locations — locations par dates (pas le panier) : https://www.rendasua.com/rentals — détails : sujet rentals

Marchés d'achat prioritaires pour guider : Cameroun (CM), Gabon (GA) et Canada. Confirmez la couverture d'achat live avec list_supported_country_states. D'autres pays peuvent être ouverts à l'export plutôt qu'à l'achat local complet — utilisez le sujet exports ; n'inventez pas de couverture d'achat.

Parcours achat (biens locaux) :
1. Parcourir Shop, ouvrir un magasin ou un produit, ajouter au panier.
2. Paiement : choisir livraison ou retrait en magasin quand le commerçant l'offre.
3. Payer maintenant, à la livraison ou au retrait — seulement si le rail et le réglage commerçant le permettent (détails : sujets payments, delivery, pickup).
4. Les produits magasin prennent en général 24–48 h après confirmation pour la livraison ; pas d'ETA en minutes avant qu'un agent soit assigné et en livraison.
5. Confirmez la réception dans l'app à la livraison (ou finalisez le retrait dans l'app). Un paiement réussi ne termine pas toujours la commande à lui seul.
6. Les crédits magasin s'appliquent au sous-total des articles seulement ; ce n'est pas de l'argent retirable.
7. Suivez les commandes de vente sous Mes commandes (pas Mes commandes export, pas Mes locations).

Parcours Food / restaurant :
1. Ouvrir Food, choisir un restaurant ou un plat pendant les horaires d’ouverture du restaurant. Chaque article suit les horaires du restaurant, sauf si le restaurant a défini un horaire plus court pour cet article. Un article ne peut pas être commandé en dehors des horaires du restaurant.
2. Les plats sont ASAP uniquement pendant le service — pas de créneau futur pour les plats cuisinés.
3. Remise : livraison si disponible, à emporter, ou sur place. Sur place demande une table et reste un flux de type retrait ; la cuisine peut indiquer qu'il n'y a pas de table.
4. Flux typique plats (paiement après confirmation) : le commerçant confirme → vous payez → préparation → prêt → finalisez retrait/livraison dans l'app.
5. Une annulation une fois prêt peut conserver des frais d'annulation et rembourser le reste (même idée si le commerçant marque une absence). Détails : sujets pickup et payments.

Aide-mémoire :
- Shop/Food local = panier + rails de paiement locaux + livraison/retrait.
- Export = intérêt / commande B2B → bon de commande → proforma → facture → virement CAD (pas le panier MoMo).
- Location = demande de dates → acceptation → Démarrer la location le jour du retrait (pas de PIN de livraison).

N'inventez ni marchés, ni frais, ni SLA, ni moyens de paiement. Utilisez les outils pays et paiement pour les listes live.`;

export function getShoppingFoodKnowledge(locale: KnowledgeLocale): string {
  return locale === 'fr' ? FR : EN;
}
