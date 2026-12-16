import sys
import types
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

CORE_PACKAGES = Path(__file__).resolve().parents[2] / "core-packages"
sys.path.insert(0, str(CORE_PACKAGES))

models_stub = types.ModuleType("rendasua_core_packages.models")
models_stub.AgentLocation = object
models_stub.Order = object
sys.modules.setdefault("rendasua_core_packages.models", models_stub)

from rendasua_core_packages.notification_handler import (  # noqa: E402
    agent_proximity_notifications as proximity,
)


def make_agent_location(user_id="user-1", language="en", email="a@example.com", phone="+2250100"):
    user = SimpleNamespace(
        id=user_id,
        email=email,
        phone_number=phone,
        preferred_language=language,
    )
    return SimpleNamespace(agent_id="agent-1", agent=SimpleNamespace(user=user))


class NearbyOrderPushOnlyTests(unittest.TestCase):
    def test_aggregated_sends_push_and_no_email_or_sms(self):
        with patch.object(
            proximity, "send_push_via_nest_api", return_value=(True, "")
        ) as push:
            sent = proximity.send_aggregated_notifications_to_agents(
                [make_agent_location()], {"agent-1": 3}, 5.0
            )
        self.assertEqual(sent, 1)
        push.assert_called_once()
        user_id, title, body, data = push.call_args.args
        self.assertEqual(user_id, "user-1")
        self.assertEqual(title, "Orders nearby")
        self.assertIn("3 order(s) nearby", body)
        self.assertEqual(data, {"url": "/open-orders"})
        self.assertFalse(hasattr(proximity, "send_resend_template_email"))
        self.assertFalse(hasattr(proximity, "send_sms_via_nest_api"))

    def test_aggregated_does_not_fall_back_when_push_fails(self):
        with patch.object(
            proximity, "send_push_via_nest_api", return_value=(False, "boom")
        ):
            sent = proximity.send_aggregated_notifications_to_agents(
                [make_agent_location()], {"agent-1": 1}, 5.0
            )
        self.assertEqual(sent, 0)

    def test_single_order_sends_french_push_only(self):
        order = SimpleNamespace(id="order-1", order_number="ORD-1")
        with patch.object(
            proximity, "send_push_via_nest_api", return_value=(True, "")
        ) as push:
            sent = proximity.send_notifications_to_nearby_agents(
                [make_agent_location(language="fr")], order, [0.4]
            )
        self.assertEqual(sent, 1)
        _, title, body, data = push.call_args.args
        self.assertEqual(title, "Nouvelle commande à proximité")
        self.assertIn("400 m", body)
        self.assertEqual(data["url"], "/orders/order-1")

    def test_agent_without_user_id_is_skipped(self):
        with patch.object(proximity, "send_push_via_nest_api") as push:
            sent = proximity.send_aggregated_notifications_to_agents(
                [make_agent_location(user_id="")], {"agent-1": 2}, 5.0
            )
        self.assertEqual(sent, 0)
        push.assert_not_called()


if __name__ == "__main__":
    unittest.main()
