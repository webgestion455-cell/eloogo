import { createFileRoute } from "@tanstack/react-router";

type Json = Record<string, any>;
const noStore = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" };

function envValue(name: string): string {
  return String((process.env as Record<string, string | undefined>)[name] || "").trim();
}
async function jsonFetch(url: string, init?: RequestInit): Promise<Json> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) });
  const body = await response.json().catch(() => ({})) as Json;
  if (!response.ok) throw new Error("provider_http_" + response.status);
  return body;
}
function numeric(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}
function quoteRecord(item: Json, source: string, updatedAt: string) {
  const priceUsd = numeric(item?.close ?? item?.price ?? item?.value);
  if (priceUsd === null) return null;
  return {
    priceUsd,
    source,
    updatedAt: item?.datetime ? new Date(item.datetime.replace(" ", "T") + "Z").toISOString() : updatedAt,
    currency: item?.currency || "USD",
    exchange: item?.exchange || item?.mic_code || null,
    instrumentName: item?.name || null,
    open: numeric(item?.open),
    high: numeric(item?.high),
    low: numeric(item?.low),
    previousClose: numeric(item?.previous_close),
    change: Number.isFinite(Number(item?.change)) ? Number(item.change) : null,
    changePercent: Number.isFinite(Number(item?.percent_change)) ? Number(item.percent_change) : null,
    volume: numeric(item?.volume),
    bid: numeric(item?.bid),
    ask: numeric(item?.ask),
  };
}

export const Route = createFileRoute("/api/investrade/market-data")({
  server: {
    handlers: {
      GET: async () => {
        const quotes: Record<string, Json> = {};
        const rates: Record<string, number> = { USD: 1 };
        const twelveKey = envValue("TWELVE_DATA_API_KEY");
        const alpacaKey = envValue("ALPACA_API_KEY");
        const alpacaSecret = envValue("ALPACA_API_SECRET");
        const providers: Record<string, string> = {
          twelveData: twelveKey ? "checking" : "missing_key",
          alpaca: alpacaKey && alpacaSecret ? "checking" : "missing_key",
          kraken: "checking",
        };
        const now = new Date().toISOString();

        // Twelve Data batch requests isolate unavailable symbols, so one restricted
        // exchange or instrument cannot suppress every successful quote.
        if (twelveKey) {
          try {
            const symbols = ["AAPL", "MSFT", "SPY", "QQQ", "EUR/USD", "GBP/USD", "USD/JPY", "XAU/USD"];
            const batch: Json = {};
            symbols.forEach((symbol, index) => {
              batch["q" + index] = { url: "/quote?symbol=" + encodeURIComponent(symbol) };
            });
            const payload = await jsonFetch("https://api.twelvedata.com/batch", {
              method: "POST",
              headers: { "Content-Type": "application/json", "Authorization": "apikey " + twelveKey },
              body: JSON.stringify(batch),
            });
            const results = payload?.data && typeof payload.data === "object" ? payload.data as Json : {};
            let count = 0;
            symbols.forEach((symbol, index) => {
              const entry = results["q" + index];
              const item = entry?.response && typeof entry.response === "object" ? entry.response as Json : entry;
              if (!entry || entry.status === "error" || item?.status === "error") return;
              const record = quoteRecord(item, "Twelve Data", now);
              if (!record) return;
              quotes[symbol] = record;
              count++;
              if (symbol === "EUR/USD") rates.EUR_USD = record.priceUsd;
              if (symbol === "GBP/USD") rates.GBP_USD = record.priceUsd;
              if (symbol === "USD/JPY") rates.JPY = record.priceUsd;
            });
            providers.twelveData = count > 0 ? "connected" : "unavailable";
          } catch {
            providers.twelveData = "unavailable";
          }

          // If the batch endpoint returns no usable quote, make one isolated
          // AAPL request. This distinguishes a batch-format/partial-response
          // issue from a missing key or unavailable Twelve Data entitlement,
          // without multiplying the normal eight-symbol credit consumption.
          if (providers.twelveData !== "connected") {
            try {
              const direct = await jsonFetch("https://api.twelvedata.com/quote?symbol=AAPL", {
                headers: { "Authorization": "apikey " + twelveKey },
              });
              const directRecord = quoteRecord(direct, "Twelve Data", now);
              if (directRecord) {
                quotes.AAPL = directRecord;
                providers.twelveData = "connected";
              } else {
                const priceData = await jsonFetch("https://api.twelvedata.com/price?symbol=AAPL", {
                  headers: { "Authorization": "apikey " + twelveKey },
                });
                const price = numeric(priceData?.price);
                if (price) {
                  quotes.AAPL = {
                    priceUsd: price, source: "Twelve Data", updatedAt: now,
                    currency: "USD", exchange: null, instrumentName: "Apple",
                    open: null, high: null, low: null, previousClose: null,
                    change: null, changePercent: null, volume: null, bid: null, ask: null,
                  };
                  providers.twelveData = "connected";
                }
              }
            } catch {
              providers.twelveData = "unavailable";
            }
          }
        }

        // Alpaca provides a second source for US-listed equities and ETFs.
        if (alpacaKey && alpacaSecret) {
          try {
            const symbols = ["SPY", "QQQ", "VTI", "AAPL", "MSFT", "NVDA", "AMZN"];
            const data = await jsonFetch("https://data.alpaca.markets/v2/stocks/quotes/latest?symbols=" + symbols.join(",") + "&feed=iex", {
              headers: { "APCA-API-KEY-ID": alpacaKey, "APCA-API-SECRET-KEY": alpacaSecret },
            });
            const found = data.quotes || {};
            let count = 0;
            for (const symbol of symbols) {
              const q = found[symbol];
              const bid = numeric(q?.bp ?? q?.bid_price);
              const ask = numeric(q?.ap ?? q?.ask_price);
              const mid = bid && ask ? (bid + ask) / 2 : bid || ask;
              if (mid) {
                if (!quotes[symbol]) quotes[symbol] = {
                  priceUsd: mid, source: "Alpaca", updatedAt: now, currency: "USD",
                  exchange: q?.ax || null, bid, ask, open: null, high: null, low: null,
                  previousClose: null, change: null, changePercent: null, volume: null,
                };
                count++;
              }
            }
            providers.alpaca = count > 0 ? "connected" : "unavailable";
          } catch {
            providers.alpaca = "unavailable";
          }
        }

        // Public Kraken tickers provide live crypto reference prices.
        const krakenPairs: Record<string, string> = {
          BTC: "XBTUSD", ETH: "ETHUSD", USDT: "USDTZUSD", SOL: "SOLUSD", BNB: "BNBUSD",
        };
        const krakenResults = await Promise.all(Object.entries(krakenPairs).map(async ([symbol, pair]) => {
          try {
            const result = await jsonFetch("https://api.kraken.com/0/public/Ticker?pair=" + encodeURIComponent(pair));
            const ticker = result?.result && typeof result.result === "object" ? result.result as Json : {};
            const key = Object.keys(ticker)[0];
            const item = key ? ticker[key] : null;
            const price = numeric(item?.c?.[0] ?? item?.a?.[0]);
            if (!price) return { symbol, record: null };
            const open = numeric(item?.o);
            const high = numeric(item?.h?.[1] ?? item?.h?.[0]);
            const low = numeric(item?.l?.[1] ?? item?.l?.[0]);
            const change = open ? price - open : null;
            return { symbol, record: {
              priceUsd: price, source: "Kraken", updatedAt: now, currency: "USD",
              exchange: "Kraken", instrumentName: symbol, open, high, low,
              previousClose: null, change, changePercent: open ? change! / open * 100 : null,
              volume: numeric(item?.v?.[1] ?? item?.v?.[0]), bid: numeric(item?.b?.[0]), ask: numeric(item?.a?.[0]),
            }};
          } catch { return { symbol, record: null }; }
        }));
        let krakenCount = 0;
        for (const item of krakenResults) {
          if (item.record) { quotes[item.symbol] = item.record; krakenCount++; }
        }
        providers.kraken = krakenCount > 0 ? "connected" : "unavailable";

        // FX fallback remains available even when an instrument is not included
        // in the Twelve Data subscription.
        try {
          const fx = await jsonFetch("https://open.er-api.com/v6/latest/USD");
          if (fx.result === "success" && fx.rates) {
            for (const code of ["XOF", "EUR", "GBP", "CHF", "JPY", "CAD", "AUD", "CNY"]) {
              const value = numeric(fx.rates[code]);
              if (value) rates[code] = value;
            }
            if (rates.EUR && rates.EUR_USD === undefined) rates.EUR_USD = 1 / rates.EUR;
            if (rates.GBP && rates.GBP_USD === undefined) rates.GBP_USD = 1 / rates.GBP;
          }
        } catch { /* preserve any previously retrieved provider rate */ }
        if (quotes.BTC) rates.BTC = 1 / quotes.BTC.priceUsd;
        if (quotes.USDT) rates.USDT = 1 / quotes.USDT.priceUsd;
        return Response.json({ quotes, rates, providers, updatedAt: now }, { headers: noStore });
      },
    },
  },
});
