"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { durations, teamFormats } from "../../lib/forecasting/model";
import { displayName, request } from "./data";
import type { Dashboard, TeamBattle } from "./data";
import type { RunAction } from "./market-panel";
import styles from "./forecasting.module.css";

export function TeamBattles({ dashboard, mode, action, pending, signIn }: { dashboard?: Dashboard; mode?: string; action: RunAction; pending: boolean; signIn: () => void }) {
  const router = useRouter();
  const [format, setFormat] = useState("Duo Battle");
  const [copied, setCopied] = useState(false);
  const detail = useQuery({ queryKey: ["forecast-team", mode], queryFn: () => request<TeamBattle>(`team-battles/${mode}`), enabled: Boolean(mode && mode !== "create"), refetchInterval: 3500, retry: false });
  if (mode === "create") return <form className={styles.card} onSubmit={(event) => {
    event.preventDefault();
    if (!dashboard?.me) { signIn(); return; }
    const data = Object.fromEntries(new FormData(event.currentTarget));
    void action(async () => {
      const battle = await request<TeamBattle>("team-battles", { ...data, minutes: Number(data.minutes) });
      router.push(`/arena/teams/${battle.id}`);
    }, "Team competition created.");
  }}>
    <div className={styles.formGrid}><label>Battle name<input name="title" minLength={3} maxLength={80} required /></label>
    <label>Format<select name="format" value={format} onChange={(event) => setFormat(event.target.value)}>{Object.entries(teamFormats).map(([name, size]) => <option key={name} value={name}>{name} · {size}v{size}</option>)}</select></label>
    <label>First team<input name="first" minLength={2} maxLength={32} required /></label><label>Second team<input name="second" minLength={2} maxLength={32} required /></label>
    <label>Duration<select name="minutes" defaultValue={15}>{durations.map((value) => <option key={value} value={value}>{value} minutes</option>)}</select></label>
    <label>Visibility<select name="visibility"><option value="invite">Invitation link</option><option value="public">Public</option></select></label>
    {format === "Guild Wars" && ["firstGuild", "secondGuild"].map((name, index) => <label key={name}>{index === 0 ? "Challenging guild" : "Opposing guild"}<select name={name} required><option value="">Select guild</option>{dashboard?.guilds.filter((guild) => index === 1 || guild.owner === dashboard.me?.address).map((guild) => <option key={guild.id} value={guild.id}>{guild.name}</option>)}</select></label>)}</div>
    <p>The timer starts when both rosters fill. Calls made during the battle across eligible markets add to the team's score when correct.</p>
    <button type="submit" className={styles.primary} disabled={pending}>{dashboard?.me ? "Create team battle" : "Sign in to create"}</button>
  </form>;
  if (!mode) return <>
    <article className={styles.banner}><p className={styles.kicker}>ARCADIA ARENA</p><h2>Forecast as a team.</h2><p>Duo Battle, Squad Battle, and Guild Wars use the same markets as individual competition.</p><Link className={styles.primary} href="/arena/teams/create">Create a team battle ↗</Link></article>
    <div className={styles.marketGrid}>{dashboard?.teamBattles.map((battle) => <article className={styles.card} key={battle.id}><div className={styles.split}><p className={styles.kicker}>{battle.format}</p><span className={styles.tag}>{battle.status}</span></div>
      <h2>{battle.title}</h2><p>{battle.squads.map((squad) => `${squad.name} (${squad.players.length}/${battle.size})`).join(" vs ")}</p>
      <Link className={styles.subtleButton} href={`/arena/teams/${battle.id}`}>Open team battle ↗</Link>
    </article>)}</div>
    {!dashboard?.teamBattles.length && <p className={styles.empty}>No visible team battles yet.</p>}
  </>;
  const battle = detail.data;
  if (!battle) return <p className={styles.empty}>{detail.error?.message ?? "Loading team battle…"}</p>;
  const player = dashboard?.me;
  const joined = battle.squads.some((squad) => squad.players.includes(player?.address ?? ""));
  return <>
    <article className={styles.banner}><p className={styles.kicker}>{battle.format.toUpperCase()} · {battle.status.toUpperCase()}</p>
      <h2>{battle.winner === null ? "Draw" : battle.winner !== undefined ? `${battle.squads[battle.winner].name} wins` : battle.title}</h2>
      <p>{battle.minutes} minutes · {battle.size} players per team</p>
      <div className={styles.pairs}><Link href="/markets">Crypto terminals ↗</Link><Link href="/markets/events">Event markets ↗</Link>
        {battle.status === "Recruiting" && <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(location.href); setCopied(true); } catch { setCopied(false); } }}>{copied ? "Link copied" : "Copy invitation link"}</button>}</div>
    </article>
    <div className={styles.columns}>{battle.squads.map((squad, team) => <article className={styles.card} key={squad.name}>
      <div className={styles.split}><h2>{squad.name}</h2><span className={styles.tag}>{squad.players.length} / {battle.size}</span></div>
      <div className={styles.stats}><div><strong>{squad.xp}</strong><small>Team XP</small></div><div><strong>{squad.correct}</strong><small>Correct calls</small></div><div><strong>{squad.pending}</strong><small>Pending</small></div></div>
      <ul className={styles.list}>{squad.lineup.map((member) => <li key={member.address}><span>{displayName(member)}</span><small>{member.wallet}</small></li>)}</ul>
      {battle.status === "Recruiting" && !joined && squad.players.length < battle.size && <button type="button" disabled={pending} onClick={() => player
        ? void action(() => request(`team-battles/${battle.id}/join`, { team }), "Joined team.")
        : signIn()}>Join {squad.name}</button>}
    </article>)}</div>
  </>;
}
