import unittest

from fraud_model import MODEL_VERSION, score_transaction


class FraudModelTests(unittest.TestCase):
    def test_ordinary_checkout_is_allowed(self):
        result = score_transaction({
            "amount_minor": 120000,
            "quantity": 2,
            "seller_count": 1,
            "orders_24h": 0,
            "is_guest": True,
        })
        self.assertEqual(result["decision"], "allow")
        self.assertLess(result["risk_score"], 80)

    def test_high_checkout_velocity_requires_review(self):
        result = score_transaction({
            "amount_minor": 2500000,
            "quantity": 15,
            "seller_count": 5,
            "orders_24h": 12,
            "is_guest": True,
        })
        self.assertEqual(result["decision"], "review_required")
        self.assertGreaterEqual(result["risk_score"], 80)
        self.assertIn("high_checkout_velocity", result["reason_codes"])

    def test_model_version_is_reported(self):
        self.assertEqual(score_transaction({
            "amount_minor": 1000,
            "quantity": 1,
            "seller_count": 1,
            "orders_24h": 0,
            "is_guest": False,
        })["model_version"], MODEL_VERSION)


if __name__ == "__main__":
    unittest.main()
