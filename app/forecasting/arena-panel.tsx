"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { duelModes, durations } from "../../lib/forecasting/model";
import { displayName, percent, request } from "./data";
import type { Dashboard, Duel } from "./data";
import type { RunAction } from "./market-panel";
import styles from "./forecasting.module.css";

function duelState(duel: Duel) {
  if (duel.completedAt) return "Completed";
  if (duel.start) return "Live";
  return Date.now() - duel.createdAt > 86_400_000 ? "Expired" : "Open challenge";
}

export function ArenaPanel({ dashboard, all }: { dashboard?: Dashboard; all: boolean }) {
  const [filter, setFilter] = useState("All");
  const duels = dashboard?.duels.filter((duel) => filter === "All" || duelState(duel) === filter) ?? [];
  return <>
    {!all && <div className={styles.banner}><p className={styles.kicker}>OPEN-MARKET COMPETITION</p><h2>Your market. Your opponent.</h2><p>Forecast across shared markets and compete with another Solana wallet.</p><div className={styles.pairs}><Link href="/arena/duels/create">Create duel ↗</Link><Link href="/arena/teams">Team battles</Link><Link href="/arena/tournaments">Tournaments</Link><Link href="/arena/leagues">Leagues</Link></div></div>}
    <div className={styles.toolbar}><label>Status <select value={filter} onChange={(event) => setFilter(event.target.value)}>{["All", "Open challenge", "Live", "Completed"].map((state) => <option key={state}>{state}</option>)}</select></label><Link className={styles.primary} href="/arena/duels/create">Create a duel</Link></div>
    <div className={styles.marketGrid}>
      {duels.map((duel) => <article key={duel.id} className={styles.card}>
        <div className={styles.split}><p className={styles.kicker}>{duel.ranked ? "RANKED" : "UNRANKED"}</p><span className={styles.tag}>{duelState(duel)}</span></div>
        <h2>{duel.mode}</h2><p>{duel.minutes} minutes · {displayName({ username: duel.scores[0]?.username, address: duel.creator })}</p>
        <Link className={styles.subtleButton} href={`/arena/duels/${duel.id}`}>View duel ↗</Link>
      </article>)}
    </div>
    {!duels.length && <p className={styles.empty}>No duels match this view.</p>}
  </>;
}

export function DuelSetup({ me, signIn, action, pending }: { me?: Dashboard["me"]; signIn: () => void; action: RunAction; pending: boolean }) {
  const router = useRouter();
  const [ranked, setRanked] = useState(false);
  const [mode, setMode] = useState<string>(duelModes[0]);
  const [duration, setDuration] = useState(30);
  const [visibility, setVisibility] = useState("invite");
  const [target, setTarget] = useState(3);
  return <form className={styles.card} onSubmit={(event) => {
    event.preventDefault();
    if (!me) { signIn(); return; }
    void action(async () => {
      const duel = await request<Duel>("duels", { ranked, mode: ranked ? "XP Battle" : mode, minutes: ranked ? 30 : duration, visibility, target });
      router.push(`/arena/duels/${duel.id}`);
    }, "Duel invitation created.");
  }}>
    <div className={styles.formGrid}>
      <label>Victory condition<select value={ranked ? "XP Battle" : mode} onChange={(event) => setMode(event.target.value)} disabled={ranked}>{duelModes.map((entry) => <option key={entry}>{entry}</option>)}</select></label>
      <label>Duration<select value={ranked ? 30 : duration} onChange={(event) => setDuration(Number(event.target.value))} disabled={ranked}>{durations.map((value) => <option key={value} value={value}>{value} minutes</option>)}</select></label>
      <label>Visibility<select value={visibility} onChange={(event) => setVisibility(event.target.value)}><option value="invite">Invite link</option><option value="public">Public challenge</option></select></label>
      {!ranked && (mode === "First Blood" || mode === "XP Race") && <label>Target {mode === "XP Race" ? "XP" : "correct calls"}<input type="number" min="1" max="1000" value={target} onChange={(event) => setTarget(Number(event.target.value))} required /></label>}
      <label className={styles.check}><input type="checkbox" checked={ranked} onChange={(event) => setRanked(event.target.checked)} /> Ranked duel</label>
    </div>
    <p>Eligible calls must be entered after acceptance and end before the cutoff. Correct calls award 25 Duel XP. Precision and Forecast Master require three resolved calls.</p>
    <button type="submit" className={styles.primary} disabled={pending}>{me ? "Create invitation" : "Sign in to create a duel"}</button>
  </form>;
}

export function DuelDetail({ duel, me, signIn, action, pending, results }: { duel?: Duel; me?: Dashboard["me"]; signIn: () => void; action: RunAction; pending: boolean; results: boolean }) {
  const [copied, setCopied] = useState(false);
  if (!duel) return <p className={styles.empty}>Duel details are unavailable.</p>;
  const winner = duel.scores.find((score) => score.player === duel.winner);
  const isHost = me?.address === duel.creator;
  const expired = duelState(duel) === "Expired";
  const countdown = duel.end ? Math.max(0, Math.ceil((duel.end - Date.now()) / 1000)) : null;

  return <>
    <div className={styles.banner}>
      <div className={styles.split}><p className={styles.kicker}>{duel.mode.toUpperCase()} · {duel.ranked ? "RANKED" : "UNRANKED"}</p><span className={styles.tag}>{duelState(duel)}</span></div>
      <h2>{duel.completedAt ? winner ? `${displayName({ username: winner.username, address: winner.player })} wins` : "Draw" : duel.opponent ? "Duel in progress" : "Waiting for an opponent"}</h2>
      {countdown !== null && !duel.completedAt && <p>{Math.floor(countdown / 60)}m {countdown % 60}s until cutoff · up to 2m for settlement</p>}
    </div>
    <div className={styles.columns}>
      {duel.scores.map((score, index) => <article className={styles.card} key={score.player ?? index}>
        <p className={styles.kicker}>{score.wallet ?? (index === 0 ? "HOST" : "CHALLENGER")}</p><h2>{displayName({ username: score.username, address: score.player })}</h2>
        <div className={styles.stats}><div><strong>{score.xp}</strong><small>Duel XP</small></div><div><strong>{score.correct}</strong><small>Correct</small></div><div><strong>{percent(score.accuracy)}</strong><small>Accuracy</small></div></div>
        <p>{score.pending} pending · {score.incorrect} incorrect · {score.streak} best streak</p>
      </article>)}
    </div>
    <div className={styles.pairs}>
      {!duel.opponent && !expired && !isHost && <button type="button" className={styles.primary} disabled={pending} onClick={() => me ? void action(() => request(`duels/${duel.id}/accept`, {}), "Duel started.") : signIn()}>Accept challenge</button>}
      {!duel.opponent && !expired && isHost && <button type="button" disabled={pending} onClick={() => void action(() => request(`duels/${duel.id}/cancel`, {}), "Challenge cancelled.")}>Cancel invitation</button>}
      {!duel.completedAt && <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(`${location.origin}/arena/duels/${duel.id}`); setCopied(true); } catch { setCopied(false); }
      }}>{copied ? "Link copied" : "Copy invitation link"}</button>}
      {duel.opponent && !duel.completedAt && <Link href="/markets">Find a market ↗</Link>}
      {duel.completedAt && !results && <Link href={`/arena/duels/${duel.id}/results`}>View results ↗</Link>}
      {duel.completedAt && <Link href="/arena/duels/create">Create another duel ↗</Link>}
    </div>
  </>;
}
