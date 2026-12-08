import type { Asset } from "./model";

export const priceFormats = {
  direction: "Up / Down",
  threshold: "Above / Below",
  target: "Price Target",
  range: "Price Range",
  volatility: "Volatility",
  breakout: "Breakout",
  breakdown: "Breakdown",
  change: "Percentage Change",
  comparative: "Relative Performance",
  volume: "Volume Target",
} as const;

export type PriceFormat = keyof typeof priceFormats;
export type PriceSide = "Up" | "Down" | "Above" | "Below" | "Yes" | "No";

type Reference = { referenceAt: number; referenceClose: number };
export type PriceRule =
  | { format: "direction" }
  | { format: "comparative"; benchmark: Asset; benchmarkName: string }
  | (Reference & { format: "threshold" | "target" | "breakout" | "breakdown"; threshold: number })
  | (Reference & { format: "range"; lower: number; upper: number })
  | { format: "volatility" | "change"; threshold: number }
  | (Reference & { format: "volume"; threshold: number });

type PriceCandle = { time: number; open: number; high: number; low: number; close: number; volume: number };

export function asPriceFormat(value: string): PriceFormat | undefined {
  return Object.prototype.hasOwnProperty.call(priceFormats, value) ? value as PriceFormat : undefined;
}

export function priceSides(format: PriceFormat): readonly PriceSide[] {
  if (format === "direction") return ["Up", "Down"];
  if (format === "threshold") return ["Above", "Below"];
  return ["Yes", "No"];
}

export function buildPriceRule(format: PriceFormat, candle?: PriceCandle): PriceRule | null {
  if (format === "direction") return { format };
  if (format === "comparative") return null;
  if (format === "volatility" || format === "change") return { format, threshold: .01 };
  if (!candle) return null;
  const reference = { referenceAt: candle.time, referenceClose: candle.close };
  if (format === "threshold") return { ...reference, format, threshold: candle.close };
  if (format === "target") return { ...reference, format, threshold: Number((candle.close * 1.005).toPrecision(8)) };
  if (format === "breakout" || format === "breakdown") return { ...reference, format, threshold: format === "breakout" ? candle.high : candle.low };
  if (format === "range") return { ...reference, format, lower: Number((candle.close * .995).toPrecision(8)), upper: Number((candle.close * 1.005).toPrecision(8)) };
  return candle.volume > 0 ? { ...reference, format, threshold: candle.volume } : null;
}

export function settlePriceRule(rule: PriceRule, candle: PriceCandle, benchmark?: PriceCandle): PriceSide | "Void" {
  switch (rule.format) {
    case "direction":
      return candle.close === candle.open ? "Void" : candle.close > candle.open ? "Up" : "Down";
    case "threshold":
      return candle.close === rule.threshold ? "Void" : candle.close > rule.threshold ? "Above" : "Below";
    case "comparative": {
      if (!benchmark || benchmark.time !== candle.time) return "Void";
      const assetReturn = candle.close / candle.open;
      const benchmarkReturn = benchmark.close / benchmark.open;
      const difference = assetReturn - benchmarkReturn;
      if (Math.abs(difference) <= Number.EPSILON * Math.max(assetReturn, benchmarkReturn) * 4) return "Void";
      return difference > 0 ? "Yes" : "No";
    }
    case "target":
      return candle.high >= rule.threshold ? "Yes" : "No";
    case "breakout":
      return candle.high > rule.threshold ? "Yes" : "No";
    case "breakdown":
      return candle.low < rule.threshold ? "Yes" : "No";
    case "change":
      return candle.close - candle.open + Number.EPSILON * candle.open * 4 >= candle.open * rule.threshold ? "Yes" : "No";
    case "range":
      return candle.close >= rule.lower && candle.close <= rule.upper ? "Yes" : "No";
    case "volatility":
      return candle.high - candle.low + Number.EPSILON * candle.high * 4 >= candle.open * rule.threshold ? "Yes" : "No";
    case "volume":
      return candle.volume >= rule.threshold ? "Yes" : "No";
  }
}

const dollar = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 10 });
const units = new Intl.NumberFormat("en-US", { maximumFractionDigits: 10 });

export function describePriceRule(rule: PriceRule, asset: string, symbol: string) {
  switch (rule.format) {
    case "direction": return { question: `Will ${asset} close above its opening price?`, condition: "Close above open resolves Up. Close below open resolves Down. Equality voids the round." };
    case "threshold": return { question: `Will ${asset} close above or below ${dollar.format(rule.threshold)}?`, condition: "Compare the closing price with the displayed strike. Equality voids the round." };
    case "comparative": return { question: `Will ${asset} outperform ${rule.benchmarkName} this round?`,
      condition: "Compare each asset’s percentage price change from its own round open to close. Yes if the selected asset performs better. No if the benchmark performs better. A tie voids the round." };
    case "target": return { question: `Will ${asset} reach ${dollar.format(rule.threshold)} during the round?`, condition: "Yes if the candle high reaches or exceeds the target, including at the open. Otherwise No." };
    case "breakout": return { question: `Will ${asset} exceed the reference high of ${dollar.format(rule.threshold)}?`, condition: "Yes if the committed round high strictly exceeds the reference high." };
    case "breakdown": return { question: `Will ${asset} fall below the reference low of ${dollar.format(rule.threshold)}?`, condition: "Yes if the committed round low is strictly below the reference low." };
    case "change": return { question: `Will ${asset} close at least 1% above its opening price?`, condition: "The closing price must rise by at least 1% relative to the round open." };
    case "range": return { question: `Will ${asset} close between ${dollar.format(rule.lower)} and ${dollar.format(rule.upper)}?`, condition: "Yes if the closing price is within the displayed range, including either boundary. Otherwise No." };
    case "volatility": return { question: `Will ${asset} move through a range of at least 1% of its opening price?`, condition: "Compare (candle high minus candle low) ÷ open with 1%. A value at or above 1% resolves Yes." };
    case "volume": return { question: `Will ${asset} trade at least ${units.format(rule.threshold)} ${symbol} during the round?`, condition: "Compare Kraken’s candle volume, in base asset units, with the displayed target. Equality counts as Yes." };
  }
}
