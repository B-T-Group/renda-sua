"""Main Lambda handler for order status notifications."""
import json
import os
import requests
from dataclasses import dataclass
from rendasua_core_packages.models import Order
from rendasua_core_packages.utilities import format_full_address
from rendasua_core_packages.hasura_client.base import HasuraClient, HasuraClientConfig
from rendasua_core_packages.hasura_client.commission_service import get_rendasua_hq_user
from rendasua_core_packages.utilities.cancellation_fee import (
    CANCELLATION_FEE_PERCENT_KEY,
    InvalidFeePercentError,
    item_subtotal_after_discounts,
    normalize_fee_country_code,
    percent_fee,
    select_fee_percent,
)
from typing import Dict, Any, Optional
from rendasua_core_packages.hasura_client import (
    get_order_with_location,
    get_complete_order_details,
    get_order_details_for_notification,
    get_platform_order_lifecycle_counts,
    get_order_hold,
    get_account_by_user_and_currency,
    get_reference_held_amount,
    register_account_transaction,
    update_order_hold_status,
    get_cancellation_fee_percent_rows,
    get_order_business_location_country_strict,
    register_cancellation_fee_transactions,
)
from rendasua_core_packages.hasura_client.orders_service import create_pending_agent_notification
from slack_notifications import send_slack_for_export_order, send_slack_for_order_event
from rendasua_core_packages.secrets_manager import get_hasura_admin_secret, get_google_maps_api_key

@dataclass
class SQSEventMessage:
    """SQS event message format."""
    eventType: str  # order.created, order.completed, order.status.updated, order.cancelled
    orderId: str
    timestamp: str
    status: Optional[str] = None  # Only for order.status.updated
    previousStatus: Optional[str] = None  # order.status.updated + order.cancelled
    actorUserId: Optional[str] = None  # Only for order.status.updated
    cancelledBy: Optional[str] = None  # Only for order.cancelled
    cancellationReason: Optional[str] = None  # Only for order.cancelled
    orderStatus: Optional[str] = None  # Only for order.cancelled

def log_info(message: str, **kwargs):
    """Log info message with optional context."""
    context_str = " ".join([f"{k}={v}" for k, v in kwargs.items()])
    print(f"[INFO] {message}" + (f" | {context_str}" if context_str else ""))


def log_error(message: str, error: Exception | None = None, **kwargs):
    """Log error message with optional context and exception."""
    context_str = " ".join([f"{k}={v}" for k, v in kwargs.items()])
    error_str = f" | error={str(error)}" if error else ""
    print(f"[ERROR] {message}" + (f" | {context_str}" if context_str else "") + error_str)


def extract_order_id_from_sqs_record(record: Dict[str, Any]) -> Optional[str]:
    """Extract order ID from SQS record."""
    try:
        body = json.loads(record.get("body", "{}"))
        order_id = body.get("orderId")
        log_info("Extracted order ID from SQS record", order_id=order_id)
        return order_id
    except Exception as e:
        log_error("Error extracting order ID from SQS record", error=e)
        return None


def parse_sqs_event_message(record: Dict[str, Any]) -> Optional[SQSEventMessage]:
    """Parse SQS event message from record."""
    try:
        body = json.loads(record.get("body", "{}"))
        message = SQSEventMessage(
            eventType=body.get("eventType"),
            orderId=body.get("orderId"),
            timestamp=body.get("timestamp"),
            status=body.get("status"),
            previousStatus=body.get("previousStatus"),
            actorUserId=body.get("actorUserId"),
            cancelledBy=body.get("cancelledBy"),
            cancellationReason=body.get("cancellationReason"),
            orderStatus=body.get("orderStatus"),
        )
        log_info(
            "Parsed SQS event message",
            event_type=message.eventType,
            order_id=message.orderId,
            status=message.status,
            cancelled_by=message.cancelledBy,
        )
        return message
    except Exception as e:
        log_error("Error parsing SQS event message", error=e, body=record.get("body", ""))
        return None


def _send_slack_order_alert_safe(
    order_id: str,
    event_kind: str,
    environment: str,
    cancellation_reason: Optional[str] = None,
    cancelled_by: Optional[str] = None,
) -> None:
    """Post Slack order alert; logs errors and never raises."""
    hasura_endpoint = os.environ.get("GRAPHQL_ENDPOINT")
    if not hasura_endpoint:
        log_error("GRAPHQL_ENDPOINT not configured; skipping Slack order alert")
        return
    try:
        hasura_admin_secret = get_hasura_admin_secret(environment)
        details = get_order_details_for_notification(
            order_id, hasura_endpoint, hasura_admin_secret
        )
        lifecycle_totals = None
        if event_kind in ("order.completed", "order.cancelled"):
            lifecycle_totals = get_platform_order_lifecycle_counts(
                hasura_endpoint, hasura_admin_secret
            )
        send_slack_for_order_event(
            event_kind,
            details,
            lifecycle_totals,
            cancellation_reason,
            cancelled_by,
        )
    except Exception as exc:
        log_error(
            "Slack order alert failed (non-fatal)",
            error=exc,
            order_id=order_id,
            event_kind=event_kind,
        )


def ready_for_pickup_handler(
    order: Order,
    order_id: str,
    event_type: str,
    hasura_endpoint: str,
    hasura_admin_secret: str,
    environment: str,
    proximity_radius_km: float,
) -> Dict[str, Any]:
    """
    Handle ready_for_pickup status by creating a pending notification record.
    Notifications will be processed by the scheduled notify-agents Lambda.
    
    Args:
        order: Order object with location data
        order_id: Order ID
        event_type: Type of event
        hasura_endpoint: Hasura GraphQL endpoint
        hasura_admin_secret: Hasura admin secret
        environment: Environment name
        proximity_radius_km: Proximity radius in kilometers (not used here, kept for compatibility)
        
    Returns:
        Result dictionary with success status and details
    """
    log_info(
        "Processing ready_for_pickup status - creating pending notification record",
        order_id=order_id,
    )

    if getattr(order, "fulfillment_method", None) == "pickup":
        log_info(
            "Skipping agent proximity notification for store pickup order",
            order_id=order_id,
        )
        return {
            "success": True,
            "message": "Store pickup order — no agent proximity notification",
            "order_id": order_id,
            "notifications_sent": 0,
        }
    
    # Check if business location has coordinates
    address = order.business_location.address
    log_info(
        "Checking business location coordinates",
        order_id=order_id,
        latitude=address.latitude,
        longitude=address.longitude,
    )
    
    if address.latitude is None or address.longitude is None:
        log_error(
            "Business location coordinates not available",
            order_id=order_id,
            address=format_full_address(address) if address else "NA",
        )
        return {
            "success": False,
            "error": f"Business location coordinates not available for order {order_id}",
        }
    
    # Create pending notification record
    notification_id = create_pending_agent_notification(
        order_id=order_id,
        notification_type="order_proximity",
        hasura_endpoint=hasura_endpoint,
        hasura_admin_secret=hasura_admin_secret
    )
    
    if notification_id:
        log_info(
            "Pending notification record created successfully",
            order_id=order_id,
            notification_id=notification_id,
        )
        return {
            "success": True,
            "message": f"Created pending notification for {event_type} event",
            "order_id": order_id,
            "notification_id": notification_id,
        }
    else:
        # Notification record may already exist (duplicate event) or creation failed
        log_info(
            "Notification record already exists or creation failed",
            order_id=order_id,
        )
        return {
            "success": True,
            "message": f"Notification record already exists for order {order_id}",
            "order_id": order_id,
        }


def process_order_event(
    order_id: str,
    event_type: str,
    environment: str,
    order_status: Optional[str] = None
) -> Dict[str, Any]:
    """
    Process order event and route to appropriate status handler.
    
    Args:
        order_id: Order ID to process
        event_type: Type of event (order.created, order.completed, order.status.updated)
        environment: Environment name (development or production)
        order_status: Optional order status. If not provided, will be fetched from order.
        
    Returns:
        Result dictionary with success status and details
    """
    try:
        log_info(
            "Starting order event processing",
            order_id=order_id,
            event_type=event_type,
            environment=environment,
        )

        # Short-circuit: if the status is known upfront and has no handler, skip
        # the expensive DB + Google Maps fetch entirely.
        if order_status is not None and order_status != "ready_for_pickup":
            log_info(
                "No handler for status - doing nothing",
                order_id=order_id,
                status=order_status,
            )
            return {
                "success": True,
                "message": f"No action required for status: {order_status}",
                "notifications_sent": 0,
                "order_status": order_status,
            }
        
        # Get configuration
        hasura_endpoint = os.environ.get("GRAPHQL_ENDPOINT")
        proximity_radius_km = float(os.environ.get("PROXIMITY_RADIUS_KM", "10"))
        log_info(
            "Loaded configuration",
            hasura_endpoint=hasura_endpoint,
            proximity_radius_km=proximity_radius_km,
        )
        
        if not hasura_endpoint:
            log_error("GRAPHQL_ENDPOINT not configured")
            return {
                "success": False,
                "error": "GRAPHQL_ENDPOINT not configured",
            }
        
        # Get secrets
        try:
            hasura_admin_secret = get_hasura_admin_secret(environment)
        except ValueError as e:
            log_error("Failed to retrieve Hasura admin secret", error=e)
            return {
                "success": False,
                "error": "Failed to retrieve Hasura admin secret",
            }
        google_maps_api_key = get_google_maps_api_key(environment)
        
        # Fetch order with location
        log_info("Fetching order with location data", order_id=order_id)
        order = get_order_with_location(
            order_id,
            hasura_endpoint,
            hasura_admin_secret,
            google_maps_api_key
        )
        
        if not order:
            log_error("Order not found", order_id=order_id)
            return {
                "success": False,
                "error": f"Order {order_id} not found",
            }
        
        log_info(
            "Order fetched successfully",
            order_id=order.id,
            order_number=order.order_number,
            business_location=order.business_location.name,
            current_status=order.current_status,
        )
        
        # Use provided status or fetch from order
        status = order_status if order_status is not None else order.current_status
        
        if not status:
            log_error("Order status not available", order_id=order_id)
            return {
                "success": False,
                "error": "Order status not available",
            }
        
        log_info("Routing to status handler", order_id=order_id, status=status)
        
        # Route to appropriate handler based on status
        if status == "ready_for_pickup":
            return ready_for_pickup_handler(
                order,
                order_id,
                event_type,
                hasura_endpoint,
                hasura_admin_secret,
                environment,
                proximity_radius_km,
            )
        else:
            # No handler for this status - do nothing
            log_info(
                "No handler for status - doing nothing",
                order_id=order_id,
                status=status,
            )
            return {
                "success": True,
                "message": f"No action required for status: {status}",
                "notifications_sent": 0,
                "order_status": status,
            }
        
    except Exception as e:
        log_error(
            "Error processing order event",
            error=e,
            order_id=order_id,
            event_type=event_type,
        )
        import traceback
        traceback.print_exc()
        return {
            "success": False,
            "error": str(e),
        }


def handle_order_created(event: Dict[str, Any]) -> Dict[str, Any]:
    """Handle order.created event."""
    log_info("Handling order.created event")
    
    record = event.get("Records", [{}])[0]
    message = parse_sqs_event_message(record)
    
    if not message:
        log_error("Failed to parse event message in handle_order_created")
        return {"success": False, "error": "Failed to parse event message"}
    
    environment = os.environ.get("ENVIRONMENT", "development")
    _send_slack_order_alert_safe(message.orderId, "order.created", environment)
    # Order status will be fetched from the order in process_order_event
    return process_order_event(message.orderId, "order.created", environment, order_status=None)


def handle_order_completed(event: Dict[str, Any]) -> Dict[str, Any]:
    """Handle order.completed event."""
    log_info("Handling order.completed event")
    
    record = event.get("Records", [{}])[0]
    message = parse_sqs_event_message(record)
    
    if not message:
        log_error("Failed to parse event message in handle_order_completed")
        return {"success": False, "error": "Failed to parse event message"}

    environment = os.environ.get("ENVIRONMENT", "development")
    _send_slack_order_alert_safe(message.orderId, "order.completed", environment)
    # Settlement (item at pickup, delivery at complete) runs in NestJS; this handler only notifies.
    notification_result = process_order_event(message.orderId, "order.completed", environment, order_status=None)

    return {
        "success": notification_result.get("success", False),
        "notifications": notification_result,
    }


def handle_order_status_updated(event: Dict[str, Any]) -> Dict[str, Any]:
    """Handle order.status.updated event."""
    log_info("Handling order.status.updated event")

    record = event.get("Records", [{}])[0]
    message = parse_sqs_event_message(record)

    if not message:
        log_error("Failed to parse event message in handle_order_status_updated")
        return {"success": False, "error": "Failed to parse event message"}

    environment = os.environ.get("ENVIRONMENT", "development")
    event_type = f"order.status.updated.{message.status}" if message.status else "order.status.updated"
    log_info("Processing status update event", status=message.status, event_type=event_type)
    process_result = process_order_event(
        message.orderId, event_type, environment, order_status=message.status
    )

    nest_notify_ok = True
    nest_notify_detail = ""
    prev = (message.previousStatus or "").strip()
    if message.orderId and prev and message.status:
        from rendasua_core_packages.notification_handler.nest_order_status_notifications_client import (
            notify_order_status_change_via_nest_api,
        )

        log_info(
            "Calling Nest order status notify",
            order_id=message.orderId,
            previous_status=prev,
            new_status=message.status,
            actor_user_id=message.actorUserId,
        )
        ok, detail = notify_order_status_change_via_nest_api(
            message.orderId,
            prev,
            message.actorUserId,
        )
        nest_notify_ok = ok
        nest_notify_detail = detail
        if ok:
            log_info(
                "Nest order status notify succeeded",
                order_id=message.orderId,
                previous_status=prev,
                new_status=message.status,
            )
        else:
            log_error(
                "Nest order status notify failed",
                detail=detail,
                order_id=message.orderId,
            )
    else:
        log_info(
            "Skipping Nest order status notify (missing previousStatus or status)",
            order_id=message.orderId,
            previous_status=message.previousStatus,
            status=message.status,
        )

    out: Dict[str, Any] = {**process_result, "nest_notify_ok": nest_notify_ok}
    if nest_notify_detail:
        out["nest_notify_detail"] = nest_notify_detail
    return out


CLIENT_NO_SHOW_REASON = "client_no_show"


def client_cancellation_fee_applies(
    order: Any,
    cancelled_by: str,
    previous_status: Optional[str],
    cancellation_reason: Optional[str] = None,
) -> bool:
    """Charge after confirm, but not for unpaid pay-after cooked food.

    Pay-at-delivery / pay-at-pickup orders NEVER carry a cancellation fee (no hold, no
    wallet charge, no alert). Cooked-food "pay after merchant confirm" orders are stored
    with payment_timing pay_at_pickup but the client pays up front after confirm, so they
    keep the paid/authorized rule below.

    A merchant pickup no-show (`cancelled_by=business`, reason `client_no_show`) charges
    the same percent fee once the order was ready and paid.
    """
    no_show = _is_client_no_show(cancelled_by, previous_status, cancellation_reason)
    if cancelled_by != "client" and not no_show:
        return False
    if not no_show and previous_status not in ("confirmed", "preparing", "ready_for_pickup"):
        return False
    pay_after_confirm = getattr(order, "pay_after_merchant_confirm", None) is True
    if not pay_after_confirm and getattr(order, "payment_timing", None) in (
        "pay_at_delivery",
        "pay_at_pickup",
    ):
        if not no_show:
            return False
    if not pay_after_confirm and not no_show:
        return True
    payment_status = (getattr(order, "payment_status", None) or "").lower()
    return payment_status in ("paid", "authorized")


def _is_client_no_show(
    cancelled_by: str,
    previous_status: Optional[str],
    cancellation_reason: Optional[str],
) -> bool:
    return (
        cancelled_by == "business"
        and previous_status == "ready_for_pickup"
        and (cancellation_reason or "").strip() == CLIENT_NO_SHOW_REASON
    )


def resolve_platform_account_id(
    currency: str, hasura_endpoint: str, hasura_admin_secret: str
) -> Optional[str]:
    """RendaSua HQ wallet in the order currency (same account item commissions use)."""
    client = HasuraClient(HasuraClientConfig(endpoint=hasura_endpoint, admin_secret=hasura_admin_secret))
    hq_user = get_rendasua_hq_user(client)
    if not hq_user:
        return None
    account = get_account_by_user_and_currency(
        hq_user.id, currency, hasura_endpoint, hasura_admin_secret
    )
    return account.id if account else None


def compute_cancellation_fee(
    order: Any,
    order_id: str,
    hasura_endpoint: str,
    hasura_admin_secret: str,
) -> float:
    """Cancellation fee = cancellation_fee_percent % of the item subtotal after discounts.

    Same definition as the NestJS ``CancellationPolicyService.resolvePercentFee`` (shared
    vectors in tests). Config resolution is explicit and never silent:
      * country row wins (CA = explicit 0 row => no fee),
      * no row at all => ``cancellation_fee_config_missing`` ERROR log + 30 % default,
      * a Hasura read error or an invalid stored value RAISES (the financial step fails and
        is retried/alerted instead of waiving the fee).
    """
    raw_country = get_order_business_location_country_strict(
        order_id, hasura_endpoint, hasura_admin_secret
    )
    country_code = normalize_fee_country_code(raw_country)
    if not country_code:
        log_error(
            "fee_country_unknown: business location country missing/unrecognised; "
            "using global row or default percent",
            order_id=order_id,
            raw_country=raw_country,
        )
    rows = get_cancellation_fee_percent_rows(
        country_code, hasura_endpoint, hasura_admin_secret
    )
    percent, source = select_fee_percent(rows, country_code)
    if source == "missing_default":
        log_error(
            "cancellation_fee_config_missing: no active config row, using default percent",
            order_id=order_id,
            config_key=CANCELLATION_FEE_PERCENT_KEY,
            country_code=country_code,
            default_percent=percent,
        )
    base = item_subtotal_after_discounts(
        order.total_amount,
        getattr(order, "base_delivery_fee", 0),
        getattr(order, "per_km_delivery_fee", 0),
        getattr(order, "delivery_fee_waived", False),
        getattr(order, "tax_amount", 0),
        getattr(order, "service_fee", 0),
        getattr(order, "pricing_version", None),
        getattr(order, "merchant_items_subtotal", None),
    )
    fee = percent_fee(base, percent, order.currency)
    log_info(
        "Cancellation fee computed",
        order_id=order_id,
        country_code=country_code,
        percent=percent,
        percent_source=source,
        item_subtotal_after_discounts=base,
        fee=fee,
    )
    return fee


def is_reservation_deposit_order(order: Any) -> bool:
    """True when the order carries a reservation deposit (pay-at-pickup / pay-at-delivery)."""
    status = (getattr(order, "deposit_status", None) or "none").lower()
    amount = float(getattr(order, "deposit_amount", None) or 0)
    return status != "none" or amount > 0


def cancel_release_key_prefix(order_id: str) -> str:
    """Deterministic once-only key prefix for this order's cancellation releases."""
    return f"order:{order_id}:cancel_release:"


def process_cancellation_financials(
    order_id: str,
    cancelled_by: str,
    previous_status: Optional[str],
    hasura_endpoint: str,
    hasura_admin_secret: str,
    cancellation_reason: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Process financial transactions for order cancellation.
    
    Args:
        order_id: Order ID
        cancelled_by: Who cancelled ('client', 'business', or 'system')
        previous_status: Order status before cancellation
        hasura_endpoint: Hasura GraphQL endpoint
        hasura_admin_secret: Hasura admin secret
        
    Returns:
        Result dictionary with success status
    """
    try:
        log_info("Starting cancellation financial processing", order_id=order_id, cancelled_by=cancelled_by, previous_status=previous_status)
        
        # Get complete order details
        order = get_complete_order_details(order_id, hasura_endpoint, hasura_admin_secret)
        
        if not order:
            log_error("Order not found", order_id=order_id)
            return {"success": False, "error": "Order not found"}
        
        # System cancellation (e.g. payment timeout): pending_payment orders have no holds to release
        if cancelled_by == "system" and previous_status == "pending_payment":
            log_info(
                "System cancellation (payment timeout), no holds to release",
                order_id=order_id,
            )
            return {"success": True, "cancellation_fee": 0.0}
        
        if not order.business or not order.business.user_id:
            log_error("Business user not found", order_id=order_id)
            return {"success": False, "error": "Business user not found"}
        
        if not order.client_id or not order.client or not order.client.user_id:
            log_error("Client not found", order_id=order_id)
            return {"success": False, "error": "Client not found"}
        
        # Release only money that was really held for THIS order. Never create a
        # hold row here: a fresh row priced at the order total is how deposit
        # (pay-at-pickup / pay-at-delivery) orders used to release other orders'
        # held funds. Reservation deposits are held under the deposit transaction
        # and are forfeited / refunded / applied by the backend, so they are never
        # touched here.
        #
        # The hold row's status is NOT a "cancel already processed" marker: agent
        # drop (manual and SLA system drop) flips the whole row to `cancelled`
        # after releasing only the agent's part, while the client's pay-now hold
        # stays live. Only an `active` row's amounts are trusted; otherwise the
        # ledger alone says what is still held. Exactly-once comes from the
        # idempotency keys, not from the row status.
        order_hold = get_order_hold(order_id, hasura_endpoint, hasura_admin_secret)
        row_active = order_hold is not None and order_hold.status == "active"
        if order_hold is not None and not row_active:
            log_info(
                "cancel_hold_row_not_active",
                order_id=order_id,
                hold_id=order_hold.id,
                hold_status=order_hold.status,
                note="releasing from the order-ref ledger only",
            )

        is_deposit_order = is_reservation_deposit_order(order)
        if is_deposit_order:
            log_info(
                "cancel_release_deposit_order",
                order_id=order_id,
                deposit_status=getattr(order, "deposit_status", None),
                note="deposit settled by backend; releasing only order-ref holds",
            )

        release_key_prefix = cancel_release_key_prefix(order_id)
        release_failures = []

        # Release agent hold if agent is assigned (capped by the agent's order-ref ledger hold).
        # No active row: the agent's order-ref ledger hold (if any) is the amount.
        agent_hold_amount = order_hold.agent_hold_amount if row_active else None
        if (
            order.assigned_agent
            and order.assigned_agent.user_id
            and (agent_hold_amount is None or agent_hold_amount > 0)
        ):
            agent_user_id = order.assigned_agent.user_id
            agent_account = get_account_by_user_and_currency(
                agent_user_id,
                order.currency,
                hasura_endpoint,
                hasura_admin_secret
            )
            
            if agent_account:
                agent_held = get_reference_held_amount(
                    agent_account.id,
                    order_id,
                    hasura_endpoint,
                    hasura_admin_secret,
                    exclude_release_key_prefix=release_key_prefix,
                )
                agent_requested = agent_held if agent_hold_amount is None else agent_hold_amount
                agent_release = round(max(0.0, min(agent_requested, agent_held)), 2)
                if agent_release < agent_requested:
                    log_error(
                        "cancel_release_capped",
                        order_id=order_id,
                        party="agent",
                        requested=agent_requested,
                        held=agent_held,
                    )
                if agent_release > 0:
                    log_info("Releasing agent hold", order_id=order_id, amount=agent_release)
                    transaction_id = register_account_transaction(
                        agent_account.id,
                        agent_release,
                        "release",
                        f"Hold released for order {order.order_number}",
                        order_id,
                        hasura_endpoint,
                        hasura_admin_secret,
                        idempotency_key=f"{release_key_prefix}agent",
                    )
                    if transaction_id:
                        log_info("Agent hold released successfully", order_id=order_id, transaction_id=transaction_id)
                    else:
                        release_failures.append("agent hold")
                        log_error("Failed to release agent hold", order_id=order_id)
            elif agent_hold_amount is None:
                # Nothing on record to release for the agent; do not fail the cancel.
                log_info("Agent account not found; no agent hold on record", order_id=order_id, agent_user_id=agent_user_id)
            else:
                release_failures.append("agent hold")
                log_error("Agent account not found", order_id=order_id, agent_user_id=agent_user_id)
        
        # Get client account
        client_user_id = order.client.user_id
        client_account = get_account_by_user_and_currency(
            client_user_id,
            order.currency,
            hasura_endpoint,
            hasura_admin_secret
        )
        
        if not client_account:
            log_error("Client account not found", order_id=order_id, client_user_id=client_user_id)
            return {"success": False, "error": "Client account not found"}
        
        # Resolve the cancellation fee BEFORE moving money so a config failure
        # never releases holds with the fee silently waived.
        cancellation_fee = 0.0
        fee_applies = client_cancellation_fee_applies(
            order, cancelled_by, previous_status, cancellation_reason
        )
        if fee_applies:
            log_info("Client cancelled after confirmation, checking for cancellation fee", order_id=order_id, previous_status=previous_status)
            try:
                cancellation_fee = compute_cancellation_fee(
                    order, order_id, hasura_endpoint, hasura_admin_secret
                )
            except Exception as fee_error:  # includes InvalidFeePercentError
                # Never turn a config/read failure into a silently waived fee.
                log_error(
                    "cancellation_fee_resolution_failed",
                    error=fee_error,
                    order_id=order_id,
                )
                return {"success": False, "error": "Failed to resolve cancellation fee"}
        elif cancelled_by == "business":
            log_info("Business cancelled order, no cancellation fee", order_id=order_id)

        # Client: release the order's own hold in full, capped by what the ledger
        # actually holds for this order. The fee is charged afterwards from the
        # released funds, so nothing is left stranded in withheld.
        client_held = get_reference_held_amount(
            client_account.id,
            order_id,
            hasura_endpoint,
            hasura_admin_secret,
            exclude_release_key_prefix=release_key_prefix,
        )
        if row_active:
            requested_items = order_hold.client_hold_amount
            requested_delivery = order_hold.delivery_fees
        else:
            # No row / inactive row: only ledger holds actually created for this order.
            requested_items = client_held
            requested_delivery = 0.0
        items_release = round(max(0.0, min(requested_items, client_held)), 2)
        delivery_release = round(
            max(0.0, min(requested_delivery, client_held - items_release)), 2
        )
        client_release_total = round(items_release + delivery_release, 2)
        requested_total = round(requested_items + requested_delivery, 2)
        if client_release_total < requested_total:
            # Expected on deposit orders (the backend writes total - deposit to the row
            # at agent claim with no ledger hold behind it); an anomaly otherwise.
            capped_log = log_info if is_deposit_order and client_held == 0 else log_error
            capped_log(
                "cancel_release_capped",
                order_id=order_id,
                party="client",
                requested=requested_total,
                held=client_held,
                deposit_order=is_deposit_order,
            )
        if client_held > client_release_total:
            log_error(
                "cancel_release_ledger_exceeds_row",
                order_id=order_id,
                held=client_held,
                releasing=client_release_total,
                left_held=round(client_held - client_release_total, 2),
            )

        if items_release > 0:
            log_info("Releasing client hold", order_id=order_id, amount=items_release, cancellation_fee=cancellation_fee)
            transaction_id = register_account_transaction(
                client_account.id,
                items_release,
                "release",
                f"Hold released for order {order.order_number}",
                order_id,
                hasura_endpoint,
                hasura_admin_secret,
                idempotency_key=f"{release_key_prefix}client",
            )
            if transaction_id:
                log_info("Client hold released successfully", order_id=order_id, transaction_id=transaction_id)
            else:
                release_failures.append("client hold")
                log_error("Failed to release client hold", order_id=order_id)
        
        if delivery_release > 0:
            log_info("Releasing delivery fees hold", order_id=order_id, amount=delivery_release)
            transaction_id = register_account_transaction(
                client_account.id,
                delivery_release,
                "release",
                f"Hold released for order {order.order_number} delivery fee",
                order_id,
                hasura_endpoint,
                hasura_admin_secret,
                idempotency_key=f"{release_key_prefix}delivery",
            )
            if transaction_id:
                log_info("Delivery fees hold released successfully", order_id=order_id, transaction_id=transaction_id)
            else:
                release_failures.append("delivery fees hold")
                log_error("Failed to release delivery fees hold", order_id=order_id)
        
        if release_failures:
            failed_releases = ", ".join(release_failures)
            log_error("Failed to release all cancellation holds", order_id=order_id, failed_releases=failed_releases)
            return {"success": False, "error": f"Failed to release: {failed_releases}"}

        if cancellation_fee > 0:
            if cancellation_fee > client_release_total:
                # The fee is not covered by money this cancellation returned, so it
                # comes out of unrelated available funds (e.g. an uncaptured card
                # authorization has no wallet hold). Kept as-is; surfaced for review.
                log_error(
                    "cancel_fee_exceeds_released",
                    order_id=order_id,
                    cancellation_fee=cancellation_fee,
                    released=client_release_total,
                    payment_source=getattr(order, "payment_source", None),
                    payment_status=getattr(order, "payment_status", None),
                )
            business_user_id = order.business.user_id
            business_location_id = getattr(order, "business_location_id", None)
            business_account = get_account_by_user_and_currency(
                business_user_id,
                order.currency,
                hasura_endpoint,
                hasura_admin_secret,
                business_location_id=business_location_id,
            )

            if not business_account:
                log_error("Business account not found", order_id=order_id, business_user_id=business_user_id)
                return {"success": False, "error": "Business account not found"}

            platform_account_id = resolve_platform_account_id(
                order.currency, hasura_endpoint, hasura_admin_secret
            )
            if not platform_account_id:
                # Fee legs must not be skipped: without HQ the split cannot complete.
                # Release already posted (keyed); raising via the caller retries the
                # fee without re-releasing.
                log_error(
                    "cancel_fee_legs_failed: platform account not resolved",
                    order_id=order_id,
                    currency=order.currency,
                    cancellation_fee=cancellation_fee,
                )
                return {"success": False, "error": "Platform account not found for cancellation fee"}

            fee_result = register_cancellation_fee_transactions(
                order_id,
                order.order_number,
                client_account.id,
                business_account.id,
                cancellation_fee,
                order.currency,
                hasura_endpoint,
                hasura_admin_secret,
                platform_account_id=platform_account_id,
                idempotency_key_prefix=f"order:{order_id}:cancel_fee",
            )

            if not fee_result.get("success"):
                log_error(
                    "cancel_fee_legs_failed: Failed to register cancellation fee transactions",
                    order_id=order_id,
                    error=fee_result.get("error"),
                    cancellation_fee=cancellation_fee,
                    client_released=client_release_total,
                )
                return {"success": False, "error": "Failed to process cancellation fee"}

            log_info("Cancellation fee transactions registered successfully", order_id=order_id)
        elif fee_applies:
            log_info("Cancellation fee is 0 for this order, nothing to charge", order_id=order_id)

        if row_active:
            success = update_order_hold_status(
                order_hold.id,
                "cancelled",
                hasura_endpoint,
                hasura_admin_secret
            )
            if not success:
                log_error("Failed to update order hold status", order_id=order_id)
                return {"success": False, "error": "Failed to update order hold status"}
        
        log_info("Cancellation financial processing completed successfully", order_id=order_id, cancellation_fee=cancellation_fee)
        return {"success": True, "cancellation_fee": cancellation_fee}
        
    except Exception as e:
        log_error("Error in cancellation financial processing", error=e, order_id=order_id)
        import traceback
        traceback.print_exc()
        return {"success": False, "error": str(e)}


def handle_order_cancelled(event: Dict[str, Any]) -> Dict[str, Any]:
    """Handle order.cancelled event."""
    log_info("Handling order.cancelled event")
    
    record = event.get("Records", [{}])[0]
    message = parse_sqs_event_message(record)
    
    if not message:
        log_error("Failed to parse event message in handle_order_cancelled")
        return {"success": False, "error": "Failed to parse event message"}
    
    if not message.cancelledBy:
        log_error("cancelledBy not found in cancellation message", order_id=message.orderId)
        return {"success": False, "error": "cancelledBy not found in message"}
    
    environment = os.environ.get("ENVIRONMENT", "development")
    hasura_endpoint = os.environ.get("GRAPHQL_ENDPOINT")
    
    if not hasura_endpoint:
        log_error("GRAPHQL_ENDPOINT not configured")
        return {"success": False, "error": "GRAPHQL_ENDPOINT not configured"}
    
    # Get Hasura admin secret
    try:
        hasura_admin_secret = get_hasura_admin_secret(environment)
    except ValueError as e:
        log_error("Failed to retrieve Hasura admin secret", error=e)
        return {"success": False, "error": "Failed to retrieve Hasura admin secret"}

    # Financials first. On failure raise so SQS retries the message; Slack and
    # Stripe have not run yet, so a retry does not re-alert or re-refund. Release
    # and fee legs are keyed, so a retry completes only the missing steps.
    financial_result = process_cancellation_financials(
        message.orderId,
        message.cancelledBy,
        message.previousStatus,
        hasura_endpoint,
        hasura_admin_secret,
        message.cancellationReason,
    )

    if not financial_result.get("success"):
        log_error(
            "cancel_financials_failed: Cancellation financial processing failed; "
            "leaving message retryable (Slack/Stripe not run)",
            order_id=message.orderId,
            error=financial_result.get("error"),
        )
        raise RuntimeError(
            f"cancel_financials_failed order={message.orderId}: "
            f"{financial_result.get('error')}"
        )

    _send_slack_order_alert_safe(
        message.orderId,
        "order.cancelled",
        environment,
        message.cancellationReason,
        message.cancelledBy,
    )

    # Trigger Stripe refund if order was paid via credit card
    stripe_refund_result = trigger_stripe_refund_safe(
        message.orderId,
        message.cancelledBy,
        financial_result.get("cancellation_fee", 0),
        environment,
        message.cancellationReason,
    )

    # Cancellation emails are sent by the backend when status is updated to cancelled

    return {
        "success": True,
        "financial_processing": financial_result,
        "cancellation_fee": financial_result.get("cancellation_fee", 0),
        "stripe_refund": stripe_refund_result,
    }


def trigger_stripe_refund_safe(
    order_id: str,
    cancelled_by: str,
    cancellation_fee: float,
    environment: str,
    cancellation_reason: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Trigger Stripe refund for order cancellation via internal NestJS API.
    Logs errors but does not raise - refund failure should not block cancellation.
    """
    try:
        backend_endpoint = os.environ.get("BACKEND_INTERNAL_API_BASE_URL")
        internal_api_key = os.environ.get("NOTIFICATIONS_INTERNAL_API_KEY")
        
        if not backend_endpoint or not internal_api_key:
            log_info("Backend endpoint or internal API key not configured, skipping Stripe refund trigger")
            return {"success": False, "skipped": True, "reason": "Missing configuration"}
        
        # Fetch order to check payment_source
        hasura_endpoint = os.environ.get("GRAPHQL_ENDPOINT")
        hasura_admin_secret = get_hasura_admin_secret(environment)
        
        order = get_complete_order_details(order_id, hasura_endpoint, hasura_admin_secret)
        if not order:
            log_error("Order not found for Stripe refund trigger", order_id=order_id)
            return {"success": False, "error": "Order not found"}
        
        payment_source = getattr(order, 'payment_source', None)
        payment_status = getattr(order, 'payment_status', None)
        if payment_source != 'credit_card':
            log_info(
                "Order not paid via credit card, skipping Stripe refund",
                order_id=order_id,
                payment_source=payment_source
            )
            return {"success": True, "skipped": True, "reason": f"Payment source is {payment_source}"}

        if payment_status in ('authorized', 'pending', 'cancelled'):
            log_info(
                "Order payment not captured, skipping Stripe refund",
                order_id=order_id,
                payment_status=payment_status
            )
            return {"success": True, "skipped": True, "reason": "Payment not captured"}
        
        # Client cancellations always refund; system auto-decline also refunds
        # captured charges (Nest may have already refunded — endpoint is idempotent).
        no_show = (cancellation_reason or "").strip() == CLIENT_NO_SHOW_REASON
        if cancelled_by not in ('client', 'system') and not no_show:
            log_info(
                "Order cancelled by business, skipping Stripe refund",
                order_id=order_id,
                cancelled_by=cancelled_by
            )
            return {"success": True, "skipped": True, "reason": "Business cancellation"}
        
        # Call internal refund endpoint
        url = f"{backend_endpoint}/api/stripe-payments/refund/order/{order_id}"
        headers = {
            "x-rendasua-internal-key": internal_api_key,
            "Content-Type": "application/json",
        }
        payload = {
            "cancellationFee": cancellation_fee,
            "cancelledBy": cancelled_by,
        }
        
        log_info(
            "Calling Stripe refund endpoint",
            order_id=order_id,
            url=url,
            cancellation_fee=cancellation_fee
        )
        
        response = requests.post(url, json=payload, headers=headers, timeout=30)
        
        if response.status_code in (200, 201):
            result = response.json()
            log_info(
                "Stripe refund triggered successfully",
                order_id=order_id,
                refund_id=result.get("refundId"),
                message=result.get("message")
            )
            return {"success": True, "refund_id": result.get("refundId"), "message": result.get("message")}
        else:
            log_error(
                "Stripe refund endpoint returned error",
                order_id=order_id,
                status_code=response.status_code,
                response=response.text
            )
            return {"success": False, "error": f"HTTP {response.status_code}: {response.text}"}
    
    except Exception as e:
        log_error(
            "Error triggering Stripe refund",
            e,
            order_id=order_id,
            cancelled_by=cancelled_by
        )
        return {"success": False, "error": str(e)}


EXPORT_ORDER_SUBMITTED = "export_order.submitted"


def handle_export_order_submitted(record: Dict[str, Any]) -> Dict[str, Any]:
    """Slack admin alert for a new / resubmitted export order.

    Never raises: a Slack failure must not put the message back on the queue
    (a retry would post a duplicate alert). Email + push are sent by the API.
    """
    try:
        body = json.loads(record.get("body", "{}"))
    except Exception as e:
        log_error("Invalid export order message body", error=e)
        return {"success": False, "error": "invalid body"}
    try:
        sent = send_slack_for_export_order(body)
    except Exception as e:
        log_error("Export order Slack alert failed (non-fatal)", error=e)
        sent = False
    log_info(
        "Export order admin alert processed",
        export_order_id=body.get("orderId"),
        bc_number=body.get("bcNumber"),
        resubmitted=bool(body.get("resubmitted")),
        slack_sent=sent,
    )
    return {"success": True, "slack_sent": sent}


def _process_record(record: Dict[str, Any], idx: int) -> Dict[str, Any]:
    """Process one SQS record. Raises only for retryable failures."""
    message_id = record.get("messageId", "unknown")
    log_info("Processing SQS record", message_id=message_id, record_index=idx)

    message = parse_sqs_event_message(record)
    if not message:
        # Unparseable: a retry cannot fix it, so it is not reported as a failure.
        log_error("Failed to parse message", message_id=message_id, record_index=idx)
        return {"success": False, "error": "Failed to parse message"}

    event_type = message.eventType
    log_info("Routing to event handler", event_type=event_type, order_id=message.orderId)
    try:
        if event_type == "order.created":
            result = handle_order_created({"Records": [record]})
        elif event_type == "order.completed":
            result = handle_order_completed({"Records": [record]})
        elif event_type == "order.status.updated":
            result = handle_order_status_updated({"Records": [record]})
        elif event_type == "order.cancelled":
            # cancel_financials_failed raises so SQS retries; do not swallow.
            result = handle_order_cancelled({"Records": [record]})
        elif event_type == EXPORT_ORDER_SUBMITTED:
            result = handle_export_order_submitted(record)
        else:
            log_error("Unknown event type", event_type=event_type, order_id=message.orderId)
            result = {"success": False, "error": f"Unknown event type: {event_type}"}
    except Exception as e:
        # Re-raise cancel financial failures so only this message is retried
        # (release/fee keys make a retry safe; Slack/Stripe run only after
        # financials succeed). Other errors keep the previous behaviour: logged,
        # message deleted (no retry, avoids duplicate notifications).
        if "cancel_financials_failed" in str(e):
            raise
        log_error(
            "Unhandled error processing record",
            error=e,
            message_id=message_id,
            event_type=event_type,
            order_id=message.orderId,
        )
        import traceback
        traceback.print_exc()
        result = {"success": False, "error": str(e)}

    log_info(
        "Record processing completed",
        message_id=message_id,
        success=result.get("success", False),
        notifications_sent=result.get("notifications_sent", 0),
    )
    return result


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    """
    Main Lambda handler entry point (SQS FIFO, ReportBatchItemFailures).

    Returns {"batchItemFailures": [...]} so only failed messages are retried.
    FIFO ordering: on the first retryable failure, stop and report that record
    and every remaining record of the batch as failed (AWS guidance for FIFO
    partial batch responses), so later events for the same order never run
    ahead of the failed one.
    """
    log_info(
        "Lambda handler invoked",
        request_id=context.aws_request_id if context else "unknown",
        function_name=context.function_name if context else "unknown",
        records_count=len(event.get("Records", [])),
    )
    records = event.get("Records", []) or []
    if not records:
        log_error("No records in event")
        return {"batchItemFailures": []}

    failures = []
    for idx, record in enumerate(records):
        try:
            _process_record(record, idx)
        except Exception as e:
            remaining = records[idx:]
            log_error(
                "Retryable record failure; reporting it and remaining records for retry",
                error=e,
                message_id=record.get("messageId", "unknown"),
                failed_count=len(remaining),
            )
            failures = [
                {"itemIdentifier": r.get("messageId")}
                for r in remaining
                if r.get("messageId")
            ]
            break

    log_info(
        "All records processed",
        total_records=len(records),
        batch_item_failures=len(failures),
    )
    return {"batchItemFailures": failures}

