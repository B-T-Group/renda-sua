import type { KnowledgeLocale } from './types';

const EN = `Exports on Rendasua (how cross-border goods work):

What exports are:
- Some goods listed from Canada are available for export into Cameroon (CM), Côte d'Ivoire (CI), Togo (TG), Congo-Brazzaville (CG), Gabon (GA), the Philippines (PH), and the Democratic Republic of the Congo (RDC, CD).
- Those goods appear only on the Exports menu (https://www.rendasua.com/exports), not in the local Shop cart.
- Cooked restaurant meals stay on Food. Local non-export goods stay on Shop.
- The Democratic Republic of the Congo (RDC, CD) is open for export interest / export orders only. Local shopping, delivery, pickup, and local payment are not available there yet. RDC is not Congo-Brazzaville (CG).

Shopping / food / rentals vs exports:
- Priority local shopping markets to mention when guiding shoppers: Cameroon, Gabon, and Canada. Confirm live shopping coverage with list_supported_country_states — do not invent other local shopping markets.
- Other countries in the export destination list above are framed for export interest / export orders, not as full local shopping markets unless the country tools say otherwise.
- Local Shop and Food use cart checkout and local payment rails (shopping_food topic). Rentals use date requests and Start rental on pickup day (rentals topic). Exports never use the local cart.

Full export order walkthrough (when the export-orders workflow flag is on):
1. Shopper opens Exports, picks a product, and chooses “I’m interested.”
2. That opens a B2B export order and creates a purchase order (bon de commande / PO). The shopper sees the purchase order number right away.
3. Canada admin reviews the request.
4. A proforma is issued.
5. An invoice follows.
6. The shopper pays the deposit by wire in CAD (Rendasua finance records the wire). Choosing “Pay in full” records that choice only; the remaining CAD balance is still a wire that finance records. Goods ship only after the required payment is on the order.
7. A 5% pay-in-full credit is issued only after delivery confirmation on an order whose balance payment is recorded.
8. Shoppers follow every step under “My export orders” (web and mobile app).

When the export-orders flag is off, “I’m interested” remains a lead for the seller to follow up outside the app — not the full PO → proforma → invoice → wire path.

Payments: export deposits and balances are settled in CAD by wire (recorded by Rendasua finance), not by local mobile money on the marketplace.

Do not invent destinations, SLAs, shipping times, or payment rails. If unsure whether the export-orders workflow is on for a market, say we will confirm and get back shortly, or use request_human_support.`;

const FR = `Exports sur Rendasua (biens transfrontaliers) :

Ce que sont les exports :
- Certains produits listés depuis le Canada sont disponibles à l'export vers le Cameroun (CM), la Côte d'Ivoire (CI), le Togo (TG), le Congo-Brazzaville (CG), le Gabon (GA), les Philippines (PH) et la République démocratique du Congo (RDC, CD).
- Ces produits n'apparaissent que dans le menu Export (https://www.rendasua.com/exports), pas dans le panier Shop local.
- Les plats de restaurant restent dans Food. Les articles locaux non export restent dans Shop.
- La République démocratique du Congo (RDC, CD) est ouverte uniquement pour l'intérêt / les commandes export. L'achat local, la livraison, le retrait et le paiement local n'y sont pas encore disponibles. La RDC n'est pas le Congo-Brazzaville (CG).

Achat / nourriture / locations vs export :
- Marchés d'achat locaux prioritaires à citer pour guider les acheteurs : Cameroun, Gabon et Canada. Confirmez la couverture d'achat live avec list_supported_country_states — n'inventez pas d'autres marchés d'achat locaux.
- Les autres pays de la liste d'export ci-dessus sont présentés pour l'intérêt / les commandes export, pas comme marchés d'achat locaux complets, sauf si les outils pays indiquent le contraire.
- Shop et Food locaux utilisent le panier et les rails de paiement locaux (sujet shopping_food). Les locations utilisent des demandes de dates et Démarrer la location le jour du retrait (sujet rentals). L'export n'utilise jamais le panier local.

Parcours complet d'une commande export (lorsque le flux commandes export est activé) :
1. L'acheteur ouvre Export, choisit un produit et « Je suis intéressé ».
2. Cela ouvre une commande B2B et crée un bon de commande (PO). L'acheteur voit le numéro de bon de commande tout de suite.
3. L'équipe Canada examine la demande.
4. Une proforma est émise.
5. Une facture suit.
6. L'acheteur paie le dépôt par virement en CAD (l'équipe finance Rendasua enregistre le virement). « Payer en totalité » enregistre seulement ce choix ; le solde CAD se règle aussi par virement, saisi par la finance. Les marchandises partent seulement après l'enregistrement du paiement requis.
7. Un crédit de 5 % pour paiement intégral n'est émis qu'après confirmation de livraison sur une commande dont le solde est enregistré.
8. L'acheteur suit chaque étape sous « Mes commandes export » (web et application mobile).

Lorsque le flux est désactivé, « Je suis intéressé » reste une piste suivie hors application par le vendeur — pas le parcours complet bon de commande → proforma → facture → virement.

Paiements : les dépôts et soldes export se règlent en CAD par virement (enregistré par la finance Rendasua), pas par mobile money local sur la place de marché.

N'inventez ni destinations, ni SLA, ni délais d'expédition, ni moyens de paiement. Si vous ne savez pas si le flux commandes export est actif pour un marché, dites que nous confirmerons et reviendrons sous peu, ou utilisez request_human_support.`;

export function getExportsKnowledge(locale: KnowledgeLocale): string {
  return locale === 'fr' ? FR : EN;
}
