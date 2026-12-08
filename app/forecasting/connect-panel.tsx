"use client";

import Link from "next/link";
import { useState } from "react";
import { displayName, request } from "./data";
import type { Dashboard } from "./data";
import { walletBrowse } from "./wallet-links";
import { ProfileSummary } from "./progression";
import styles from "./forecasting.module.css";

const endpoints = [
  ["GET /v1/markets", "Current price rounds, feed freshness, and committed closes"],
  ["GET /v1/players/{wallet}", "Public identity, XP, rank, and forecasting statistics"],
  ["GET /v1/players/{wallet}/{xp|rank|stats|achievements}", "Individual profile resources"],
  ["GET /v1/duels/{id}", "Duel status and scores"],
  ["GET /v1/leaderboards", "Competitive standings"],
  ["GET /v1/competitions", "Tournament and league calendar"],
  ["GET /v1/events", "Progression updates over server-sent events"],
  ["POST /v1/predictions", "Wallet-authenticated Up or Down call"],
  ["POST /v1/duels", "Wallet-authenticated challenge"],
  ["POST /v1/duels/{id}/accept", "Accept a challenge with a second wallet"],
];

export function ConnectPanel({ screen, dashboard }: { screen: string; dashboard?: Dashboard }) {
  const [endpoint, setEndpoint] = useState("markets");
  const [output, setOutput] = useState("");
  const [loading, setLoading] = useState(false);
  if (screen === "connect/playground") return <article className={styles.card}>
    <div className={styles.toolbar}><label>Public resource<select value={endpoint} onChange={(event) => { setEndpoint(event.target.value); setOutput(""); }}>
      <option value="markets">Markets</option><option value="leaderboards">Leaderboards</option><option value="competitions">Competitions</option><option value="status">Status</option>
      {dashboard?.me && <option value={`players/${dashboard.me.address}/xp`}>My XP</option>}
    </select></label><button type="button" disabled={loading} onClick={async () => {
      setLoading(true);
      try { setOutput(JSON.stringify(await request(endpoint), null, 2)); } catch (error) { setOutput(error instanceof Error ? error.message : "Request failed."); } finally { setLoading(false); }
    }}>{loading ? "Loading…" : "Send request"}</button></div>
    <p className={styles.kicker}>GET /v1/{endpoint}</p><pre className={styles.code} aria-live="polite">{output || "Send a request to view the API response."}</pre>
  </article>;
  if (screen === "connect/phantom" || screen === "connect/solflare") {
    const phantom = screen.endsWith("phantom");
    const wallet = phantom ? "Phantom" : "Solflare";
    const active = dashboard?.duels.find((duel) => duel.start && !duel.completedAt && (duel.creator === dashboard.me?.address || duel.opponent === dashboard.me?.address));
    return <div className={styles.columns}>
      <article className={styles.card} data-wallet={wallet}><p className={styles.kicker}>{wallet.toUpperCase()} · NATIVE INTERFACE PROPOSAL</p>
        <h2>Prediction performance</h2><p>Arcadia’s browser reference displays your profile and live Arena score. Native placement requires collaboration with {wallet}.</p>
        <p>{dashboard?.me ? displayName(dashboard.me) : "Sign in to view your own Arcadia profile."}</p>
        <div className={styles.pairs}><a href={walletBrowse(wallet, screen === "connect/phantom" ? "/connect/phantom" : "/connect/solflare")}>Open in {wallet} ↗</a><a href="/.well-known/arcadia-connect.json">Integration manifest ↗</a></div>
        {dashboard?.me && <Link href={`/embed/${dashboard.me.address}`} target="_blank" rel="noreferrer">Preview the embeddable player card ↗</Link>}
        {active && <Link href={`/arena/duels/${active.id}`}>Active duel · {active.mode} ↗</Link>}
      </article>
      {dashboard?.me && <ProfileSummary player={dashboard.me} />}
    </div>;
  }
  return <>
    <article className={styles.banner}><p className={styles.kicker}>ARCADIA CONNECT</p><h2>Different wallets. One competitive network.</h2><p>Build player identity, market discovery, and competitive progression into a Solana application.</p>
      <div className={styles.pairs}><Link href="/connect/phantom">Phantom reference</Link><Link href="/connect/solflare">Solflare reference</Link><Link href="/connect/playground">API playground</Link><Link href="/developers/docs">Developer docs</Link></div></article>
    <article className={styles.card}><h2>REST API</h2><p>Public reads require no key. Writes require a same-origin, wallet-verified session.</p>
      <ul className={styles.list}>{endpoints.map(([endpoint, summary]) => <li key={endpoint}><code>{endpoint}</code><small>{summary}</small></li>)}</ul>
      <div className={styles.pairs}><a href="/v1/openapi.json">OpenAPI document ↗</a><a href="/sdk/arcadia-connect.mjs" download>Download JavaScript SDK</a><a href="/.well-known/arcadia-connect.json">Integration manifest ↗</a></div>
    </article>
  </>;
}

export const information: Record<string, [string, string][]> = {
  help: [
    ["Guest practice", "Use the practice arena to try Up and Down calls without a wallet. Simulated outcomes and local XP stay in that browser."],
    ["Competitive forecasting", "Connect Phantom or Solflare and sign the session message. Choose a market format, select an outcome and a confidence level, then return after the candle settles."],
    ["Challenge another player", "Create an Arena invitation and send the link to another player. Both wallets can call eligible rounds on different assets."],
  ],
  terms: [
    ["Participation", "Arcadia’s free-play leaderboard measures forecasting performance. XP has no cash value and practice records stay in the current browser."],
    ["Fair play", "Use wallets you control. Coordinating outcomes, manipulating source data, evading scoring limits, and impersonating another player can compromise competitive results."],
    ["Market evidence", "Review the published resolution and cutoff rules before submitting a call. Devnet PREDICT markets use test collateral."],
  ],
  privacy: [
    ["Public profile data", "A verified wallet address, username, biography, XP, rank, and summary forecasting statistics can appear on public profiles or standings."],
    ["Private session data", "Arcadia stores a hashed session token on its server and uses a secure, HTTP-only cookie on HTTPS. Individual call history and notifications are available from the signed-in account."],
    ["Browser storage and services", "Practice progress and appearance choices use local browser storage. Kraken supplies price candles. Solana RPC is used to look up devnet accounts and submit wallet-authorized transactions."],
  ],
  "market-rules": [
    ["Authoritative source", "Free-play price calls use committed Kraken OHLC and volume for the selected period. The terminal publishes the decision rule and any fixed target before entry. Up/Down compares open to close and Above/Below compares the close to the strike. Equality voids those two formats. Target, range, volatility, volume, breakout, breakdown, and percentage change use the published thresholds. Relative Performance compares the selected asset and its benchmark over matching committed candles. It stays pending while either candle is missing, subject to the standard data expiry."],
    ["Cutoff and settlement", "Entries must be recorded before the round opens. Delayed candles can settle inside the duel’s published grace period. A missing candle eventually voids the call."],
    ["Evidence", "The wallet’s call history records the candle time and the open and close once resolved."],
  ],
  "responsible-play": [
    ["Practice and free play", "Guest practice and ranked forecasting accept no deposits. Solana devnet activity only uses test funds."],
    ["Financial participation", "Prediction outcomes are uncertain. Financial trading, if offered in the future, must be limited to eligible participants and applicable jurisdictions."],
  ],
  "markets/create": [
    ["Price rounds", "Arcadia opens timed price rounds from the supported Kraken pairs. Visit Markets to see the next cutoff."],
    ["Onchain market", "Authorized Arcadia operators can create a Solana devnet outcome market from the PREDICT trading screen."],
  ],
};

export function Documents({ screen }: { screen: string }) {
  return <div className={styles.columns}>{(information[screen] ?? information.help).map(([title, body]) => <article className={styles.card} key={title}><h2>{title}</h2><p>{body}</p></article>)}</div>;
}
