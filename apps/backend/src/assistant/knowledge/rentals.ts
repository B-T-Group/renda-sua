import type { KnowledgeLocale } from './types';

const EN = `How renting works on Rendasua:

What renting is:
- Clients request dates for an item listed for rent. People and businesses can publish rental listings.
- Rentals are not Shop cart checkout, not Food orders, and not Export PO → wire. Browse Rentals: https://www.rendasua.com/rentals.
- In-app, the assistant may search and quote rentals when rental tools are on. WhatsApp cannot search or book rentals — point people to the app or website and explain the process from this topic.

Process (renter):
1. Browse or search rentals and choose dates.
2. Send a rental request. A price shown in the assistant is an estimate until the business accepts.
3. The business has 24 hours to answer (or until the rental starts if that is sooner). If the renter changes the request, those 24 hours restart, still not past the start. Overdue timing edge cases (business just enabling requests, country requests toggled off then on) still get a fresh 24 hours from that moment, never past the start. No answer → request declined; the renter can request again or browse other listings.
4. When the business accepts, it confirms the price. Nothing is charged until the renter confirms the booking.
5. On pickup day, open the booking and tap Start rental. There is no start PIN. Pickup and return are at the business (not a delivery PIN).
6. If the booking shows a pickup window, start by that time or the booking is cancelled as a no-show: prepaid rental money is returned; a paid reservation fee is kept by the business.
7. Telling the business the item is back does not end the rental or release the deposit. The business confirms the return.
8. If a return grace period is shown, returning within it after the end time has no late fee. Late fees apply only to hourly listings after that grace; daily-only listings have no late fee.

Condition report / inspection (when the listing uses one):
- Before start, the renter reviews the condition report and pays if payment is due at pickup.
- Declining the condition before start triggers a Mobile Money refund check; the renter is told once when money is in the Rendasua wallet or sent to their Mobile Money number.
- For 30 minutes after start, the renter can report that they did not receive the item. Support and the business are notified. Nothing is cancelled or refunded automatically from that report alone.

Payments and deposits:
- XAF and XOF rentals have no security deposit.
- A card rental authorized up front must end early enough that a 72-hour review still fits inside the 6-day card authorization. Card charged at pickup, and mobile money rentals, do not have that limit.
- Merchant commission on rentals (when enabled) is a business fee — see seller_faq. Renters do not pay that commission.

Not available from this assistant: creating a rental request, taking payment, or cancelling a booking. Guide people to do those steps in the app.

Do not invent markets, fees, or commission numbers. Live coverage uses the country tools.`;

const FR = `Comment fonctionne la location sur Rendasua :

Ce qu'est la location :
- Les clients demandent des dates pour un article mis en location. Particuliers et commerces peuvent publier des annonces.
- Ce n'est pas le panier Shop, pas une commande Food, et pas le parcours Export bon de commande → virement. Parcourir Locations : https://www.rendasua.com/rentals.
- Dans l'app, l'assistant peut chercher et estimer des locations quand les outils location sont actifs. WhatsApp ne peut ni chercher ni réserver de locations — orientez vers l'app ou le site et expliquez le parcours avec ce sujet.

Parcours (locataire) :
1. Parcourir ou chercher des locations et choisir des dates.
2. Envoyer une demande. Un prix dans l'assistant est une estimation jusqu'à l'acceptation du commerce.
3. Le commerce a 24 h pour répondre (ou jusqu'au début de la location si c'est plus tôt). Si le locataire modifie la demande, ces 24 h recommencent, toujours sans dépasser le début. Cas limites (commerce qui commence à recevoir les demandes, demandes pays désactivées puis réactivées) : encore 24 h à partir de ce moment, jamais au-delà du début. Sans réponse → demande refusée ; le locataire peut renvoyer une demande ou voir d'autres annonces.
4. Quand le commerce accepte, il confirme le prix. Rien n'est débité tant que le locataire n'a pas confirmé la réservation.
5. Le jour du retrait, ouvrez la réservation et touchez Démarrer la location. Pas de code PIN de démarrage. Retrait et retour chez le commerce (pas un PIN de livraison).
6. Si la réservation affiche un créneau de retrait, démarrez avant cette heure, sinon annulation pour absence : l'argent de location déjà payé est rendu ; des frais de réservation payés restent au commerce.
7. Dire au commerce que l'article est de retour ne termine pas la location et ne libère pas la caution. Le commerce confirme encore le retour.
8. Si un délai de grâce de retour est affiché, un retour pendant ce délai après l'heure de fin n'a pas de frais de retard. Les frais de retard concernent seulement les locations horaires après ce délai ; une location journalière seule n'en a pas.

État des lieux / inspection (quand l'annonce en a un) :
- Avant le démarrage, le locataire vérifie le constat et paie si le paiement est dû au retrait.
- Refuser l'état des lieux avant le début déclenche une vérification de remboursement Mobile Money ; le locataire est prévenu une fois quand l'argent est dans le portefeuille Rendasua ou envoyé sur son numéro Mobile Money.
- Pendant 30 minutes après le démarrage, le locataire peut signaler qu'il n'a pas reçu l'article. Support et commerce sont prévenus. Rien n'est annulé ni remboursé automatiquement à cause de ce signalement seul.

Paiements et cautions :
- Les locations en XAF et XOF n'ont pas de caution.
- Une location par carte autorisée à l'avance doit se terminer assez tôt pour qu'un examen de 72 h tienne dans l'autorisation de 6 jours. Carte débitée au retrait, et mobile money, n'ont pas cette limite.
- La commission marchand sur les locations (quand elle est active) est un frais commerce — voir seller_faq. Le locataire ne la paie pas.

Hors portée de cet assistant : créer une demande de location, encaisser un paiement ou annuler une réservation. Guidez vers l'app pour ces étapes.

N'inventez ni marchés, ni frais, ni taux de commission. La couverture live vient des outils pays.`;

export function getRentalsKnowledge(locale: KnowledgeLocale): string {
  return locale === 'fr' ? FR : EN;
}
