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

export const Route = createFileRoute("/api/investrade/market-data")({
  server: {
    handlers: {
      GET: async () => {
        const quotes: Record<string, { priceUsd: number; source: string; updatedAt: string }> = {};
        const rates: Record<string, number> = { USD: 1 };
        const providers: Record<string, string> = {
          twelveData: envValue("TWELVE_DATA_API_KEY") ? "configured" : "missing_key",
          alpaca: envValue("ALPACA_API_KEY") && envValue("ALPACA_API_SECRET") ? "configured" : "missing_key",
          kraken: envValue("KRAKEN_API_KEY") && envValue("KRAKEN_API_SECRET") ? "configured" : "missing_key",
        };
        const now = new Date().toISOString();

        // Twelve Data supplies consolidated international quotes and FX rates.
        const twelveKey = envValue("TWELVE_DATA_API_KEY");
        if (twelveKey) {
          try {
            const symbols = ["SPY","QQQ","VTI","IWDA","AAPL","MSFT","NVDA","AMZN","SPX","IXIC","XAU/USD","XAG/USD","WTI","US10Y","USD/XOF","EUR/USD","GBP/USD","USD/JPY"];
            const payload = await jsonFetch("https://api.twelvedata.com/quote?symbol=" + encodeURIComponent(symbols.join(",")) + "&apikey=" + encodeURIComponent(twelveKey));
            const rows: Json = payload && typeof payload === "object" ? payload : {};
            for (const symbol of symbols) {
              const item = rows[symbol] && typeof rows[symbol] === "object" ? rows[symbol] : (symbols.length === 1 ? rows : null);
              const price = numeric(item?.close ?? item?.price ?? item?.value);
              if (price !== null) quotes[symbol] = { priceUsd: price, source: "Twelve Data", updatedAt: now };
            }
            const fxSymbols: Record<string, string> = { "USD/XOF": "XOF", "EUR/USD": "EUR_USD", "GBP/USD": "GBP_USD", "USD/JPY": "JPY" };
            for (const [symbol, key] of Object.entries(fxSymbols)) {
              const item = rows[symbol];
              const rate = numeric(item?.close ?? item?.price ?? item?.value);
              if (rate !== null) rates[key] = rate;
            }
            providers.twelveData = Object.keys(quotes).length || Object.keys(rates).length > 1 ? "connected" : "no_market_data";
          } catch {
            providers.twelveData = "unavailable";
          }
        }

        // Alpaca is a secondary authenticated quote source for supported US equities/ETFs.
        const alpacaKey = envValue("ALPACA_API_KEY");
        const alpacaSecret = envValue("ALPACA_API_SECRET");
        if (alpacaKey && alpacaSecret) {
          try {
            const symbols = ["SPY","QQQ","VTI","AAPL","MSFT","NVDA","AMZN"];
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
              if (mid && !quotes[symbol]) quotes[symbol] = { priceUsd: mid, source: "Alpaca", updatedAt: now };
              if (mid) count++;
            }
            providers.alpaca = count ? "connected" : "no_market_data";
          } catch {
            providers.alpaca = "unavailable";
          }
        }

        // Kraken public ticker is queried per pair so one unsupported market
        // cannot invalidate every crypto quote. The API returns exchange pair
        // identifiers (for example XXBTZUSD), not necessarily the requested alias.
        const krakenPairs: Record<string, { pair: string; aliases: string[] }> = {
          BTC: { pair: "XBTUSD", aliases: ["XXBTZUSD", "XBTUSD", "BTCUSD"] },
          ETH: { pair: "ETHUSD", aliases: ["XETHZUSD", "ETHUSD"] },
          USDT: { pair: "USDTZUSD", aliases: ["USDTZUSD", "USDTUSD"] },
          SOL: { pair: "SOLUSD", aliases: ["SOLUSD", "SOL/USD"] },
          BNB: { pair: "BNBUSD", aliases: ["BNBUSD", "BNB/USD"] },
        };
        const krakenResults = await Promise.all(Object.entries(krakenPairs).map(async ([symbol, config]) => {
          try {
            const result = await jsonFetch("https://api.kraken.com/0/public/Ticker?pair=" + encodeURIComponent(config.pair));
            const ticker = result?.result && typeof result.result === "object" ? result.result as Json : {};
            const wanted = config.aliases.map(value => value.toUpperCase());
            const key = Object.keys(ticker).find(value => wanted.includes(value.toUpperCase()))
              || Object.keys(ticker)[0];
            const item = key ? ticker[key] : null;
            const price = numeric(item?.c?.[0] ?? item?.a?.[0]);
            return { symbol, price };
          } catch {
            return { symbol, price: null };
          }
        }));
        let krakenCount = 0;
        for (const item of krakenResults) {
          if (item.price !== null) {
            quotes[item.symbol] = { priceUsd: item.price, source: "Kraken", updatedAt: now };
            krakenCount++;
          }
        }
        providers.kraken = krakenCount ? "connected" : (providers.kraken === "missing_key" ? "missing_key" : "unavailable");

        // Keep a public FX fallback so conversion remains available if Twelve Data
        // does not include a pair in the account's market-data entitlement.
        if (Object.keys(rates).length < 5) {
          try {
            const fx = await jsonFetch("https://open.er-api.com/v6/latest/USD");
            if (fx.result === "success" && fx.rates) {
              for (const code of ["XOF","EUR","GBP","CHF","JPY","CAD","AUD","CNY"]) {
                const value = numeric(fx.rates[code]);
                if (value && rates[code] === undefined) rates[code] = value;
              }
              if (rates.EUR && rates.USD) rates.EUR_USD = 1 / rates.EUR;
              if (rates.GBP && rates.USD) rates.GBP_USD = 1 / rates.GBP;
            }
          } catch { /* keep the latest available rates */ }
        }
        // Derive conversion ratios from USD-quoted crypto markets.
        if (quotes.BTC) rates.BTC = 1 / quotes.BTC.priceUsd;
        if (quotes.USDT) rates.USDT = 1 / quotes.USDT.priceUsd;
        return Response.json({ quotes, rates, providers, updatedAt: now }, { headers: noStore });
      },
    },
  },
});
