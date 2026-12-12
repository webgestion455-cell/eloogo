import { createFileRoute } from "@tanstack/react-router";

type Row = Record<string, any>;
const headers = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
const env = (name: string) => String((process.env as Record<string, string | undefined>)[name] || "").trim();
const json = (body: Row, status = 200) => Response.json(body, { status, headers });

async function supa(path: string, token: string, method = "GET", body?: unknown, useService = false) {
  const base = env("SUPABASE_URL");
  const service = env("SUPABASE_SERVICE_ROLE_KEY");
  const anon = env("SUPABASE_PUBLISHABLE_KEY") || env("VITE_SUPABASE_PUBLISHABLE_KEY");
  const key = useService ? service : anon;
  const response = await fetch(base + path, {
    method,
    headers: {
      apikey: key,
      Authorization: "Bearer " + (useService ? service : token),
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error("database_http_" + response.status + ":" + JSON.stringify(data));
  return data;
}
async function krakenSignature(path: string, body: URLSearchParams, secret: string) {
  const nonce = body.get("nonce") || "";
  const encoded = new TextEncoder().encode(nonce + body.toString());
  const hash = await crypto.subtle.digest("SHA-256", encoded);
  const secretBytes = Uint8Array.from(atob(secret), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", secretBytes, { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const pathBytes = new TextEncoder().encode(path);
  const payload = new Uint8Array(pathBytes.length + hash.byteLength);
  payload.set(pathBytes);
  payload.set(new Uint8Array(hash), pathBytes.length);
  const signature = await crypto.subtle.sign("HMAC", key, payload);
  return btoa(String.fromCharCode(...new Uint8Array(signature)));
}
async function krakenPrivate(path: string, params: Record<string, string>, token: string) {
  const nonceData = await supa("/rest/v1/rpc/investrade_next_kraken_nonce", token, "POST", {});
  const nonce = String(nonceData);
  const body = new URLSearchParams({ nonce, ...params });
  const signature = await krakenSignature(path, body, env("KRAKEN_API_SECRET"));
  const response = await fetch("https://api.kraken.com" + path, {
    method: "POST",
    headers: {
      "API-Key": env("KRAKEN_API_KEY"),
      "API-Sign": signature,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json() as Row;
  if (!response.ok || (Array.isArray(data.error) && data.error.length)) {
    throw new Error("kraken_" + (data.error || response.statusText).toString());
  }
  return data;
}
function normalizeKrakenSymbol(symbol: string) {
  const s = symbol.toUpperCase().replace(/[\\/-]/g, "");
  const map: Record<string, string> = { BTC: "XBTUSD", BTCUSD: "XBTUSD", XBTUSD: "XBTUSD", ETH: "ETHUSD", ETHUSD: "ETHUSD", SOL: "SOLUSD", SOLUSD: "SOLUSD", USDT: "USDTZUSD", USDTUSD: "USDTZUSD" };
  return map[s] || null;
}
const alpacaSymbols = new Set(["AAPL", "MSFT", "NVDA", "AMZN", "SPY", "QQQ", "VTI"]);

export const Route = createFileRoute("/api/investrade/execute-order")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const authorization = request.headers.get("authorization") || "";
          const token = authorization.replace(/^Bearer\\s+/i, "").trim();
          if (!token) return json({ error: "authentication_required" }, 401);
          const userResponse = await fetch(env("SUPABASE_URL") + "/auth/v1/user", {
            headers: { apikey: env("SUPABASE_PUBLISHABLE_KEY") || env("VITE_SUPABASE_PUBLISHABLE_KEY"), Authorization: "Bearer " + token },
          });
          if (!userResponse.ok) return json({ error: "invalid_session" }, 401);
          const user = await userResponse.json() as Row;
          const admins = await supa("/rest/v1/investrade_admins?user_id=eq." + encodeURIComponent(user.id) + "&select=user_id", token);
          if (!Array.isArray(admins) || !admins.length) return json({ error: "admin_required" }, 403);

          const body = await request.json() as Row;
          const orderId = String(body.orderId || "").trim();
          const action = body.action === "sync" ? "sync" : "execute";
          if (!/^[0-9a-f-]{36}$/i.test(orderId)) return json({ error: "invalid_order_id" }, 400);

          const orderRows = await supa("/rest/v1/investrade_orders?id=eq." + orderId + "&select=*", token);
          const order = Array.isArray(orderRows) ? orderRows[0] : null;
          if (!order) return json({ error: "order_not_found" }, 404);

          const profiles = await supa("/rest/v1/investrade_profiles?user_id=eq." + order.user_id + "&select=kyc_status", token);
          if (!Array.isArray(profiles) || profiles[0]?.kyc_status !== "verified") return json({ error: "client_kyc_not_verified" }, 409);

          const executions = await supa("/rest/v1/investrade_order_executions?order_id=eq." + orderId + "&select=*", token, "GET", undefined, true);
          let execution = Array.isArray(executions) ? executions[0] : null;

          if (action === "sync") {
            if (!execution?.broker_order_id) return json({ error: "execution_not_found" }, 404);
            let status = "unknown", filled = Number(execution.filled_quantity || 0), avg = Number(execution.average_fill_price || 0), raw: Row = {};
            if (execution.broker === "alpaca") {
              const base = env("ALPACA_BASE_URL").replace(/\/$/, "");
              const r = await fetch(base + "/v2/orders/" + encodeURIComponent(execution.broker_order_id), {
                headers: { "APCA-API-KEY-ID": env("ALPACA_API_KEY"), "APCA-API-SECRET-KEY": env("ALPACA_API_SECRET") },
                signal: AbortSignal.timeout(15000),
              });
              raw = await r.json() as Row;
              if (!r.ok) throw new Error("alpaca_sync_http_" + r.status);
              filled = Number(raw.filled_qty || 0);
              avg = Number(raw.filled_avg_price || 0);
              status = raw.status === "filled" ? "filled" : raw.status === "partially_filled" ? "partially_filled" : raw.status === "canceled" ? "cancelled" : raw.status === "rejected" ? "rejected" : raw.status === "expired" ? "cancelled" : "accepted";
            } else {
              const rawResult = await krakenPrivate("/0/private/QueryOrders", { txid: execution.broker_order_id, trades: "true" }, token);
              raw = rawResult;
              const record = rawResult?.result?.[execution.broker_order_id] || Object.values(rawResult?.result || {})[0] as Row;
              if (record) {
                filled = Number(record.vol_exec || 0);
                const cost = Number(record.cost || 0);
                avg = filled > 0 ? cost / filled : 0;
                status = record.status === "closed" ? "filled" : record.status === "canceled" ? "cancelled" : record.status === "expired" ? "cancelled" : filled > 0 ? "partially_filled" : "accepted";
              }
            }
            const fee = execution.broker === "kraken" ? Number(raw?.result?.[execution.broker_order_id]?.fee || 0) : 0;
            await supa("/rest/v1/rpc/investrade_record_execution_update", token, "POST", {
              p_order_id: orderId, p_broker: execution.broker, p_broker_order_id: execution.broker_order_id,
              p_status: status, p_filled_quantity: filled, p_average_fill_price: avg || null,
              p_fee_amount: fee, p_fee_currency: "USD", p_raw_response: raw,
            });
            return json({ ok: true, action, status, filledQuantity: filled, averageFillPrice: avg || null });
          }

          if (order.status !== "approved") return json({ error: "order_must_be_approved_first" }, 409);
          if (execution && execution.status !== "failed" && execution.status !== "rejected") {
            return json({ error: "order_already_submitted", brokerOrderId: execution.broker_order_id, status: execution.status }, 409);
          }
          if (env("INVESTRADE_LIVE_EXECUTION_ENABLED").toLowerCase() !== "true") {
            return json({ error: "live_execution_disabled", message: "L’exécution réelle reste désactivée tant que l’autorisation opérationnelle du portefeuille central n’est pas activée." }, 409);
          }

          const symbol = String(order.instrument_symbol || "").toUpperCase().trim();
          const isCrypto = Boolean(normalizeKrakenSymbol(symbol));
          const broker = isCrypto ? "kraken" : "alpaca";
          const clientOrderId = "investrade-" + order.id;
          if (broker === "alpaca" && !alpacaSymbols.has(symbol)) return json({ error: "unsupported_alpaca_instrument" }, 422);
          if (broker === "alpaca") {
            const base = env("ALPACA_BASE_URL").replace(/\/$/, "");
            if (!["https://api.alpaca.markets", "https://paper-api.alpaca.markets"].includes(base)) return json({ error: "invalid_alpaca_base_url" }, 503);
            if (!env("ALPACA_API_KEY") || !env("ALPACA_API_SECRET")) return json({ error: "alpaca_credentials_missing" }, 503);
          } else if (!env("KRAKEN_API_KEY") || !env("KRAKEN_API_SECRET")) return json({ error: "kraken_credentials_missing" }, 503);

          const upsertExecution = async (values: Row) => {
            if (execution) return supa("/rest/v1/investrade_order_executions?order_id=eq." + orderId, "", "PATCH", values, true);
            return supa("/rest/v1/investrade_order_executions", "", "POST", {
              order_id: order.id, user_id: order.user_id, broker, client_order_id: clientOrderId,
              requested_quantity: order.quantity, status: "submitting", ...values,
            }, true);
          };
          let fundsReserved = false;
          if (order.side === "buy") {
            if (order.order_type !== "limit" || !Number(order.limit_price)) return json({ error: "limit_price_required_for_funded_buy" }, 409);
            await supa("/rest/v1/rpc/investrade_reserve_order_funds", token, "POST", {
              p_order_id: orderId, p_estimated_price: Number(order.limit_price),
            });
            fundsReserved = true;
          } else {
            const positions = await supa("/rest/v1/investrade_positions?user_id=eq." + encodeURIComponent(order.user_id) + "&instrument_symbol=eq." + encodeURIComponent(symbol) + "&select=quantity", token);
            const availableQuantity = Number(Array.isArray(positions) ? positions[0]?.quantity || 0 : 0);
            if (availableQuantity < Number(order.quantity)) return json({ error: "insufficient_client_position" }, 409);
          }
          await upsertExecution({ status: "submitting", error_message: null, raw_response: {} });

          let brokerAccepted = false;
          let brokerOrderId = "";
          let raw: Row = {};
          try {
            if (broker === "alpaca") {
              const base = env("ALPACA_BASE_URL").replace(/\/$/, "");
              const orderPayload: Row = {
                symbol, qty: String(order.quantity), side: order.side,
                type: order.order_type === "limit" ? "limit" : "market",
                time_in_force: "day", client_order_id: clientOrderId,
              };
              if (order.order_type === "limit") orderPayload.limit_price = String(order.limit_price);
              const response = await fetch(base + "/v2/orders", {
                method: "POST",
                headers: { "Content-Type": "application/json", "APCA-API-KEY-ID": env("ALPACA_API_KEY"), "APCA-API-SECRET-KEY": env("ALPACA_API_SECRET") },
                body: JSON.stringify(orderPayload),
                signal: AbortSignal.timeout(20000),
              });
              raw = await response.json() as Row;
              if (!response.ok) throw new Error("alpaca_http_" + response.status + ":" + JSON.stringify(raw));
              brokerOrderId = String(raw.id || "");
            } else {
              const pair = normalizeKrakenSymbol(symbol);
              const params: Record<string, string> = {
                pair: pair!, type: order.side, ordertype: order.order_type === "limit" ? "limit" : "market",
                volume: String(order.quantity),
              };
              if (order.order_type === "limit") params.price = String(order.limit_price);
              const response = await krakenPrivate("/0/private/AddOrder", params, token);
              raw = response;
              brokerOrderId = String(response?.result?.txid?.[0] || "");
              if (!brokerOrderId) throw new Error("kraken_order_reference_missing");
            }
            if (!brokerOrderId) throw new Error("broker_order_reference_missing");
            brokerAccepted = true;
            await upsertExecution({ broker_order_id: brokerOrderId, status: "accepted", raw_response: raw, submitted_at: new Date().toISOString() });
            await supa("/rest/v1/rpc/investrade_record_execution_update", token, "POST", {
              p_order_id: orderId, p_broker: broker, p_broker_order_id: brokerOrderId,
              p_status: "accepted", p_filled_quantity: 0, p_average_fill_price: null,
              p_fee_amount: 0, p_fee_currency: "USD", p_raw_response: raw,
            });
            return json({ ok: true, status: "accepted", broker, brokerOrderId });
          } catch (error) {
            const message = String((error as Error)?.message || "broker_execution_failed").slice(0, 1200);
            if (brokerAccepted) {
              await upsertExecution({ status: "unknown", broker_order_id: brokerOrderId, error_message: message, raw_response: { ...raw, reconciliation_required: true, message }, updated_at: new Date().toISOString() }).catch(() => undefined);
              await supa("/rest/v1/rpc/investrade_record_execution_update", token, "POST", {
                p_order_id: orderId, p_broker: broker, p_broker_order_id: brokerOrderId,
                p_status: "unknown", p_filled_quantity: 0, p_average_fill_price: null,
                p_fee_amount: 0, p_fee_currency: "USD", p_raw_response: { message },
              }).catch(() => undefined);
              return json({ error: "broker_status_reconciliation_required", brokerOrderId, message }, 502);
            }
            if (fundsReserved) await supa("/rest/v1/rpc/investrade_release_order_reservation", token, "POST", { p_order_id: orderId }).catch(() => undefined);
            await upsertExecution({ status: "failed", error_message: message, raw_response: { message }, updated_at: new Date().toISOString() }).catch(() => undefined);
            await supa("/rest/v1/rpc/investrade_record_execution_update", token, "POST", {
              p_order_id: orderId, p_broker: broker, p_broker_order_id: null,
              p_status: "failed", p_filled_quantity: 0, p_average_fill_price: null,
              p_fee_amount: 0, p_fee_currency: "USD", p_raw_response: { message },
            }).catch(() => undefined);
            return json({ error: "broker_execution_failed", message }, 502);
          }
        } catch (error) {
          const message = String((error as Error)?.message || "execution_service_error");
          return json({ error: "execution_service_error", message: message.slice(0, 1000) }, 500);
        }
      },
    },
  },
});
