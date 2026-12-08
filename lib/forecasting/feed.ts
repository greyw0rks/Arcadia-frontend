import "server-only";

import { buildPriceRule, settlePriceRule } from "./price-formats";
import type { PriceFormat } from "./price-formats";
import { assets, durationLabels, grace, minute } from "./model";
import type { Asset, Call, Evidence, MarketDuration, Result } from "./model";

export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
type Feed = { candles: Candle[]; asOf: number };
const cached = new Map<string, { timestamp: number; value: Promise<Feed> }>();

export function readFeed(asset: Asset, duration: MarketDuration = 1): Promise<Feed> {
  const interval = duration === 43200 ? 1440 : duration;
  const key = `${asset}:${interval}`;
  const entry = cached.get(key);
  if (entry && Date.now() - entry.timestamp < 10_000) return entry.value;
  const market = assets.find((item) => item.id === asset)!;
  const root = process.env.ARCADIA_KRAKEN_ENDPOINT || "https://api.kraken.com/0/public/OHLC";
  const url = new URL(root);
  url.searchParams.set("pair", market.feed);
  url.searchParams.set("interval", String(interval));
  const value = fetch(url, { signal: AbortSignal.timeout(5500), cache: "no-store" }).then(async (response) => {
    if (!response.ok) throw new Error("Kraken market data unavailable");
    const data = await response.json() as { result?: Record<string, unknown>; error?: unknown[] };
    const rows = Object.entries(data.result ?? {}).find(([key]) => key !== "last")?.[1];
    if (data.error?.length || !Array.isArray(rows) || rows.length < 2) throw new Error("Missing Kraken candles");
    const candles = rows.slice(0, -1).flatMap((row) => {
      if (!Array.isArray(row)) return [];
      const time = Number(row[0]) * 1000;
      const open = Number(row[1]);
      const high = Number(row[2]);
      const low = Number(row[3]);
      const close = Number(row[4]);
      const volume = Number(row[6]);
      return Number.isSafeInteger(time) && time % minute === 0 && [open, high, low, close, volume].every(Number.isFinite) && low > 0 && high >= Math.max(open, close) && low <= Math.min(open, close) && volume >= 0
        ? [{ time, open, high, low, close, volume }] : [];
    });
    const asOf = (candles.at(-1)?.time ?? -interval * minute) + interval * minute;
    if (!asOf) throw new Error("Missing committed candles");
    return { candles, asOf };
  });
  cached.set(key, { timestamp: Date.now(), value });
  return value;
}

function seriesFor(feed: Feed, duration: MarketDuration): Candle[] {
  if (duration !== 43200) return feed.candles;
  const day = 1440 * minute;
  const span = duration * minute;
  const groups = new Map<number, Candle[]>();
  for (const candle of feed.candles) {
    const period = Math.floor(candle.time / span) * span;
    const group = groups.get(period) ?? [];
    group.push(candle);
    groups.set(period, group);
  }
  return Array.from(groups.values()).flatMap((group) => {
    if (group.length !== 30 || group[0].time % span !== 0 || group.some((candle, index) => candle.time !== group[0].time + index * day)) return [];
    return [{ time: group[0].time, open: group[0].open, high: Math.max(...group.map((candle) => candle.high)), low: Math.min(...group.map((candle) => candle.low)), close: group[29].close, volume: group.reduce((sum, candle) => sum + candle.volume, 0) }];
  });
}

export function schedule(now: number, duration: MarketDuration, feed?: Feed) {
  const period = duration * minute;
  const phase = duration === 43200 ? 0 : (feed?.candles.at(-1)?.time ?? 0) % period;
  return Math.ceil((now + 15_000 - phase) / period) * period + phase;
}

export function feedFresh(feed: Feed, duration: MarketDuration, now: number) {
  return now - feed.asOf <= (duration === 43200 ? 1440 : duration) * minute + grace;
}

export function buildMarketId(asset: Asset, startsAt: number, duration: MarketDuration, format: PriceFormat = "direction") {
  const base = `${asset}-${startsAt}`;
  if (format !== "direction") return `${base}-${duration}-${format}`;
  return duration === 1 ? base : `${base}-${duration}`;
}

export function comparativeBenchmark(asset: Asset): Asset {
  return asset === "btc" ? "sol" : "btc";
}

export function alignedPriceFeeds(feed: Feed, benchmark: Feed, now: number, duration: MarketDuration) {
  return feedFresh(feed, duration, now) && feedFresh(benchmark, duration, now)
    && schedule(now, duration, feed) === schedule(now, duration, benchmark);
}

export function priceRuleFor(feed: Feed | null, startsAt: number, duration: MarketDuration, format: PriceFormat, asset: Asset) {
  if (format === "comparative") {
    const benchmark = assets.find((item) => item.id === comparativeBenchmark(asset))!;
    return { format, benchmark: benchmark.id, benchmarkName: benchmark.name } as const;
  }
  // The reference must already be committed when this round first becomes
  // available. Use the same historical candle throughout its call window.
  const referenceTime = startsAt - 2 * duration * minute;
  const reference = feed && format !== "direction" && format !== "volatility"
    ? seriesFor(feed, duration).find((entry) => entry.time === referenceTime)
    : undefined;
  return buildPriceRule(format, reference);
}

export async function liveMarkets(now = Date.now(), duration: MarketDuration = 1, only?: Asset, format: PriceFormat = "direction") {
  return Promise.all(assets.filter((asset) => !only || asset.id === only).map(async (asset) => {
    const [feed, benchmark] = await Promise.all([
      readFeed(asset.id, duration).catch(() => null),
      format === "comparative" ? readFeed(comparativeBenchmark(asset.id), duration).catch(() => null) : null,
    ]);
    const startsAt = schedule(now, duration, feed ?? undefined);
    const rule = priceRuleFor(feed, startsAt, duration, format, asset.id);
    const candles = feed ? seriesFor(feed, duration).slice(-90) : [];
    const last = candles.at(-1);
    const history = candles.slice(-40).map((candle) => candle.close);
    return {
      ...asset, id: buildMarketId(asset.id, startsAt, duration, format), asset: asset.id, startsAt, duration, format, rule,
      settlesAt: startsAt + duration * minute, interval: durationLabels[duration], candles, history,
      price: last?.close ?? null, change: last ? (last.close - last.open) / last.open : null,
      asOf: feed?.asOf ?? null, available: Boolean(feed && rule && (rule.format === "comparative"
        ? benchmark && alignedPriceFeeds(feed, benchmark, now, duration) : feedFresh(feed, duration, now))),
    };
  }));
}

export async function resolveDue(calls: Call[], now: number) {
  const due = calls.filter((call): call is Call & { asset: Asset } => call.asset !== "event" && call.asset !== "predict" && !call.result && call.settlesAt + 5000 <= now);
  const feeds = new Map<string, Promise<Map<number, Candle>>>();
  function load(asset: Asset, duration: MarketDuration) {
    const key = `${asset}:${duration}`;
    if (!feeds.has(key)) {
      feeds.set(key, readFeed(asset, duration).then((feed) =>
        new Map(seriesFor(feed, duration).map((candle) => [candle.time, candle])),
      ).catch(() => new Map()));
    }
  }
  for (const call of due) {
    const duration = call.duration ?? 1;
    load(call.asset, duration);
    if (call.priceRule?.format === "comparative") load(call.priceRule.benchmark, duration);
  }
  const results = await Promise.all(due.map(async (call) => {
    const duration = call.duration ?? 1;
    const rule = call.priceRule ?? { format: "direction" };
    const base = feeds.get(`${call.asset}:${duration}`);
    const other = rule.format === "comparative" ? feeds.get(`${rule.benchmark}:${duration}`) : undefined;
    const [candles, benchmarks] = await Promise.all([base, other]);
    const candle = candles?.get(call.startsAt);
    const benchmark = benchmarks?.get(call.startsAt);
    if (candle && (rule.format !== "comparative" || benchmark)) {
      const result: Result = settlePriceRule(rule, candle, benchmark);
      const evidence: Evidence = { provider: "Kraken", pair: assets.find((item) => item.id === call.asset)!.pair,
        candleAt: candle.time, duration, open: candle.open, close: candle.close, high: candle.high, low: candle.low, volume: candle.volume };
      if (rule.format === "comparative" && benchmark) {
        evidence.benchmark = { pair: assets.find((item) => item.id === rule.benchmark)!.pair, open: benchmark.open, close: benchmark.close };
      }
      return { id: call.id, result, evidence };
    }
    if (now - call.settlesAt >= Math.max(12 * 60 * minute, duration * minute)) return { id: call.id, result: "Void" as const };
    return null;
  }));
  return results.filter((result) => result !== null);
}
