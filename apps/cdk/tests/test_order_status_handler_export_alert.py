"""Export orders: admin Slack alert on submit / resubmit (order-status-handler)."""
import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

WORKSPACE_ROOT = Path(__file__).resolve().parents[3]
LAMBDA_DIR = WORKSPACE_ROOT / "apps/cdk/src/lambda/order-status-handler"
CORE_PACKAGES_DIR = WORKSPACE_ROOT / "apps/cdk/src/core-packages"
sys.path.insert(0, str(CORE_PACKAGES_DIR))
sys.path.insert(0, str(LAMBDA_DIR))
sys.modules.setdefault("boto3", MagicMock())

import handler  # noqa: E402
import slack_notifications  # noqa: E402

BODY = {
    "eventType": "export_order.submitted",
    "orderId": "eo-1",
    "timestamp": "2026-11-30T01:00:00Z",
    "bcNumber": "BC-CM-2026-000034",
    "itemName": "Guinness <Draught> & Stout",
    "quantity": 2,
    "unit": "ea",
    "buyerCountryCode": "CM",
    "sellerBusinessName": "App Review",
    "resubmitted": False,
}


def _record(body):
    return {"messageId": "m-1", "body": json.dumps(body)}


def _texts(payload):
    out = []
    for block in payload["blocks"]:
        if "text" in block:
            out.append(block["text"]["text"])
        for f in block.get("fields", []):
            out.append(f["text"])
        for e in block.get("elements", []):
            out.append(e["text"])
    return "\n".join(out)


class ExportOrderSlackPayloadTests(unittest.TestCase):
    def test_payload_has_bc_item_quantity_market_seller_and_admin_link(self):
        with patch.dict(
            os.environ,
            {"ENVIRONMENT": "production", "PUBLIC_WEB_APP_URL": "https://rendasua.com/"},
        ):
            text = _texts(slack_notifications.build_export_order_slack_payload(BODY))
        self.assertIn("New export order", text)
        self.assertIn("BC-CM-2026-000034", text)
        self.assertIn("Guinness &lt;Draught&gt; &amp; Stout", text)
        self.assertIn("2 ea", text)
        self.assertIn("CM", text)
        self.assertIn("App Review", text)
        self.assertIn("<https://rendasua.com/admin/export-orders/eo-1|Open in admin>", text)

    def test_resubmitted_title(self):
        text = _texts(
            slack_notifications.build_export_order_slack_payload({**BODY, "resubmitted": True})
        )
        self.assertIn("Export order resubmitted", text)
        self.assertNotIn("New export order", text)

    def test_skipped_in_development_without_flag(self):
        with patch.dict(
            os.environ,
            {"ENVIRONMENT": "development", "SLACK_ORDER_WEBHOOK_URL": "https://hooks"},
            clear=True,
        ):
            with patch("slack_notifications.post_slack_order_alert") as post:
                self.assertFalse(slack_notifications.send_slack_for_export_order(BODY))
        post.assert_not_called()

    def test_missing_order_or_webhook_does_not_post(self):
        with patch.dict(
            os.environ,
            {"ENVIRONMENT": "production", "SLACK_ORDER_WEBHOOK_URL": "https://hooks"},
            clear=True,
        ):
            with patch("slack_notifications.post_slack_order_alert") as post:
                self.assertFalse(
                    slack_notifications.send_slack_for_export_order({**BODY, "orderId": ""})
                )
                self.assertFalse(slack_notifications.send_slack_for_export_order(None))
                self.assertFalse(
                    slack_notifications.send_slack_for_export_order({**BODY, "orderId": None})
                )
        post.assert_not_called()

        with patch.dict(os.environ, {"ENVIRONMENT": "production"}, clear=True):
            with patch("slack_notifications.post_slack_order_alert") as post:
                self.assertFalse(slack_notifications.send_slack_for_export_order(BODY))
        post.assert_not_called()

    def test_development_flag_posts(self):
        with patch.dict(
            os.environ,
            {
                "ENVIRONMENT": "development",
                "SLACK_ORDER_ALERTS_IN_DEVELOPMENT": "yes",
                "SLACK_ORDER_WEBHOOK_URL": "https://hooks",
            },
            clear=True,
        ):
            with patch("slack_notifications.post_slack_order_alert", return_value=True) as post:
                self.assertTrue(slack_notifications.send_slack_for_export_order(BODY))
        post.assert_called_once()

    def test_post_exception_returns_false(self):
        with patch.dict(
            os.environ,
            {"ENVIRONMENT": "production", "SLACK_ORDER_WEBHOOK_URL": "https://hooks"},
            clear=True,
        ):
            with patch(
                "slack_notifications.post_slack_order_alert", side_effect=RuntimeError("down")
            ):
                self.assertFalse(slack_notifications.send_slack_for_export_order(BODY))

    def test_blank_fields_and_bad_quantity_stay_safe(self):
        text = _texts(
            slack_notifications.build_export_order_slack_payload(
                {
                    **BODY,
                    "bcNumber": "",
                    "itemName": "A <B>",
                    "quantity": "2<3",
                    "unit": "kg",
                    "sellerBusinessName": None,
                    "buyerCountryCode": "",
                }
            )
        )
        self.assertIn("—", text)
        self.assertIn("A &lt;B&gt;", text)
        self.assertIn("2&lt;3 kg", text)
        self.assertNotIn("2<3", text)

        none_qty = _texts(
            slack_notifications.build_export_order_slack_payload({**BODY, "quantity": None, "unit": "ea"})
        )
        self.assertIn("*Quantity:*\n—", none_qty)

        with patch.dict(os.environ, {}, clear=True):
            no_link = _texts(slack_notifications.build_export_order_slack_payload(BODY))
        self.assertNotIn("Open in admin", no_link)

    def test_posts_to_order_webhook_in_production(self):
        with patch.dict(
            os.environ,
            {"ENVIRONMENT": "production", "SLACK_ORDER_WEBHOOK_URL": "https://hooks"},
            clear=True,
        ):
            with patch("slack_notifications.post_slack_order_alert", return_value=True) as post:
                self.assertTrue(slack_notifications.send_slack_for_export_order(BODY))
        post.assert_called_once()
        self.assertEqual(post.call_args[0][1], "https://hooks")


class ExportOrderHandlerRoutingTests(unittest.TestCase):
    def test_routes_export_event_to_slack(self):
        with patch.object(handler, "send_slack_for_export_order", return_value=True) as send:
            result = handler._process_record(_record(BODY), 0)
        send.assert_called_once()
        self.assertEqual(send.call_args[0][0]["bcNumber"], "BC-CM-2026-000034")
        self.assertTrue(result["success"])

    def test_invalid_body_and_a_declined_post_are_not_retried(self):
        direct = handler.handle_export_order_submitted({"body": "{"})
        self.assertEqual(direct, {"success": False, "error": "invalid body"})
        bad = handler.handler({"Records": [{"messageId": "m-bad", "body": "{"}]}, None)
        self.assertEqual(bad, {"batchItemFailures": []})

        empty = {**BODY, "orderId": ""}
        with patch.object(handler, "send_slack_for_export_order", return_value=False) as send:
            result = handler._process_record(_record(empty), 0)
        send.assert_called_once()
        self.assertTrue(result["success"])
        self.assertFalse(result["slack_sent"])
        out = handler.handler({"Records": [_record(empty)]}, None)
        self.assertEqual(out, {"batchItemFailures": []})

    def test_slack_failure_is_not_retried(self):
        """A failed Slack post must not fail the batch (a retry would duplicate the alert)."""
        with patch.object(handler, "send_slack_for_export_order", side_effect=RuntimeError("boom")):
            out = handler.handler({"Records": [_record(BODY)]}, None)
        self.assertEqual(out, {"batchItemFailures": []})


if __name__ == "__main__":
    unittest.main()
