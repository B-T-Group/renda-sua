# Failed delivery runbook (proposal for review)

Status: **agreed in principle** (Samuel, 2026-12-06: Q2, Q3, Q5, Q9, Q10, Q11 decided, see section 9). Items marked **Q** are still open.
Code: refund and follow-up record in PR #1061; return handover / accept in the stacked
return PR (**merge them together**). Everything below describes the intended behaviour once
both are merged. Screens and copy for the return: `docs/ops/failed-delivery-return-ui-spec.md`
(the apps are not built yet; until then ops uses the admin endpoints in section 7).

## 1. What the platform does automatically

| Moment | What happens |
|---|---|
| Agent marks the delivery failed (or the order is failed by ops) | Order is `failed`; a `failed_deliveries` row opens for the store. Money is **not** moved yet. |
| Store (or ops) resolves it as agent fault / client fault / item fault | The client is refunded **immediately**. Card: back to the card (client fault keeps the percentage fee). Wallet / Mobile Money: back to the wallet. |
| Seller was **already paid** (the item was picked up) | The refund is **funded by Rendasua** (HQ account, ledger memo "Platform-funded refund"). The seller is **not** debited. An ops alert is sent and an **open follow-up** is recorded on the failed delivery. |
| Item is perishable (every item on the order is marked `is_perishable`) | **No return.** Written off by fault: item fault, the seller's earnings are taken back **at resolution**; agent or client fault, the platform bears the refund as above. No restock. See section 4. |
| Item is with the agent | A **return** opens for the order: the agent is pushed "Bring the item back", marks it handed over, and the seller accepts or disputes it in the app (section 3). Stock is restored, and for an item fault the seller's earnings are taken back, **only when the seller accepts**. |
| Seller was not paid yet | Nothing to follow up with the seller; holds are simply released. The return still tracks the item back to the store. |

The platform keeps its commission on agent-fault and client-fault orders (nothing is reversed, the seller is untouched).

## 2. Who owns what

| Step | Owner |
|---|---|
| Choosing the fault type | The store (existing screen). If the store does not act within 24 h, ops resolves it. **Q1:** should ops resolve after 24 h, or should the platform auto-resolve as "agent fault"? |
| Getting the item back from the agent | The **agent** brings it to the store; **ops** (order manager for the order's country) chases and can mark it handed over on the agent's behalf. |
| Accepting the returned item | The **seller**, in the app (Accept / Dispute). Ops can accept on the seller's behalf (for example after a call). |
| Settling money with the seller when the platform refunded | **Ops**, from the admin follow-up queue. |
| Agent consequences | Ops, per section 6. |

Order managers are the people already alerted for order risks (superusers and order managers, filtered by country).

## 3. Getting the item back from the agent

Timeline, from the moment the delivery fails:

| When | Action |
|---|---|
| T+0 | Agent is pushed "Bring the item back" (after the resolution, since the fault type decides what happens next). Ops sees the failure in the order-risk alerts. |
| T+2 h (daytime) | Ops calls or WhatsApps the agent (script: confirm where the item is, agree a drop time, confirm it is intact). |
| T+24 h (1 day after the resolution) | Automatic ops alert "item not handed over" (once). Ops calls again. |
| T+72 h | Ops lead decides (see section 6, "item not returned"). |

Where the item goes:
- **Default: back to the seller's store** (the pickup location on the order). The agent taps "I brought it back" and the seller is asked to accept.
- **Hub / drop point** (Rendasua has them; decided 2026-12-06): use it when the store is closed or unreachable, or ops tell the agent to. The agent (or ops) records **"Dropped at a hub"** with a free-text hub reference (for example "Hub Akwa, Douala"). The state becomes `at_hub`, ops get an alert, and the **seller is not asked yet**. Ops get the item from the hub to the seller, then record the handover ("hub delivered it to the seller"), which asks the seller to accept. The seller accepts when it actually reaches them. If the item sits at the hub for 1 day, ops get a second alert.
- There is **no hub model** yet (no table, address, hours, or hub staff login): the hub is a free-text reference and ops record the hub steps by hand (see the follow-ups in section 9).
- Cameroon: motorbike agents usually return the same day, so use 24 h. Items far outside the city (inter-city) get 48 h.
- Canada: a courier-style delivery is usually same day; 24 h too, but allow 48 h for rural addresses.

The agent confirms the drop in the app ("I brought it back"); ops can mark it handed over on the agent's behalf (phone confirmation, for example a store photo on WhatsApp). The seller then gets a push and an in-app request: **Accept** (item is back and fine) or **Dispute** (item missing, damaged, wrong).
- **Accept** on an item fault: the seller's net earnings for the order are taken back (see section 5). On an agent or client fault nothing is taken from the seller.
- **Dispute** (a note is required): ops are alerted and decide by hand. Ops can still accept on the seller's behalf afterwards, or close the return with a note.
- **No answer in 1 day** after the handover: ops are alerted (once). Nothing is taken from the seller until the return is accepted.

## 4. What happens to the item

| Case | Outcome |
|---|---|
| Sealed, non-perishable | Back into the seller's stock. Stock is restored **once**, when the seller accepts the return (agent and client fault always; item fault only if the store chose "restore inventory"). |
| Opened or damaged by the agent | Seller disputes; ops decides who bears the loss (agent fault: see section 6). |
| Item had the issue (item fault) | The seller decides: repair, replace, or write off. Stock is **not** restored unless the store chose "restore inventory" when resolving. The seller's earnings are taken back on accept either way. |
| Perishable (food, fresh goods) | **No return, written off by fault** (decided 2026-12-06). The marker is the existing `items.is_perishable` flag; an order counts as perishable only if **every** item on it is marked. Item fault: the seller bears the loss, so their net earnings are taken back **at resolution** (keyed, once; if they already cashed out, what is available is taken, ops are alerted with the shortfall and the follow-up stays open). Agent fault: platform bears the refund (hold forfeit goes to Rendasua if the seller was paid). Client fault: the platform bears the refund minus the client fee, as before. No restock; the follow-up is closed with a note ("written off by fault"). The agent may keep or discard the item. |
| Client refuses at the door and the item is reusable | Back to stock after seller accept, like sealed items. |
| Item lost | Ops records it and uses section 5 to settle with the seller. |

## 5. Settling with the seller when the platform refunded but the seller was paid

By fault:

| Fault | Seller's earnings | What ops does |
|---|---|---|
| **Agent fault** | Seller **keeps** them. The platform absorbs the refund. | Make sure the item is back and accepted, then close the follow-up. |
| **Client fault** | Seller **keeps** them plus its 50 % of the fee. | Same: item back and accepted, close the follow-up. |
| **Item fault, perishable** | Taken back **at resolution** (no return exists). | If the clawback was short, ops settle the rest by hand (same steps below). |
| **Item fault** (the item had an issue) | Taken back **only after** the item is returned and the seller accepts the return in the app. The net earnings (after commission) are withdrawn automatically, once, and credited to the Rendasua account that funded the client's refund. If the seller already cashed out, what is available is taken and the rest is the shortfall. | If the seller disputes or does not answer in 1 day: ops decides. If the clawback came up short (the seller already cashed out), ops asks the seller to top up or nets it against the next payouts **by hand** (no automatic debt or netting yet). Close the follow-up with a note. |

Manual netting steps (Q4: is this acceptable until we build debt records?):
1. Open the follow-up. Note the shortfall (also in the alert).
2. Tell the seller in WhatsApp, with the order number and the amount.
3. At the next payout, deduct by hand from the seller's account (admin adjustment with the order number in the memo) or ask for a top-up.
4. Close the follow-up with the amount and date.

Rules of thumb:
- The seller is **never** charged before the item is accepted back.
- One follow-up per failed delivery, ever (idempotent). Closing twice does nothing.

## 6. Agent consequences (existing money rules, plus proposals)

| Fault | Money (today) | Proposed extra |
|---|---|---|
| Agent fault | The agent's hold for the order is **forfeited**. If the seller was **already paid**, it goes to **Rendasua (HQ)** to offset the platform-funded refund (decided 2026-12-06). If the seller was not paid, it goes to the business as before. | Warning on the first agent-fault failure; review after 2 in 30 days; suspend after 3 (**Q6**). |
| Client fault | The agent's hold is released, the agent gets 50 % of the fee. | None. |
| Item fault | The agent's hold is released. | None. |
| Item not returned within 72 h | Hold already settled by the fault rule (agent fault: to Rendasua if the seller was paid, else to the business). | Ops decides: treat as agent fault for the item value (**Q7**: who recovers it, and from what? The agent's hold may already be gone). |

## 7. What the admin queue shows

`GET /admin/failed-deliveries/followups?state=open` (permission: financial refunds), oldest first. Each row:
order number and currency, resolution (`agent_fault` / `client_fault` / `item_fault`), amount the platform refunded, when, the seller (name, phone), the agent (name, phone), the follow-up state and note. It also shows the return (`state`: pending = waiting for the agent, handed_over, accepted, disputed, closed; the earnings to take back and how much was taken). Actions, all by order id:
- `POST /admin/failed-deliveries/:orderId/followup/close` closes the follow-up with a required note.
- `POST /admin/failed-deliveries/:orderId/return/handover` with `{ destination: "store" | "hub", reference?, note? }`. `store` (default) marks the item handed over for the agent, or, when the item is `at_hub`, records that the hub delivered it to the seller (the seller is then asked). `hub` records the drop at a hub; `reference` is required.
- `POST /admin/failed-deliveries/:orderId/return/accept` accepts for the seller (runs the item-fault clawback, restocks, closes the follow-up).
- `POST /admin/failed-deliveries/:orderId/return/close` closes the return by hand with a required note (no clawback, no restock).

Ops alerts (push and email, one order manager per order, by country) are sent when the platform refunds a paid-out order, when a clawback is short, when a return is disputed, and when the agent or the seller has not acted in time.
The admin web page for this queue is not built yet (API only). **Q8:** build it as a tab on the admin Orders page?

## 8. Country notes

- **Cameroon:** amounts in FCFA; Mobile Money orders are refunded to the wallet (current behaviour); cash-out by the seller is common, so expect clawback shortfalls on item fault: keep return acceptance fast. Phone calls and WhatsApp are the main channel.
- **Canada:** card orders refund to the card (it can take 5 to 10 business days to show); amounts in CAD; email is a normal channel next to push.

## 9. Decisions and open questions

Decided (Samuel, 2026-12-06):
- **Q2** Hubs exist: the return supports store or hub (section 3). The repo has no hub model (`business_locations.location_type` has `warehouse` / `pickup_point` but those are seller-owned locations, not Rendasua hubs), so this is a destination plus a free-text reference.
- **Q3** Perishables skip the return and are written off by fault (section 4). Marker: `items.is_perishable`.
- **Q5** Agent-fault hold goes to Rendasua when the seller was already paid; to the business when not.
- **Q9** Ops alert after **1 day** for a missing handover, an item stuck at the hub, and no seller answer.
- **Q10** Every accepted return restocks (when the store chose to restore, for item fault).
- **Q11** Sellers can dispute an item-fault return; ops decide.

Still open:
1. Q1: ops resolves after 24 h, or auto-resolve as agent fault?
2. Q4: is manual netting acceptable until we build debt records?
3. Q6: agent penalties (warning, review, suspension thresholds)?
4. Q7: item not returned: who recovers the item value?
5. Q8: where should the admin queue live in the admin UI?
6. Q12: a **mixed** order (some perishable, some not) follows the normal return flow. Should the perishable lines be written off separately? (Not modelled.)
7. Q13: for a perishable write-off the reserved stock is left as is (not restocked, not deducted). The seller must adjust inventory by hand. Should the write-off deduct the quantity automatically?
8. Q14: the `is_perishable` flag defaults to false and about one in ten DEV items has it set. Do we need the item form / AI listing flow to ask for it, or an ops override per follow-up?

Hub follow-ups (gaps, not built):
- No hub table (name, address, city, hours, phone). Today the reference is free text, so it cannot be validated or listed.
- Hub staff cannot confirm anything in the app: ops record every hub step by hand, so a hub drop is only as fast as ops.
- No hub inventory or tracking of how long an item stays at a hub beyond the 1-day ops alert.
- The hub-to-seller leg has no courier assignment: ops arrange it outside the app (agent, hub courier, seller collects).
- No per-city list of hubs in the app for the agent to choose from; ops tell the agent which hub (Cameroon: Douala, Yaoundé; Canada: Toronto) by phone or WhatsApp.
