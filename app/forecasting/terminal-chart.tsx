"use client";

import { useState } from "react";
import type { Candle } from "../../lib/forecasting/feed";
import type { Call } from "../../lib/forecasting/model";
import type { Market } from "./data";
import styles from "./forecasting.module.css";

const price = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6, minimumFractionDigits: 2 });

function movingAverage(candles: Candle[], count: number, exponential: boolean) {
  let rolling = 0;
  let ema = 0;
  return candles.map((candle, index) => {
    rolling += candle.close - (candles[index - count]?.close ?? 0);
    ema = index === 0 ? candle.close : ema + (candle.close - ema) * 2 / (count + 1);
    return exponential ? ema : index >= count - 1 ? rolling / count : null;
  });
}

export function TerminalChart({ market, calls }: { market: Market; calls: Call[] }) {
  const [chart, setChart] = useState<"candles" | "line">("candles");
  const [indicator, setIndicator] = useState("off");
  const [windowSize, setWindowSize] = useState(45);
  const [hover, setHover] = useState<number | null>(null);
  const [reference, setReference] = useState("");
  const candles = market.candles;
  const visible = candles.slice(-windowSize);
  const at = Math.min(hover ?? visible.length - 1, visible.length - 1);
  const current = visible[at];
  const customLevel = Number(reference);
  const low = Math.min(...visible.map((candle) => candle.low), ...(customLevel > 0 ? [customLevel] : []));
  const high = Math.max(...visible.map((candle) => candle.high), ...(customLevel > 0 ? [customLevel] : []));
  const volumeTop = Math.max(1, ...visible.map((candle) => candle.volume));
  const range = high - low || 1;
  const width = 800;
  const plot = 715;
  const upcoming = calls.find((call) => !call.result && call.startsAt > (visible.at(-1)?.time ?? 0));
  const height = 300;
  const bodyWidth = Math.max(2, (plot - 24) / Math.max(visible.length, 1) * 0.64);
  const candleWidth = plot - (upcoming ? 52 : 24);
  const x = (i: number) => 12 + candleWidth * (i + 0.5) / visible.length;
  const y = (value: number) => 16 + (high - value) * 205 / range;
  const average = indicator === "off" ? [] : movingAverage(candles, 20, indicator === "ema").slice(-visible.length);

  return <div className={styles.terminalChart}>
    <div className={styles.chartTools}>
      <label>Chart<select value={chart} onChange={(event) => setChart(event.target.value === "line" ? "line" : "candles")}><option value="candles">Candles</option><option value="line">Line</option></select></label>
      <label>Indicator<select value={indicator} onChange={(event) => setIndicator(event.target.value)}><option value="off">None</option><option value="sma">SMA 20</option><option value="ema">EMA 20</option></select></label>
      <label>Zoom<select value={windowSize} onChange={(event) => { setWindowSize(Number(event.target.value)); setHover(null); }}><option value="20">20 bars</option><option value="45">45 bars</option><option value="90">90 bars</option></select></label>
      <label>Price level<input type="number" min="0" step="any" inputMode="decimal" value={reference} placeholder="Set level" onChange={(event) => setReference(event.target.value)} /></label>
    </div>
    {current ? <>
      <dl className={styles.ohlc}>
        <div><dt>Open</dt><dd>{price.format(current.open)}</dd></div><div><dt>High</dt><dd>{price.format(current.high)}</dd></div>
        <div><dt>Low</dt><dd>{price.format(current.low)}</dd></div><div><dt>Close</dt><dd>{price.format(current.close)}</dd></div>
        <div><dt>Volume</dt><dd>{price.format(current.volume)}</dd></div>
      </dl>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${market.pair} ${market.interval} price and volume`} onPointerLeave={() => setHover(null)} onPointerMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        const location = (event.clientX - box.left) / box.width * width;
        setHover(Math.max(0, Math.min(visible.length - 1, Math.floor((location - 12) / candleWidth * visible.length))));
      }}>
        {[0, 1, 2, 3, 4].map((step) => {
          const value = high - range * step / 4;
          return <g key={step}><path d={`M0 ${y(value)}H${plot}`} stroke="#272a31" /><text x={plot + 8} y={y(value) + 4}>{price.format(value)}</text></g>;
        })}
        {visible.map((candle, i) => {
          const color = candle.close >= candle.open ? "#42d9a2" : "#ff6678";
          const volume = candle.volume / volumeTop * 42;
          return <g key={candle.time}>{chart === "candles" && <><path d={`M${x(i)} ${y(candle.high)}V${y(candle.low)}`} stroke={color} /><rect x={x(i) - bodyWidth / 2} y={Math.min(y(candle.open), y(candle.close))} width={bodyWidth} height={Math.max(1, Math.abs(y(candle.open) - y(candle.close)))} rx={1} fill={color} /></>}
            <rect x={x(i) - bodyWidth / 2} y={271 - volume} width={bodyWidth} height={volume} fill={color} opacity=".38" /></g>;
        })}
        {chart === "line" && <polyline points={visible.map((candle, i) => `${x(i)},${y(candle.close)}`).join(" ")} fill="none" stroke="#f98352" strokeWidth="2" />}
        {average.length > 0 && <polyline points={average.flatMap((point, i) => point === null ? [] : [`${x(i)},${y(point)}`]).join(" ")} fill="none" stroke="#af8eff" strokeWidth="1.6" />}
        {customLevel > 0 && <path d={`M0 ${y(customLevel)}H${plot}`} stroke="#59d9fb" strokeDasharray="5 5" />}
        {calls.flatMap((call) => {
          const index = visible.findIndex((candle) => candle.time === call.startsAt);
          if (index === -1 && call.id !== upcoming?.id) return [];
          const candle = visible[index];
          const markerX = index >= 0 ? x(index) : plot - 16;
          const markerY = Math.max(11, y(candle?.high ?? current.close) - 13);
          const label = call.result === "Void" ? "Void" : call.result === call.side ? "Correct · +25 XP" : call.result ? "Incorrect" : "Pending";
          const fill = call.result === "Void" ? "#a9adbf" : call.result === call.side ? "#42d9a2" : call.result ? "#ff6678" : "#ffd17e";
          return <g key={call.id} role="img" aria-label={`Call ${call.side} · ${label}`}>
            <title>{`Call ${call.side} · ${label}`}</title>
            <path d={`M${markerX - 7} ${markerY - 4}h14v9l-7 5-7-5z`} fill={fill} stroke="#101117" />
          </g>;
        })}
        <path d={`M${x(at)} 10V271`} stroke="#747787" strokeDasharray="4 4" />
        {[0, Math.floor(visible.length / 2), visible.length - 1].map((index, i) => <text key={i} x={x(index)} y="292" textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}>{new Date(visible[index].time).toISOString().slice(market.duration < 1440 ? 11 : 5, market.duration < 1440 ? 16 : 10)}</text>)}
      </svg>
      {calls[0] && <p className={styles.kicker} role="status">Last call · {calls[0].side} · {calls[0].result === "Void" ? "Void" : calls[0].result === calls[0].side ? "Correct · +25 XP" : calls[0].result ? "Incorrect" : "Pending"}</p>}
      <label className={styles.chartCursor}>Inspect candle<input type="range" min={0} max={visible.length - 1} value={at} onChange={(event) => setHover(Number(event.target.value))} /></label>
    </> : <p className={styles.chartEmpty}>No committed chart data for this duration.</p>}
  </div>;
}
