"""Slack webhook alerts for order lifecycle events (async Lambda)."""
from __future__ import annotations

import json
import os
import re
import time
from typing import Any, Dict, List, Optional

import requests

_MAX_RETRIES = 4
_BASE_SLEEP_SEC = 0.5
_TIMEOUT_SEC = 10



_APP_HOST_BY_MARKETING_HOST = {
    "rendasua.com": "app.rendasua.com",
    "www.rendasua.com": "app.rendasua.com",
    "dev.rendasua.com": "dev-app.rendasua.com",
}


def _public_app_base() -> str:
    """App host origin: admin and order pages live on app.rendasua.com (dev-app on DEV)."""
    explicit = (os.environ.get("PUBLIC_APP_WEB_URL") or "").strip().rstrip("/")
    if explicit:
        return explicit
    base = (os.environ.get("PUBLIC_WEB_APP_URL") or "").strip().rstrip("/")
    match = re.match(r"^(https?://)([^/]+)(.*)$", base)
    if not match:
        return base
    app_host = _APP_HOST_BY_MARKETING_HOST.get(match.group(2).lower())
    if not app_host:
        return base
    return f"{match.group(1)}{app_host}{match.group(3)}"

def _slack_log_info(msg: str, **kwargs: Any) -> None:
    ctx = " ".join(f"{k}={v}" for k, v in kwargs.items())
    print(f"[INFO] [slack_notifications] {msg}" + (f" | {ctx}" if ctx else ""))


def _slack_log_error(msg: str, error: Exception | None = None, **kwargs: Any) -> None:
    ctx = " ".join(f"{k}={v}" for k, v in kwargs.items())
    err = f" | error={str(error)}" if error else ""
    print(
        f"[ERROR] [slack_notifications] {msg}"
        + (f" | {ctx}" if ctx else "")
        + err
    )


def _escape_mrkdwn(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _fmt_money(amount: float, currency: str) -> str:
    return f"{amount:g} {_escape_mrkdwn(currency)}"


def _build_items_preview(order_items: List[Dict[str, Any]], limit: int = 5) -> str:
    lines: List[str] = []
    for it in order_items[:limit]:
        name = _escape_mrkdwn(str(it.get("name", "")))
        qty = it.get("quantity", 0)
        lines.append(f"• {name} x{qty}")
    if len(order_items) > limit:
        lines.append(f"_…and {len(order_items) - limit} more_")
    return "\n".join(lines) if lines else "_No items_"


def _slack_success(status_code: int, body: str) -> bool:
    if status_code != 200:
        return False
    stripped = (body or "").strip()
    return stripped in ("", "ok")


def _should_retry_status(status_code: int) -> bool:
    return status_code >= 500 or status_code == 429


def _post_once(url: str, payload: Dict[str, Any]) -> tuple[int, str]:
    resp = requests.post(
        url,
        data=json.dumps(payload),
        headers={"Content-Type": "application/json; charset=utf-8"},
        timeout=_TIMEOUT_SEC,
    )
    return resp.status_code, resp.text or ""


def _sleep_before_retry(attempt: int) -> None:
    time.sleep(_BASE_SLEEP_SEC * (2**attempt))


def _slack_posting_enabled() -> bool:
    deploy = (os.environ.get("ENVIRONMENT") or "development").strip().lower()
    if deploy != "development":
        return True
    flag = (os.environ.get("SLACK_ORDER_ALERTS_IN_DEVELOPMENT") or "").strip().lower()
    return flag in ("1", "true", "yes", "on")


def _environment_context_block() -> Dict[str, Any]:
    """CDK sets ENVIRONMENT to development | production (and possibly staging)."""
    raw = (os.environ.get("ENVIRONMENT") or "development").strip().lower()
    display = _escape_mrkdwn(raw)
    if raw == "production":
        icon = "🟢"
    elif raw == "staging":
        icon = "🟠"
    else:
        icon = "🔵"
    text = f"{icon} *Environment:* `{display}`"
    return {"type": "context", "elements": [{"type": "mrkdwn", "text": text}]}


def _title_block(event_kind: str) -> Dict[str, Any]:
    titles = {
        "order.created": "*🛒 New Order Received!*",
        "order.completed": "*✅ Order Completed!*",
        "order.cancelled": "*🚫 Order Cancelled!*",
    }
    title = titles.get(event_kind, "*Order Updated*")
    return {"type": "section", "text": {"type": "mrkdwn", "text": title}}


def _manage_order_link_block(order_id: str) -> Optional[Dict[str, Any]]:
    base = _public_app_base()
    if not base or not order_id:
        return None
    href = f"{base}/orders/{order_id}"
    text = f"*Manage order:* <{href}|Open in dashboard>"
    return {"type": "section", "text": {"type": "mrkdwn", "text": text}}


def _lifecycle_totals_block(totals: Dict[str, int]) -> Dict[str, Any]:
    completed = int(totals.get("completedTotal", 0))
    cancelled = int(totals.get("cancelledTotal", 0))
    return {
        "type": "section",
        "fields": [
            {"type": "mrkdwn", "text": f"*All-time completed orders:*\n{completed}"},
            {"type": "mrkdwn", "text": f"*All-time cancelled orders:*\n{cancelled}"},
        ],
    }


def _customer_order_fields(data: Dict[str, Any], cur: str) -> Dict[str, Any]:
    client_raw = str(data.get("clientName") or "").strip() or "Unknown"
    client = _escape_mrkdwn(client_raw)
    order_no = _escape_mrkdwn(str(data.get("orderNumber") or ""))
    status = _escape_mrkdwn(str(data.get("orderStatus") or ""))
    total = _fmt_money(float(data.get("totalAmount", 0)), cur)
    return {
        "type": "section",
        "fields": [
            {"type": "mrkdwn", "text": f"*Customer:*\n{client}"},
            {"type": "mrkdwn", "text": f"*Order:*\n`{order_no}`"},
            {"type": "mrkdwn", "text": f"*Status:*\n{status}"},
            {"type": "mrkdwn", "text": f"*Total:*\n{total}"},
        ],
    }


def _business_address_fields(data: Dict[str, Any]) -> Dict[str, Any]:
    biz = _escape_mrkdwn(str(data.get("businessName") or ""))
    loc = _escape_mrkdwn(str(data.get("businessLocationName") or ""))
    addr = _escape_mrkdwn(str(data.get("deliveryAddress") or "—"))
    business_line = f"{biz} — {loc}" if loc else biz
    return {
        "type": "section",
        "fields": [
            {"type": "mrkdwn", "text": f"*Business / location:*\n{business_line}"},
            {"type": "mrkdwn", "text": f"*Delivery address:*\n{addr}"},
        ],
    }


def _delivery_fee_fields(data: Dict[str, Any], cur: str) -> Dict[str, Any]:
    base_fee = float(data.get("deliveryFee", 0))
    km_fee = float(data.get("fastDeliveryFee", 0))
    delivery_txt = _fmt_money(base_fee + km_fee, cur)
    base_txt = _fmt_money(base_fee, cur)
    km_txt = _fmt_money(km_fee, cur)
    return {
        "type": "section",
        "fields": [
            {"type": "mrkdwn", "text": f"*Delivery fee (total):*\n{delivery_txt}"},
            {"type": "mrkdwn", "text": f"*Base / per-km:*\n{base_txt} + {km_txt}"},
        ],
    }


def _payment_fields(data: Dict[str, Any]) -> Dict[str, Any]:
    pay_method = _escape_mrkdwn(str(data.get("paymentMethod") or "—"))
    pay_status = _escape_mrkdwn(str(data.get("paymentStatus") or "—"))
    return {
        "type": "section",
        "fields": [
            {"type": "mrkdwn", "text": f"*Payment method:*\n{pay_method}"},
            {"type": "mrkdwn", "text": f"*Payment status:*\n{pay_status}"},
        ],
    }


def _cancellation_fields(
    cancellation_reason: Optional[str],
    cancelled_by: Optional[str],
) -> Dict[str, Any]:
    reason = _escape_mrkdwn((cancellation_reason or "").strip() or "No reason provided")
    actor = _escape_mrkdwn((cancelled_by or "").strip() or "Unknown")
    return {
        "type": "section",
        "fields": [
            {"type": "mrkdwn", "text": f"*Cancelled by:*\n{actor}"},
            {"type": "mrkdwn", "text": f"*Cancellation reason:*\n{reason}"},
        ],
    }


def _items_and_context_blocks(data: Dict[str, Any]) -> List[Dict[str, Any]]:
    items_block = _build_items_preview(list(data.get("orderItems") or []))
    oid = _escape_mrkdwn(str(data.get("orderId") or ""))
    return [
        {"type": "section", "text": {"type": "mrkdwn", "text": f"*Items:*\n{items_block}"}},
        {"type": "context", "elements": [{"type": "mrkdwn", "text": f"Order id `{oid}`"}]},
    ]


def build_order_slack_payload(
    event_kind: str,
    data: Dict[str, Any],
    lifecycle_totals: Optional[Dict[str, int]] = None,
    cancellation_reason: Optional[str] = None,
    cancelled_by: Optional[str] = None,
) -> Dict[str, Any]:
    cur = str(data.get("currency") or "USD")
    oid = str(data.get("orderId") or "")
    blocks: List[Dict[str, Any]] = [
        _environment_context_block(),
        _title_block(event_kind),
    ]
    link = _manage_order_link_block(oid)
    if link:
        blocks.append(link)
    blocks.append(_customer_order_fields(data, cur))
    blocks.append(_business_address_fields(data))
    blocks.append(_delivery_fee_fields(data, cur))
    blocks.append(_payment_fields(data))
    if event_kind == "order.cancelled":
        blocks.append(_cancellation_fields(cancellation_reason, cancelled_by))
    if event_kind in ("order.completed", "order.cancelled") and lifecycle_totals is not None:
        blocks.append(_lifecycle_totals_block(lifecycle_totals))
    blocks.extend(_items_and_context_blocks(data))
    return {"blocks": blocks}


def _handle_failed_attempt(
    attempt: int, status_code: int, body: str, exc: Exception | None
) -> bool:
    if attempt >= _MAX_RETRIES - 1:
        return False
    preview = (body or "")[:200]
    if exc is not None:
        _slack_log_error("Slack request error; retrying", exc, attempt=attempt + 1)
    else:
        _slack_log_error(
            "Slack POST failed; retrying",
            None,
            status=status_code,
            body_preview=preview,
            attempt=attempt + 1,
        )
    _sleep_before_retry(attempt)
    return True


def post_slack_order_alert(payload: Dict[str, Any], webhook_url: str) -> bool:
    url = webhook_url.strip()
    if not url:
        _slack_log_info("Slack webhook URL not set; skipping Slack notification")
        return False

    for attempt in range(_MAX_RETRIES):
        try:
            status_code, body = _post_once(url, payload)
            if _slack_success(status_code, body):
                _slack_log_info("Slack notification sent", attempt=attempt + 1)
                return True
            if status_code < 400:
                _slack_log_info("Slack accepted", status=status_code, body_preview=body[:200])
                return True
            if _should_retry_status(status_code) and _handle_failed_attempt(
                attempt, status_code, body, None
            ):
                continue
            _slack_log_error(
                "Slack POST failed (no retry)",
                None,
                status=status_code,
                body_preview=body[:200],
            )
            return False
        except requests.RequestException as exc:
            if _handle_failed_attempt(attempt, 0, "", exc):
                continue
            _slack_log_error("Slack request error (exhausted retries)", exc)
            return False
    return False


def send_slack_for_order_event(
    event_kind: str,
    order_data: Optional[Dict[str, Any]],
    lifecycle_totals: Optional[Dict[str, int]] = None,
    cancellation_reason: Optional[str] = None,
    cancelled_by: Optional[str] = None,
) -> bool:
    if not _slack_posting_enabled():
        _slack_log_info(
            "Slack skipped for development (set SLACK_ORDER_ALERTS_IN_DEVELOPMENT=true to enable)"
        )
        return False
    if not order_data:
        _slack_log_error("No order data for Slack notification", None)
        return False
    webhook = os.environ.get("SLACK_ORDER_WEBHOOK_URL", "").strip()
    if not webhook:
        _slack_log_info("SLACK_ORDER_WEBHOOK_URL unset; skipping Slack")
        return False
    payload = build_order_slack_payload(
        event_kind,
        order_data,
        lifecycle_totals,
        cancellation_reason,
        cancelled_by,
    )
    return post_slack_order_alert(payload, webhook)


# --- Export orders (#934 follow-up): admin alert on submit / resubmit -------


def _export_admin_link_block(export_order_id: str) -> Optional[Dict[str, Any]]:
    base = _public_app_base()
    if not base or not export_order_id:
        return None
    href = f"{base}/admin/export-orders/{export_order_id}"
    text = f"*Review it:* <{href}|Open in admin>"
    return {"type": "section", "text": {"type": "mrkdwn", "text": text}}


def _export_quantity_text(data: Dict[str, Any]) -> str:
    qty = data.get("quantity")
    unit = str(data.get("unit") or "").strip()
    if qty is None or qty == "":
        return "—"
    try:
        qty_text = f"{float(qty):g}"
    except (TypeError, ValueError):
        qty_text = str(qty)
    return _escape_mrkdwn(f"{qty_text} {unit}".strip())


def _export_field(label: str, value: Any) -> Dict[str, str]:
    text = _escape_mrkdwn(str(value)) if value not in (None, "") else "—"
    return {"type": "mrkdwn", "text": f"*{label}:*\n{text}"}


def build_export_order_slack_payload(data: Dict[str, Any]) -> Dict[str, Any]:
    """Slack blocks for a new (or resubmitted) export order waiting for review."""
    export_order_id = str(data.get("orderId") or "")
    resubmitted = bool(data.get("resubmitted"))
    title = (
        "*🔁 Export order resubmitted*"
        if resubmitted
        else "*📦 New export order*"
    )
    blocks: List[Dict[str, Any]] = [
        _environment_context_block(),
        {"type": "section", "text": {"type": "mrkdwn", "text": title}},
    ]
    link = _export_admin_link_block(export_order_id)
    if link:
        blocks.append(link)
    blocks.append(
        {
            "type": "section",
            "fields": [
                _export_field("BC number", data.get("bcNumber")),
                _export_field("Item", data.get("itemName")),
                {"type": "mrkdwn", "text": f"*Quantity:*\n{_export_quantity_text(data)}"},
                _export_field("Buyer market", data.get("buyerCountryCode")),
                _export_field("Seller", data.get("sellerBusinessName")),
            ],
        }
    )
    blocks.append(
        {
            "type": "context",
            "elements": [
                {
                    "type": "mrkdwn",
                    "text": f"Export order id `{_escape_mrkdwn(export_order_id)}`",
                }
            ],
        }
    )
    return {"blocks": blocks}


def send_slack_for_export_order(data: Optional[Dict[str, Any]]) -> bool:
    """Post the export-order admin alert to the order alerts channel. Never raises."""
    if not _slack_posting_enabled():
        _slack_log_info(
            "Slack skipped for development (set SLACK_ORDER_ALERTS_IN_DEVELOPMENT=true to enable)"
        )
        return False
    if not data or not data.get("orderId"):
        _slack_log_error("No export order data for Slack notification", None)
        return False
    webhook = os.environ.get("SLACK_ORDER_WEBHOOK_URL", "").strip()
    if not webhook:
        _slack_log_info("SLACK_ORDER_WEBHOOK_URL unset; skipping Slack")
        return False
    try:
        return post_slack_order_alert(build_export_order_slack_payload(data), webhook)
    except Exception as exc:  # pragma: no cover - defensive
        _slack_log_error("Export order Slack alert failed", exc)
        return False
