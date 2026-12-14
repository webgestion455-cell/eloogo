"""Explainable baseline fraud model.

The model deliberately uses transaction-level, non-identifying features only.
Thresholds are conservative until ElooGo has enough reviewed labels to calibrate
a supervised model against measured false-positive and false-negative rates.
"""
from math import exp, log

MODEL_VERSION = "eloogo-fraud-logit-v1.0.0"
REVIEW_THRESHOLD = 80


def _number(features: dict, key: str, default: float = 0.0) -> float:
    value = features.get(key, default)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return default
    return float(value)


def score_transaction(features: dict) -> dict:
    amount = max(0.0, _number(features, "amount_minor"))
    quantity = max(0.0, _number(features, "quantity"))
    seller_count = max(0.0, _number(features, "seller_count"))
    orders_24h = max(0.0, _number(features, "orders_24h"))
    is_guest = features.get("is_guest") is True

    logit = -4.0
    reasons: list[str] = []

    if amount > 250_000:
        signal = min(2.0, log(amount / 250_000) * 0.6)
        logit += signal
        if signal >= 0.8:
            reasons.append("unusually_high_order_value")

    if quantity > 8:
        signal = min(1.8, (quantity - 8) * 0.16)
        logit += signal
        if signal >= 0.8:
            reasons.append("unusually_high_item_quantity")

    if seller_count > 3:
        signal = min(1.4, (seller_count - 3) * 0.45)
        logit += signal
        if signal >= 0.7:
            reasons.append("multi_seller_order_pattern")

    if is_guest:
        logit += 0.25

    if orders_24h > 2:
        signal = min(5.0, (orders_24h - 2) * 0.62)
        logit += signal
        if signal >= 1.24:
            reasons.append("high_checkout_velocity")

    probability = 1.0 / (1.0 + exp(-max(-12.0, min(12.0, logit))))
    risk_score = max(0, min(100, round(probability * 100)))
    decision = "review_required" if risk_score >= REVIEW_THRESHOLD else "allow"

    return {
        "risk_score": risk_score,
        "decision": decision,
        "reason_codes": reasons,
        "model_version": MODEL_VERSION,
    }
