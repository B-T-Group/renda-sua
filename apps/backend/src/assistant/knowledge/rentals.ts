import type { KnowledgeLocale } from './types';

const EN = `How renting works on Rendasua:

What renting is:
- Clients request dates for an item listed for rent. People and businesses can publish rental listings.
- A listing is either Take-home (the renter takes the item away) or With an operator (the business runs the item).
- Rentals are not Shop cart checkout, not Food orders, and not Export PO → wire. Browse Rentals: https://www.rendasua.com/rentals.
- In-app, the assistant may search and quote rentals when rental tools are on. WhatsApp cannot search or book rentals — point people to the app or website and explain the process from this topic.

Process (renter):
1. Browse or search rentals and choose dates. A request is not a reservation.
2. Send a request. The listing shows the mode, total, dates, location, and cancellation terms. A price shown in the assistant is an estimate until the business accepts.
3. The business has 24 hours to answer, or until the rental starts if that is sooner. If the renter changes the request, those 24 hours restart, still not past the start. No answer → request declined; the renter can request again or browse other listings.
4. When the business accepts, the renter reviews the final price and reserves. Reserving is not the same as paying the full rental.
5. On pickup day, both sides check the item. The renter can stop if it does not match. One payment action follows. The business waits for Rental started before handing over the item or starting the service.
6. Mobile Money markets: reserve for free, then pay at pickup from wallet or by approving the phone prompt. Card markets: the listing country decides the rail. New card requests stay closed until that market’s Stripe pilot flag is on. When card rentals are open: reserve for $0, check the item, then authorize a hold at pickup; the card is captured after the rental ends and any unused hold is released. The rental can last up to 6 days. Pickup starts the hold; it does not change the 6-day length. A redirect or PaymentSheet success does not start the rental. Do not treat a pending hold as paid. Declines can be retried. Existing card bookings keep their stamped terms.
7. If the booking shows a pickup deadline, start by that time or the booking is cancelled as a no-show.
8. Take-home: the renter can report a return; the business confirms receipt. With an operator: the business confirms the service ended. Show the final charge, any release or refund and where it goes, and the merchant net.
9. Loss, damage, non-return, or a disagreement: contact support with the booking reference. Payment does not guarantee compensation for loss or damage.

Payments:
- New pilot bookings use one unit, one continuous period, no reservation fee, and no security deposit. Existing bookings keep the terms they were stamped with.
- XAF and XOF rentals have no security deposit.
- Merchant commission on rentals (when enabled) is a business fee — see seller_faq. Renters do not pay that commission.

Not available from this assistant: creating a rental request, taking payment, or cancelling a booking. Guide people to do those steps in the app.

Do not invent markets, fees, or commission numbers. Live coverage uses the country tools.`;

const FR = `Comment fonctionne la location sur Rendasua :

Ce qu'est la location :
- Les clients demandent des dates pour un article mis en location. Particuliers et commerces peuvent publier des annonces.
- Une annonce est soit À emporter (le locataire emporte l'article), soit Avec opérateur (le commerce fait fonctionner l'article).
- Ce n'est pas le panier Shop, pas une commande Food, et pas le parcours Export bon de commande → virement. Parcourir Locations : https://www.rendasua.com/rentals.
- Dans l'app, l'assistant peut chercher et estimer des locations quand les outils location sont actifs. WhatsApp ne peut ni chercher ni réserver de locations — orientez vers l'app ou le site et expliquez le parcours avec ce sujet.

Parcours (locataire) :
1. Parcourir ou chercher des locations et choisir des dates. Une demande n'est pas une réservation.
2. Envoyer une demande. L'annonce indique le mode, le total, les dates, le lieu et les conditions d'annulation. Un prix dans l'assistant est une estimation jusqu'à l'acceptation du commerce.
3. Le commerce a 24 h pour répondre, ou jusqu'au début de la location si c'est plus tôt. Si le locataire modifie la demande, ces 24 h recommencent, toujours sans dépasser le début. Sans réponse → demande refusée ; le locataire peut renvoyer une demande ou voir d'autres annonces.
4. Quand le commerce accepte, le locataire vérifie le prix final et réserve. Réserver n'est pas payer toute la location.
5. Le jour du retrait, les deux parties vérifient l'article. Le locataire peut s'arrêter s'il ne correspond pas. Une seule action de paiement suit. Le commerce attend « Location commencée » avant de remettre l'article ou de démarrer le service.
6. Marchés Mobile Money : réserver gratuitement, puis payer au retrait depuis le portefeuille ou en approuvant la demande sur le téléphone. Marchés carte : le pays de l’annonce décide du rail. Les nouvelles demandes carte restent fermées tant que le drapeau pilote Stripe de ce marché est éteint. Quand les locations par carte sont ouvertes : réserver pour 0, vérifier l’article, puis autoriser une empreinte au retrait ; la carte est débitée après la fin de la location et le reste de l’empreinte est libéré. La location peut durer jusqu’à 6 jours. Le retrait place l’empreinte ; il ne change pas la durée de 6 jours. Une redirection ou un PaymentSheet réussi ne démarre pas la location. Ne pas présenter une empreinte en attente comme payée. Un refus peut être réessayé. Les réservations carte existantes gardent leurs conditions.
7. Si la réservation affiche une heure limite de retrait, démarrez avant cette heure, sinon annulation pour absence.
8. À emporter : le locataire peut signaler le retour ; le commerce confirme la réception. Avec opérateur : le commerce confirme la fin du service. Afficher le montant final, toute libération ou remboursement et sa destination, et le net du commerce.
9. Perte, dommage, non-retour ou désaccord : contacter le support avec la référence de réservation. Le paiement ne garantit pas une indemnisation en cas de perte ou de dommage.

Paiements :
- Les nouvelles réservations pilote portent sur une unité, une période continue, sans frais de réservation et sans caution. Les réservations existantes gardent les conditions déjà enregistrées.
- Les locations en XAF et XOF n'ont pas de caution.
- La commission marchand sur les locations (quand elle est active) est un frais commerce — voir seller_faq. Le locataire ne la paie pas.

Hors portée de cet assistant : créer une demande de location, encaisser un paiement ou annuler une réservation. Guidez vers l'app pour ces étapes.

N'inventez ni marchés, ni frais, ni taux de commission. La couverture live vient des outils pays.`;

export function getRentalsKnowledge(locale: KnowledgeLocale): string {
  return locale === 'fr' ? FR : EN;
}
