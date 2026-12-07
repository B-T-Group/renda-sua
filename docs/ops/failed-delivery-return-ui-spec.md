# Failed delivery return: screens and copy (spec, apps not built yet)

Backend: `failed-delivery-returns` (stacked PR on #1061). Status: **proposal**, updated 2026-12-06 for hubs, perishables and the 1-day ops alert.
Style: Sillage design system, mobile first, web seller dashboard second. The screens must be
usable without anyone explaining them: one question per screen, one primary action.

API (all authenticated, by order id):

| Who | Call | When |
|---|---|---|
| Agent / seller | `GET /failed-delivery-returns/order/:orderId` | Open the order. `return` is `null` when there is none. Returns `state` (`pending`, `at_hub`, `handed_over`, `accepted`, `disputed`, `closed`), `handover_destination`, `handover_reference`, `fault`, `clawback_amount` (earnings that will be taken back; 0 unless item fault), `currency`. |
| Agent | `POST .../handover` `{ destination: "store" \| "hub", reference?, note? }` | "I brought it back" (`store`, default) or "I dropped it at a hub" (`hub`, `reference` required). |
| Seller | `POST .../accept` | "Yes, it's back". |
| Seller | `POST .../dispute` `{ note }` | "There is a problem". Note required. |

Load only what the screen needs: one `GET` per order screen, reused from the order cache
(no polling; the push and a pull-to-refresh refresh it). No new feature flag.

## 1. Agent: bring the item back

Where: the failed order's detail screen, under the status, while `state = pending`. Also the push
tap target.

Notification (push, agent):
- EN: **Bring the item back** / Order {n} didn’t go through. Bring the item back to the store, then tap “I brought it back”.
- FR: **Rapportez l’article** / La commande {n} n’a pas abouti. Rapportez l’article au magasin, puis touchez « Je l’ai rapporté ».

Card on the order screen:
- Title: EN “Bring the item back to {store name}” / FR « Rapportez l’article à {store name} »
- Line: EN “{store address}. Hand it to the store, then confirm here.” / FR « {store address}. Remettez-le au magasin, puis confirmez ici. »
- Primary button: EN **I brought it back** / FR **Je l’ai rapporté**
- Optional single-line field, collapsed under “Add a note”/« Ajouter une note ».
- After tapping: card turns into a quiet state: EN “Waiting for {store name} to confirm” / FR « En attente de la confirmation de {store name} ». No other action.
- **Store or hub**: under the primary button, a quiet text button EN **Drop it at a hub instead** / FR ** Le déposer dans un point relais **. It opens a one-line field: EN “Which hub?” (for example “Hub Akwa”) / FR « Quel point relais ? » (for example « Point relais Akwa »), button EN **I dropped it at the hub** / FR **Je l’ai déposé au point relais**. The reference is required. The agent is normally told the hub by ops (phone or WhatsApp); there is no hub list in the app yet.
- After a hub drop the card turns quiet: EN “Dropped at {hub}. Rendasua will get it to {store name}.” / FR « Déposé à {hub}. Rendasua le fera parvenir à {store name}. »
- If the store is unreachable and the agent has no hub, they call ops (the existing support button).

Do not show amounts, earnings or anything about agent pay on this card.

## 2. Seller: accept the return

Where: the order detail screen (top, above the items), the dashboard "needs your attention" list, and
the push tap target. Shown only while `state = handed_over` (or `disputed`, read-only).

Notification (push, seller):
- EN: **Is the item back?** / The agent says the item from order {n} is back at your store. Check it, then accept or dispute the return. (+ item fault only: Accepting takes back the earnings paid for this order.)
- FR: **L’article est-il revenu ?** / L’agent indique que l’article de la commande {n} est revenu à votre magasin. Vérifiez-le, puis acceptez ou contestez le retour. (+ item fault uniquement : En acceptant, les gains versés pour cette commande seront repris.)

Screen (bottom sheet on mobile, card on web), one question:
- Title: EN **Is the item back at your store?** / FR **L’article est-il revenu à votre magasin ?**
- Body, agent or client fault: EN “{agent first name} says they brought back order {n}. Check the item before you answer.” / FR « {agent first name} indique avoir rapporté la commande {n}. Vérifiez l’article avant de répondre. »
- Body, item fault (the one extra sentence, in a calm warning box, same colour as other money notes):
  EN “If you accept, the {amount} {currency} paid to you for this order is taken back.” / FR « Si vous acceptez, les {amount} {currency} versés pour cette commande seront repris. » (FCFA/CAD after the amount, as everywhere in the app.)
- Show the items (thumbnail, name, quantity) so the seller can check the box. Nothing else.
- Primary button: EN **Accept the return** / FR **Accepter le retour**.
  Secondary (text button, not red): EN **There is a problem** / FR **Il y a un problème**.
- “There is a problem” opens a short sheet: title EN “What is wrong?” / FR « Quel est le problème ? », three quick choices (EN Item missing / Item damaged / Not what was sent; FR Article manquant / Article abîmé / Pas l’article envoyé) plus an optional line; the choice plus line is sent as the required `note`. Button EN **Send to Rendasua** / FR **Envoyer à Rendasua**.
- After accept: EN “Return accepted. Thank you.” (+ item fault: “{amount} {currency} was taken back.” or, if the balance was short: “{taken} {currency} was taken back. Rendasua will contact you about the rest.”) / FR « Retour accepté. Merci. » (+ « {amount} {currency} ont été repris. » / « {taken} {currency} ont été repris. Rendasua vous contactera pour le reste. »). The accept response carries `clawback_shortfall`; the amount taken is `clawback_amount - clawback_shortfall`.
- After dispute: EN “Sent. Rendasua will contact you.” / FR « Envoyé. Rendasua vous contactera. »
- Tapping Accept twice is safe (the backend is idempotent), but disable the button while the request runs.

Copy rules: never “held” or “protected”; nothing about agent pay; the client is not named.

## 3. What each side sees after

| State | Agent | Seller |
|---|---|---|
| `pending` | “Bring the item back” card | Nothing (no action yet) |
| `at_hub` | “Dropped at {hub}. Rendasua will get it to the store” | A line in the order history only: “Item on its way back via {hub}” (no action; the seller is asked when it arrives) |
| `handed_over` | “Waiting for the store to confirm” | “Is the item back?” sheet |
| `disputed` | “Rendasua is checking” | “Sent. Rendasua will contact you” |
| `accepted` | Nothing | “Return accepted” line in the order history |
| `closed` (by ops) | Nothing | “Closed by Rendasua” line in the order history |

## 4. Open design questions

- D1: should the seller see the earnings sentence before the agent even hands the item over (a heads-up on the order), or only at the accept step? (This spec: only at accept, to keep the order screen calm.)
- D2: do we want a photo of the dropped item from the agent (helps disputes, costs an upload step)? Not in this version.
- D3: web admin page for the queue (runbook Q8), including the hub steps ops record by hand.
- D4: a hub picker for the agent (needs a hub table; see the runbook follow-ups).

## 5. Perishables and what the seller never sees

- If every item on the order is perishable there is **no return**, so none of these screens appear. The seller sees only the usual order outcome (failed delivery, resolution) in the order history. For an item fault the earnings taken back at resolution show in the wallet history with the memo “Returned item clawback - order {n}”.
- The hub is never shown to the seller as a place to go: the item always reaches them (the push and the Accept sheet come only after ops record the delivery).
