""""Free, deterministic intent extraction for ElooGo's grounded assistant."""
from __future__ import annotations

import re
import unicodedata

MAX_QUERY_LENGTH = 2000
MAX_BUDGET = 100_000_000

_STOP_WORDS = {
    "je", "tu", "il", "elle", "nous", "vous", "ils", "elles", "me", "moi",
    "cherche", "recherche", "recherches", "rechercher", "trouve", "trouver",
    "veux", "voudrais", "aimerais", "acheter", "achat", "un", "une", "des",
    "du", "de", "la", "le", "les", "dans", "pour", "avec", "sur", "chez",
    "moins", "plus", "sous", "maximum", "max", "budget", "prix", "cout",
    "fcfa", "xaf", "xof", "franc", "francs", "inferieur", "inferieure",
    "environ", "autour", "svp", "stp", "sil", "vous", "plait", "mon", "ma",
    "mes", "ce", "cet", "cette", "ces", "qui", "que", "quoi", "quel",
    "quelle", "quels", "quelles", "a", "au", "aux", "et", "ou", "est",
}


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


def _catalogue_query(message: str) -> str:
    text = _normalize(message)
    text = re.sub(
        r"(?:moins de|inferieur(?:e)? a|maximum|max\\.?|budget(?: de)?|sous)\\s*[0-9][0-9\\s.,]*\\s*(?:fcfa|f\\s*cfa|xaf|xof|francs?)?",
        " ", text,
    )
    text = re.sub(r"[0-9][0-9\\s.,]*\\s*(?:fcfa|f\\s*cfa|xaf|xof|francs?)", " ", text)
    words = re.findall(r"[a-z0-9-]+", text)
    useful = [word for word in words if word not in _STOP_WORDS and not word.isdigit()]
    return " ".join(useful[:6])[:100] or message.strip()[:100]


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
        "comportement inhabituel", "30 derniers jours", "historique",
    )

    if context == "marketplace" or (budget is not None and any(term in normalized for term in shopping_terms)):
        return {
            "intent": "marketplace_search",
            "confidence": 0.94 if budget is not None else 0.82,
            "filters": {"max_price": budget, "currency": "XOF" if budget is not None else None},
            "query": _catalogue_query(message),
            "requires_live_catalogue": True,
            "answer": None,
            "model": "eloogo-grounded-engine-v2",
        }

    if context == "dashboard" and any(term in normalized for term in audit_terms):
        period_match = re.search(r"(\\d{1,3})\\s*(?:derniers?\\s*)?(?:jours?|j)", normalized)
        period_days = min(365, int(period_match.group(1))) if period_match else (30 if "30 derniers jours" in normalized or "30 jours" in normalized else 30)
        return {
            "intent": "tenant_audit_analysis",
            "confidence": 0.93,
            "filters": {"period_days": period_days},
            "query": None,
            "requires_authorized_audit_data": True,
            "answer": None,
            "model": "eloogo-grounded-engine-v2",
        }

    if context == "live_chat":
        return {
            "intent": "live_chat_assistance",
            "confidence": 0.8,
            "filters": {},
            "query": message.strip()[:240],
            "answer": None,
            "requires_tenant_context": True,
            "model": "eloogo-grounded-engine-v2",
        }

    return {
        "intent": "general_assistance",
        "confidence": 0.35,
        "filters": {},
        "query": None,
        "answer": None,
        "requires_model": True,
        "model": "eloogo-grounded-engine-v2",
    }
