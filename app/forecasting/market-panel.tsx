"use client";

import Link from "next/link";
import { useState } from "react";
import { durationLabels, marketDurations } from "../../lib/forecasting/model";
import type { MarketDuration } from "../../lib/forecasting/model";
import { describePriceRule, priceFormats, priceSides } from "../../lib/forecasting/price-formats";
import type { PriceFormat, PriceSide } from "../../lib/forecasting/price-formats";
import { TerminalChart } from "./terminal-chart";
import { request } from "./data";
import type { Dashboard, Market } from "./data";
import styles from "./forecasting.module.css";

export type RunAction = (task: () => Promise<unknown>, success?: string) => Promise<boolean>;

export function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <p className={styles.chartEmpty}>Price history unavailable</p>;
  const lower = Math.min(...values);
  const range = Math.max(...values) - lower;
  const points = values.map((value, index) => `${index * 240 / (values.length - 1)},${range ? 80 - (value - lower) * 66 / range : 47}`).join(" ");
  return <svg viewBox="0 0 240 92" preserveAspectRatio="none" role="img" aria-label="Recent closing-price chart" className={styles.chart}>
    <path d="M0 21h240M0 46h240M0 71h240" stroke="#c2adc9" strokeDasharray="2 4" opacity=".27" />
    <polygon points={`0,92 ${points} 240,92`} fill={color} opacity=".12" />
    <polyline points={points} fill="none" stroke={color} strokeWidth="1.7" vectorEffect="non-scaling-stroke" />
  </svg>;
}
const price = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 8 });
export function clock(time: number) { const date = new Date(time).toISOString(); return (Math.abs(time - Date.now()) >= 86_400_000 ? date.slice(0, 10) + " " : "") + date.slice(11, 16) + " UTC"; }

export function MarketGrid({ markets, saved = [] }: { markets: Market[]; saved?: string[] }) {
  const [query, setQuery] = useState("");
  const [onlySaved, setOnlySaved] = useState(false);
  const rows = markets.filter((market) => `${market.name} ${market.pair}`.toLowerCase().includes(query.toLowerCase().trim())
    && (!onlySaved || saved.includes(market.asset)));
  return <>
    <div className={styles.toolbar}><label className={styles.searchLabel}>Search markets<input type="search" placeholder="Try SOL or Bitcoin" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <button type="button" aria-pressed={onlySaved} onClick={() => setOnlySaved(!onlySaved)}>{onlySaved ? "Showing watchlist" : "Show watchlist"}</button></div>
    <div className={styles.marketGrid}>{rows.map((market) => <article className={styles.card} key={market.asset}>
      <div className={styles.split}><div><p className={styles.kicker}>{market.pair}</p><h2>{market.name}</h2></div><span className={styles.tag}>{market.available ? "Open" : "Feed paused"}</span></div>
      <Sparkline values={market.history} color={market.color} />
      <div className={styles.split}><strong>{market.price === null ? "—" : price.format(market.price)}</strong><small>Locks {clock(market.startsAt)}</small></div>
      <Link className={styles.subtleButton} href={`/markets/${market.asset}`}>Open terminal ↗</Link>
    </article>)}</div>
    {rows.length === 0 && <p className={styles.empty}>No matching markets.</p>}
  </>;
}

export function MarketPanel({ readOnly, market, duration, setDuration, format, setFormat, dashboard, signIn, action, pending }: { readOnly: boolean; market?: Market; duration: MarketDuration; setDuration: (value: MarketDuration) => void; format: PriceFormat; setFormat: (value: PriceFormat) => void; dashboard?: Dashboard; signIn: () => void; action: RunAction; pending: boolean }) {
  const [confidence, setConfidence] = useState(65);
  const activeCall = dashboard?.calls.find((call) => market && call.asset === market.asset && call.startsAt === market.startsAt && (call.duration ?? 1) === market.duration);
  const text = market?.rule ? describePriceRule(market.rule, market.name, market.pair.split("/")[0]) : null;
  const bookmark = market && dashboard?.bookmarks.includes(market.asset);

  function submit(side: PriceSide) {
    if (!market) return;
    if (!dashboard?.me) { signIn(); return; }
    void action(() => request("predictions", { market: market.id, side, confidence, publishedRule: JSON.stringify(market.rule) }), `Free-play call ${side} recorded.`);
  }

  return <>
    {!readOnly && <>
      <div className={styles.durationTabs} role="group" aria-label="Prediction duration">{marketDurations.map((value) => <button type="button" key={value} aria-pressed={duration === value} onClick={() => setDuration(value)}>{durationLabels[value]}</button>)}</div>
      <label className={styles.field}>Prediction format<select value={format} onChange={(event) => setFormat(event.target.value as PriceFormat)}>{Object.entries(priceFormats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    </>}
    {!market ? <p className={styles.empty}>Loading price market…</p> : <div className={readOnly ? undefined : styles.terminalGrid}>
    <article className={styles.card}>
      <div className={styles.split}><div><p className={styles.kicker}>{market.pair}</p><h2>{market.price === null ? "Price unavailable" : price.format(market.price)}</h2></div><span className={styles.tag}>{market.available ? "Kraken · Open" : market.rule ? "Feed paused" : "Reference unavailable"}</span></div>
      <TerminalChart market={market} calls={readOnly ? [] : dashboard?.calls.filter((call) => call.asset === market.asset && (call.duration ?? 1) === market.duration && (call.priceRule?.format ?? "direction") === format) ?? []} />
      <div className={styles.split}><small>Last committed close {market.asOf ? clock(market.asOf) : "—"}</small><button type="button" disabled={pending} onClick={() => dashboard?.me ? void action(() => request("actions/bookmark", { id: market.asset }), bookmark ? "Removed from watchlist." : "Added to watchlist.") : signIn()}>{bookmark ? "Remove from watchlist" : "Add to watchlist"}</button></div>
    </article>
    {!readOnly && <article className={styles.card}>
      <p className={styles.kicker}>FREE PLAY · {market.interval.toUpperCase()} ROUND</p><h2>{text?.question ?? `${priceFormats[format]} reference unavailable`}</h2>
      <p>Free-play calls use your Arcadia session and move no tokens. Onchain trades use a separate market and require your wallet’s approval.</p>
      <p>Calls lock at {clock(market.startsAt)}. The round ends at {clock(market.settlesAt)}. One call per asset and duration in each round.</p>
      {market.rule && "referenceAt" in market.rule && <small>Reference candle opened {clock(market.rule.referenceAt)}.</small>}
      <label className={styles.field}>Confidence <strong>{confidence}%</strong><input type="range" min="50" max="99" value={confidence} onChange={(event) => setConfidence(Number(event.target.value))} /></label>
      {activeCall ? <p role="status">Your free-play call was {activeCall.side} in {priceFormats[activeCall.priceRule?.format ?? "direction"]} at {activeCall.confidence}% confidence.</p> : <div className={styles.pairs}>
        {priceSides(format).map((side) => <button type="button" key={side} disabled={!market.available || pending} onClick={() => submit(side)}>{side === "Up" ? "↑ " : side === "Down" ? "↓ " : ""}Free-play call {side}</button>)}
      </div>}
      <details><summary>Resolution rules</summary><p>Arcadia uses committed Kraken OHLC data for the selected duration. Thirty-day rounds aggregate consecutive daily candles. {text?.condition} A missing candle leaves calls pending until it is available or the data window expires.</p></details>
    </article>}
  </div>}
  </>;
}
