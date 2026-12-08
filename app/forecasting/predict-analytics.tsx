"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import type { predictMetrics } from "../../lib/forecasting/predict-metrics";
import { request } from "./data";
import styles from "./forecasting.module.css";

type Analytics = ReturnType<typeof predictMetrics>;

function displayUnits(raw: string) {
  const [integer, fraction] = [raw.slice(0, -6) || "0", raw.padStart(7, "0").slice(-6).replace(/0+$/, "")];
  return BigInt(integer).toLocaleString("en-US") + (fraction ? "." + fraction : "");
}

function dateTime(value: number) {
  return new Date(value).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

function shortId(id: string) {
  return id.slice(0, 8) + "…" + id.slice(-5);
}

const operationNames = { usdcToYes: "Buy Yes", usdcToNo: "Buy No", yesToUsdc: "Sell Yes", noToUsdc: "Sell No" } as const;

export function PredictAnalytics() {
  const query = useQuery({ queryKey: ["forecast-predict-analytics"], queryFn: () => request<Analytics>("pm-amm/analytics"),
    refetchInterval: 30_000, staleTime: 15_000 });
  const activity = query.data;

  return <>
    <article className={styles.banner}>
      <p className={styles.kicker}>PREDICT PM-AMM · SOLANA DEVNET</p>
      <h2>Arcadia’s verified onchain activity</h2>
      <p>Volume and fees come from finalized swap receipts indexed by Arcadia. Figures include development test trades and use mock USDC.</p>
      <div className={styles.pairs}>
        <Link className={styles.primary} href="/markets/pm-amm">Trade test outcomes ↗</Link>
        <a href="/v1/pm-amm/analytics">Analytics JSON ↗</a>
      </div>
    </article>
    {query.isLoading && <p className={styles.empty}>Loading verified activity…</p>}
    {query.isError && <p className={styles.error}>{query.error.message} <button type="button" onClick={() => void query.refetch()}>Retry</button></p>}
    {activity && <>
      {activity.from !== null && <p>Measurement period {dateTime(activity.from)} to {dateTime(activity.observedAt)}.</p>}
      <div className={styles.marketGrid}>{[
        [activity.trades, "Indexed swaps"], [activity.traders, "Unique trader wallets"], [activity.repeatTraders, "Returning trader wallets"],
        [displayUnits(activity.collateralVolume), "Collateral volume · mUSDC"], [displayUnits(activity.feesPaid), "Fees paid · mUSDC"],
        [displayUnits(activity.outcomeTokens), "Outcome tokens traded"], [activity.activeMarkets ?? "Unavailable", "Open markets in catalog"],
        [activity.resolved, "Verified predictions resolved"], [activity.claims, "Claims finalized"], [activity.duelParticipants, "Eligible duel participants"],
      ].map(([value, label]) => <article className={styles.card} key={label}><div className={styles.stats}><div><strong>{value}</strong><small>{label}</small></div></div></article>)}</div>
      {activity.unenrichedLegacyTrades > 0 && <p>{activity.unenrichedLegacyTrades} older verified receipt(s) await transaction detail indexing.</p>}
      <section>
        <h2>Finalized receipts</h2>
        <p>Successful indexed transactions only. Attempt and rejection counts are unavailable.</p>
        {activity.receipts.length > 0 ? <div className={styles.tableWrap}><table><thead><tr>
          <th>Date</th><th>Wallet</th><th>Market</th><th>Activity</th><th>Amount</th><th>Fees</th><th>Signature</th>
        </tr></thead><tbody>{activity.receipts.map(({ signature, wallet, market, time, details }) => <tr key={signature}>
          <td>{dateTime(time)}</td>
          <td><a title={wallet} href={`https://solscan.io/account/${wallet}?cluster=devnet`}>{shortId(wallet)}</a></td>
          <td><a title={market} href={`https://solscan.io/account/${market}?cluster=devnet`}>{shortId(market)}</a></td>
          <td>{!details ? "Legacy swap" : details.kind === "claim" ? "Claim" : operationNames[details.direction]}</td>
          <td>{details ? displayUnits(details.kind === "claim" ? details.payout : details.collateral) + " mUSDC" : "—"}</td>
          <td>{details?.kind === "swap" ? displayUnits(details.fees) + " mUSDC" : "—"}</td>
          <td><a href={`https://solscan.io/tx/${signature}?cluster=devnet`} title={signature}>{shortId(signature)} ↗</a></td>
        </tr>)}</tbody></table></div> : <p className={styles.empty}>No transactions have been indexed yet.</p>}
      </section>
    </>}
  </>;
}
