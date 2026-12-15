import unittest
from intelligence import understand

class IntentTests(unittest.TestCase):
    def test_marketplace_budget_and_clean_query(self):
        result = understand("Je cherche une télévision de moins de 30 000 FCFA", "marketplace")
        self.assertEqual(result["intent"], "marketplace_search")
        self.assertEqual(result["filters"]["max_price"], 30000)
        self.assertEqual(result["query"], "television")
        self.assertTrue(result["requires_live_catalogue"])

    def test_dashboard_audit_request(self):
        result = understand("Quelles activités suspectes sur les 30 derniers jours ?", "dashboard")
        self.assertEqual(result["intent"], "tenant_audit_analysis")
        self.assertEqual(result["filters"]["period_days"], 30)
        self.assertTrue(result["requires_authorized_audit_data"])

    def test_custom_audit_period(self):
        result = understand("Montre l'historique des activités des 14 derniers jours", "dashboard")
        self.assertEqual(result["filters"]["period_days"], 14)

    def test_live_chat_classification(self):
        self.assertEqual(understand("Bonjour", "live_chat")["intent"], "live_chat_assistance")

    def test_general_language_does_not_invent_answer(self):
        result = understand("Bonjour, aide-moi s'il te plaît", "general")
        self.assertEqual(result["intent"], "general_assistance")
        self.assertIsNone(result["answer"])
        self.assertTrue(result["requires_model"])

    def test_rejects_oversized_input(self):
        with self.assertRaises(ValueError):
            understand("x" * 2001)

if __name__ == "__main__":
    unittest.main()
