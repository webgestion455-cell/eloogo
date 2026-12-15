"""Free, deterministic intent extraction for the ElooGo AI gateway.

This is a safe foundation, not a generative language model. It never calls an
external provider, transmits user content, or invents catalogue/audit facts.
"""
from __future__ import annotations

import re
import unicodedata

MAX_QUERY_LENGTH = 2000
MAX_BUDGET = 100_000_000


def _normalize(value: str) -> str:
    value = unicodedata.normalize("NFKD", value.casefold())
    value = "".join(char for char in value if not unicodedata.combining(char))
    return re.sub(r"\\s+", " ", value).strip()


def _budget(text: str) -> int | None:
    match = re.search(
        r"(?:moins de|inferieur(?:e)? a|maximum|max\\.?|budget(?: de)?|sous)\\s*"
        r"([0-9][0-9\\s.,]*)\\s*(?:fcfa|f\\s*cfa|xaf|xof|francs?)?",
        text,
    )
    if not match:
        match = re.search(r"([0-9][0-9\\s.,]*)\\s*(?:fcfa|f\\s*cfa|xaf|xof)", text)
    if not match:
        return None
    raw = re.sub(r"[\\s.,]", "", match.group(1))
    try:
        value = int(raw)
    except ValueError:
        return None
    return value if 0 < value <= MAX_BUDGET else None


def understand(message: str, context: str = "general") -> dict:
    if not isinstance(message, str) or not message.strip() or len(message) > MAX_QUERY_LENGTH:
        raise ValueError("invalid_message")
    if context not in {"general", "marketplace", "live_chat", "dashboard"}:
        raise ValueError("invalid_context")

    normalized = _normalize(message)
    budget = _budget(normalized)
    shopping_terms = (
        "cherche", "recherche", "je veux", "je cherche", "trouve", "acheter",
        "achat", "prix", "article", "produit", "television", "tv", "telephone",
        "ordinateur", "chaussure", "vetement", "frigo", "refrigerateur",
    )
    audit_terms = (
        "activite suspecte", "activites suspectes", "anomalie", "anomalies",
        "audit", "modification de note", "notes modifiees", "journal d'activite",
        "comportement inhabituel", "30 derniers jours",
    )

    if context == "marketplace" or (budget is not None and any(term in normalized for term in shopping_terms)):
        return {
            "intent": "marketplace_search",
            "confidence": 0.9 if budget is not None else 0.72,
            "filters": {"max_price": budget, "currency": "XOF" if budget is not None else None},
            "query": message.strip()[:240],
            "requires_live_catalogue": True,
            "answer": None,
            "model": "eloogo-intent-rules-v1",
        }

    if context == "dashboard" and any(term in normalized for term in audit_terms):
        period_days = 30 if ("30 derniers jours" in normalized or "30 jours" in normalized) else None
        return {
            "intent": "tenant_audit_analysis",
            "confidence": 0.88,
            "filters": {"period_days": period_days},
            "query": None,
            "requires_authorized_audit_data": True,
            "answer": None,
            "model": "eloogo-intent-rules-v1",
        }

    return {
        "intent": "general_assistance",
        "confidence": 0.35,
        "filters": {},
        "query": None,
        "answer": None,
        "requires_model": True,
        "model": "eloogo-intent-rules-v1",
    }
