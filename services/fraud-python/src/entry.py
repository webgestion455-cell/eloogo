import json
from fraud_model import score_transaction
from intelligence import understand
from workers import Response, WorkerEntrypoint


MAX_BODY_BYTES = 16 * 1024
ALLOWED_COUNTRIES = {"BJ", "BF", "CI", "ML", "NE", "SN", "TG"}


def json_response(payload: dict, status: int = 200):
    return Response.json(payload, status=status, headers={"Cache-Control": "no-store"})


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        if request.method == "GET" and request.url.endswith("/health"):
            return json_response({"service": "eloogo-python-engine", "status": "ok"})
        if request.method != "POST":
            return json_response({"error": "method_not_allowed"}, 405)
        try:
            raw = await request.text()
            if len(raw.encode("utf-8")) > MAX_BODY_BYTES:
                return json_response({"error": "payload_too_large"}, 413)
            payload = json.loads(raw)
            if not isinstance(payload, dict):
                return json_response({"error": "invalid_payload"}, 400)

            if request.url.endswith("/v1/ai/intent"):
                if not isinstance(payload.get("message"), str):
                    return json_response({"error": "invalid_message"}, 400)
                try:
                    return json_response(understand(payload["message"], payload.get("context", "general")))
                except ValueError as error:
                    return json_response({"error": str(error)}, 422)

            if request.url.endswith("/v1/fraud/score"):
                if not isinstance(payload.get("features"), dict):
                    return json_response({"error": "invalid_features"}, 400)
                features = payload["features"]
                if features.get("country_code") not in ALLOWED_COUNTRIES:
                    return json_response({"error": "unsupported_country"}, 422)
                for key in ("amount_minor", "quantity", "seller_count", "orders_24h"):
                    value = features.get(key)
                    if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
                        return json_response({"error": "invalid_numeric_feature", "field": key}, 422)
                return json_response(score_transaction(features))

            return json_response({"error": "not_found"}, 404)
        except (ValueError, TypeError):
            return json_response({"error": "invalid_json"}, 400)
        except Exception:
            return json_response({"error": "python_engine_unavailable"}, 500)
