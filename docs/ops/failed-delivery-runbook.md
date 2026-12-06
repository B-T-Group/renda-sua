# Failed delivery runbook (proposal for review)

Status: **proposal**, not yet agreed. Items marked **Q** are open decisions for Samuel.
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
| T+24 h | Item should be back. If not handed over, ops calls again. |
| T+72 h (3 days after the resolution) | Automatic ops alert "item not handed over" (once). Ops lead decides (see section 6, "item not returned"). |

Where the item goes:
- **Default: back to the seller's store** (the pickup location on the order).
- **Hub:** only if the store is closed or unreachable (for example, store closed for days). **Q2:** do we have hubs or a drop point in Douala / Yaoundé / Toronto? If not, the store is the only destination and the agent keeps the item safe until it reopens.
- Cameroon: motorbike agents usually return the same day, so use 24 h. Items far outside the city (inter-city) get 48 h.
- Canada: a courier-style delivery is usually same day; 24 h too, but allow 48 h for rural addresses.

The agent confirms the drop in the app ("I brought it back"); ops can mark it handed over on the agent's behalf (phone confirmation, for example a store photo on WhatsApp). The seller then gets a push and an in-app request: **Accept** (item is back and fine) or **Dispute** (item missing, damaged, wrong).
- **Accept** on an item fault: the seller's net earnings for the order are taken back (see section 5). On an agent or client fault nothing is taken from the seller.
- **Dispute** (a note is required): ops are alerted and decide by hand. Ops can still accept on the seller's behalf afterwards, or close the return with a note.
- **No answer in 3 days** after the handover: ops are alerted (once). Nothing is taken from the seller until the return is accepted.

## 4. What happens to the item

| Case | Outcome |
|---|---|
| Sealed, non-perishable | Back into the seller's stock. Stock is restored **once**, when the seller accepts the return (agent and client fault always; item fault only if the store chose "restore inventory"). |
| Opened or damaged by the agent | Seller disputes; ops decides who bears the loss (agent fault: see section 6). |
| Item had the issue (item fault) | The seller decides: repair, replace, or write off. Stock is **not** restored unless the store chose "restore inventory" when resolving. The seller's earnings are taken back on accept either way. |
| Perishable (food, fresh goods) | No return. After the delivery window, the agent may be allowed to keep or discard it; the seller still follows the same payout rules below. **Q3:** for perishables, do we skip the return step entirely and treat it as a write-off by fault (agent fault: platform absorbs; client fault: keep the fee; item fault: seller absorbs)? |
| Client refuses at the door and the item is reusable | Back to stock after seller accept, like sealed items. |
| Item lost | Ops records it and uses section 5 to settle with the seller. |

## 5. Settling with the seller when the platform refunded but the seller was paid

By fault:

| Fault | Seller's earnings | What ops does |
|---|---|---|
| **Agent fault** | Seller **keeps** them. The platform absorbs the refund. | Make sure the item is back and accepted, then close the follow-up. |
| **Client fault** | Seller **keeps** them plus its 50 % of the fee. | Same: item back and accepted, close the follow-up. |
| **Item fault** (the item had an issue) | Taken back **only after** the item is returned and the seller accepts the return in the app. The net earnings (after commission) are withdrawn automatically, once, and credited to the Rendasua account that funded the client's refund. If the seller already cashed out, what is available is taken and the rest is the shortfall. | If the seller disputes or does not answer in 3 days: ops decides. If the clawback came up short (the seller already cashed out), ops asks the seller to top up or nets it against the next payouts **by hand** (no automatic debt or netting yet). Close the follow-up with a note. |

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
| Item not returned within 72 h | Hold already settled by the fault rule. | Ops decides: treat as agent fault for the item value (**Q7**: who recovers it, and from what? The agent's hold may already be gone). |

## 7. What the admin queue shows

`GET /admin/failed-deliveries/followups?state=open` (permission: financial refunds), oldest first. Each row:
order number and currency, resolution (`agent_fault` / `client_fault` / `item_fault`), amount the platform refunded, when, the seller (name, phone), the agent (name, phone), the follow-up state and note. It also shows the return (`state`: pending = waiting for the agent, handed_over, accepted, disputed, closed; the earnings to take back and how much was taken). Actions, all by order id:
- `POST /admin/failed-deliveries/:orderId/followup/close` closes the follow-up with a required note.
- `POST /admin/failed-deliveries/:orderId/return/handover` marks the item handed over for the agent.
- `POST /admin/failed-deliveries/:orderId/return/accept` accepts for the seller (runs the item-fault clawback, restocks, closes the follow-up).
- `POST /admin/failed-deliveries/:orderId/return/close` closes the return by hand with a required note (no clawback, no restock).

Ops alerts (push and email, one order manager per order, by country) are sent when the platform refunds a paid-out order, when a clawback is short, when a return is disputed, and when the agent or the seller has not acted in time.
The admin web page for this queue is not built yet (API only). **Q8:** build it as a tab on the admin Orders page?

## 8. Country notes

- **Cameroon:** amounts in FCFA; Mobile Money orders are refunded to the wallet (current behaviour); cash-out by the seller is common, so expect clawback shortfalls on item fault: keep return acceptance fast. Phone calls and WhatsApp are the main channel.
- **Canada:** card orders refund to the card (it can take 5 to 10 business days to show); amounts in CAD; email is a normal channel next to push.

## 9. Open questions (summary)

1. Q1: ops resolves after 24 h, or auto-resolve as agent fault?
2. Q2: do we have a hub or drop point, or only the store?
3. Q3: perishables: skip the return and write off by fault?
4. Q4: is manual netting acceptable until we build debt records?
5. ~~Q5~~ Decided: the forfeit goes to Rendasua when the seller was already paid.
6. Q6: agent penalties (warning, review, suspension thresholds)?
7. Q7: item not returned: who recovers the item value?
8. Q8: where should the admin queue live in the admin UI?
9. Is 3 days (no handover, or no seller answer) the right wait before ops are alerted?
10. Agent and client fault returns also restore stock on accept (the item goes back to the shelf). Today only an item fault with "restore inventory" restocked, and an agent or client fault left stock reserved. OK to change?
11. Should a seller be able to dispute an item-fault return whose item really is faulty (the whole point of the fault), or is Dispute only for "item missing or not what was sent"? Today any return can be disputed, and ops decides.
