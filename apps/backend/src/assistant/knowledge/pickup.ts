import type { KnowledgeLocale } from './types';

const EN = `In-store pickup on Rendasua:

- Yes, we support in-store pickup when the merchant offers it. Pickup does not require a saved address.
- At checkout (or by switching fulfillment), customers can choose pickup instead of delivery.
- Pay-at-pickup is for mobile money (not Stripe cards): when the order is ready, go to the store, tap Pay in the app, and approve the mobile money request on your phone. After approval the order is complete and you can collect your items. The merchant can also send a payment request if you need help.
- Prepaid pickup (card or pay-now): when the order is ready, go to the store, collect your order, then tap Complete order in the app. There is no pickup PIN.
- On a diaspora prepaid store pickup, the person receiving the order can tap Complete order on the WhatsApp message after collecting it. That completes the order and pays the store. The person who paid can still tap Complete in the app.
- Pay-after-confirm pickup (the store confirms, then you pay by mobile money): when the order is ready, tap Complete order in the app at the store. There is no pickup PIN.
- The order shows pickup instructions and timing in the app.
- Cooked-food pickup is ASAP only (no future pickup slot). Place the order while the restaurant is open and the item is being served. Item hours cannot extend past the restaurant hours.
- Cooked-food pickup can be eat-in or take-out. Eat-in asks for a table and does not change pickup. The kitchen may say there is no table. The customer then approves the payment request sent after confirm to take the order out, or rejects it and the order cancels. Cooking waits until that payment, the same as other cooked-food orders.
- Cooked-food pay-after flow: merchant confirms → you pay → kitchen prepares → ready. Complete pickup in the app when ready (primary). Cancelling at ready keeps a cancellation fee and refunds the rest. Merchants may mark failed pickup (no-show) with the same fee rule.
- Pickup is not available for every listing; availability depends on the business location.
- Rentals are not in-store order pickup: the renter starts the rental in the app at the business on the pickup day, with no PIN. If the booking shows a pickup window, the rental must start by that time or the booking is cancelled.`;

const FR = `Retrait en magasin sur Rendasua :

- Oui, nous proposons le retrait en magasin lorsque le commerçant l'offre. Le retrait ne demande pas d'adresse enregistrée.
- Au checkout (ou en changeant le mode de fulfillment), le client peut choisir le retrait plutôt que la livraison.
- Le paiement au retrait concerne le mobile money (pas Stripe) : lorsque la commande est prête, rendez-vous au magasin, appuyez sur Payer dans l'application et approuvez la demande de paiement mobile sur votre téléphone. Une fois approuvée, la commande est finalisée et vous pouvez récupérer vos articles. Le commerçant peut aussi envoyer une demande si vous avez besoin d'aide.
- Retrait déjà payé (carte ou paiement immédiat) : lorsque la commande est prête, rendez-vous au magasin, récupérez votre commande, puis appuyez sur Terminer la commande dans l'application. Il n'y a pas de PIN de retrait.
- Pour un retrait diaspora déjà payé, la personne qui reçoit la commande peut appuyer sur Terminer la commande dans le message WhatsApp après l'avoir récupérée. Cela termine la commande et paie le magasin. La personne qui a payé peut toujours appuyer sur Terminer dans l'application.
- Retrait avec paiement après confirmation (le magasin confirme, puis vous payez par mobile money) : lorsque la commande est prête, appuyez sur Terminer la commande dans l'application au magasin. Il n'y a pas de PIN de retrait.
- La commande affiche les instructions et horaires de retrait dans l'application.
- Le retrait de plats cuisinés est ASAP uniquement (pas de créneau futur). Passez commande pendant que le restaurant est ouvert et que l’article est servi. Les horaires d’un article ne peuvent pas dépasser ceux du restaurant.
- Le retrait d'un plat peut être sur place ou à emporter. Sur place demande une table et reste un retrait. La cuisine peut indiquer qu'il n'y a pas de table. Le client approuve alors la demande de paiement envoyée après confirmation pour emporter, ou la refuse et la commande est annulée. La préparation attend ce paiement, comme pour les autres plats.
- Flux plats cuisinés (paiement après confirmation) : le commerçant confirme → vous payez → préparation → prêt. Finalisez le retrait dans l'application (action principale). Une annulation une fois prêt conserve des frais d'annulation et rembourse le reste. Le commerçant peut marquer un échec de retrait (absence) avec la même règle de frais.
- Le retrait n'est pas disponible pour tous les articles ; cela dépend de l'emplacement du commerce.
- Une location n'est pas un retrait de commande en magasin : le locataire démarre la location dans l'application chez le commerce le jour du retrait, sans code PIN. Si la réservation affiche un créneau de retrait, la location doit démarrer avant cette heure, sinon la réservation est annulée.`;

export function getPickupKnowledge(locale: KnowledgeLocale): string {
  return locale === 'fr' ? FR : EN;
}
