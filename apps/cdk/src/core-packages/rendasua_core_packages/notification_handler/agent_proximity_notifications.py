"""Agent nearby-order notifications, delivered as push only (no email or SMS)."""

from __future__ import annotations

from typing import Dict, List, Optional

from rendasua_core_packages.models import AgentLocation, Order

from .nest_push_client import send_push_via_nest_api


def log_info(message: str, **kwargs: object) -> None:
    ctx = " ".join(f"{k}={v}" for k, v in kwargs.items())
    print(f"[INFO] [agent_proximity] {message}" + (f" | {ctx}" if ctx else ""))


def log_error(message: str, error: Exception | None = None, **kwargs: object) -> None:
    ctx = " ".join(f"{k}={v}" for k, v in kwargs.items())
    err = f" | error={error}" if error else ""
    print(f"[ERROR] [agent_proximity] {message}" + (f" | {ctx}" if ctx else "") + err)


def _normalize_language(lang: Optional[str]) -> str:
    if not lang or not str(lang).strip():
        return "fr"
    return "fr" if str(lang).lower().startswith("fr") else "en"


def _distance_label(distance_km: float, locale: str) -> str:
    if distance_km < 1:
        meters = distance_km * 1000
        return f"{meters:.0f} m" if locale == "fr" else f"{meters:.0f} m"
    return f"{distance_km:.1f} km"


def _proximity_message(distance_str: str, locale: str) -> str:
    if locale == "fr":
        return (
            f"Une nouvelle commande est disponible à environ {distance_str} "
            "de votre position. Ouvrez l’application Rendasua pour plus de détails."
        )
    return (
        f"A new order is available about {distance_str} from your location. "
        "Open the Rendasua app for details."
    )


def _aggregated_message(order_count: int, radius_str: str, locale: str) -> str:
    if locale == "fr":
        return (
            f"Vous avez {order_count} commande(s) à proximité dans un rayon "
            f"d’environ {radius_str}. Ouvrez l’application Rendasua pour les consulter."
        )
    return (
        f"You have {order_count} order(s) nearby within about {radius_str}. "
        "Open the Rendasua app to view them."
    )


def _agent_user_id(agent_location: AgentLocation) -> str:
    agent_user = agent_location.agent.user if agent_location.agent else None
    return (getattr(agent_user, "id", None) or "").strip()


def _agent_locale(agent_location: AgentLocation) -> str:
    agent_user = agent_location.agent.user if agent_location.agent else None
    return _normalize_language(getattr(agent_user, "preferred_language", None))


def _push_to_agent(
    agent_location: AgentLocation,
    title: str,
    body: str,
    data: Dict[str, str],
) -> bool:
    user_id = _agent_user_id(agent_location)
    if not user_id:
        log_error("Agent user missing", agent_id=agent_location.agent_id)
        return False
    ok, err = send_push_via_nest_api(user_id, title, body, data)
    if ok:
        log_info("Nearby-order push sent via Nest", user_id=user_id)
        return True
    log_error("Nearby-order push via Nest failed", error=None, detail=err)
    return False


def send_proximity_notification(
    agent_location: AgentLocation,
    order: Order,
    distance_km: float,
) -> bool:
    locale = _agent_locale(agent_location)
    title = "Nouvelle commande à proximité" if locale == "fr" else "New order nearby"
    data = {
        "orderId": order.id,
        "orderNumber": str(order.order_number),
        "url": f"/orders/{order.id}",
    }
    return _push_to_agent(
        agent_location,
        title,
        _proximity_message(_distance_label(distance_km, locale), locale),
        data,
    )


def send_notifications_to_nearby_agents(
    agent_locations: List[AgentLocation],
    order: Order,
    distances: List[float],
) -> int:
    log_info("Batch proximity send", total=len(agent_locations), order_id=order.id)
    sent = sum(
        1
        for agent_location, dist in zip(agent_locations, distances)
        if send_proximity_notification(agent_location, order, dist)
    )
    log_info("Batch complete", sent=sent, total=len(agent_locations))
    return sent


def send_aggregated_proximity_notification(
    agent_location: AgentLocation,
    order_count: int,
    proximity_radius_km: float,
) -> bool:
    locale = _agent_locale(agent_location)
    if proximity_radius_km < 1:
        radius_str = f"{proximity_radius_km * 1000:.0f} m"
    else:
        radius_str = f"{proximity_radius_km:.0f} km"
    title = "Commandes à proximité" if locale == "fr" else "Orders nearby"
    return _push_to_agent(
        agent_location,
        title,
        _aggregated_message(order_count, radius_str, locale),
        {"url": "/open-orders"},
    )


def send_aggregated_notifications_to_agents(
    agent_locations: List[AgentLocation],
    agent_order_counts: Dict[str, int],
    proximity_radius_km: float,
) -> int:
    log_info("Aggregated batch", agents=len(agent_locations))
    sent = 0
    for loc in agent_locations:
        count = agent_order_counts.get(loc.agent_id, 0)
        if count and send_aggregated_proximity_notification(
            loc, count, proximity_radius_km
        ):
            sent += 1
    log_info("Aggregated batch complete", sent=sent, total=len(agent_locations))
    return sent
