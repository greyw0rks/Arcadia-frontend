"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { avatars } from "../../lib/forecasting/model";
import { priceFormats } from "../../lib/forecasting/price-formats";
import { displayName, percent, request } from "./data";
import type { Dashboard, Player } from "./data";
import { clock } from "./market-panel";
import type { RunAction } from "./market-panel";
import styles from "./forecasting.module.css";

export function Leaderboard({ leaders = [], seasonal = false }: { leaders?: Player[]; seasonal?: boolean }) {
  const standings = seasonal ? [...leaders].filter((player) => player.seasonXp > 0).sort((a, b) => b.seasonXp - a.seasonXp) : leaders;
  if (standings.length === 0) return <p className={styles.empty}>No players have qualified for these standings yet.</p>;
  return <div className={styles.tableWrap}><table><thead><tr><th>Place</th><th>Player</th><th>Rank</th><th>Rating</th><th>{seasonal ? "Season XP" : "Lifetime XP"}</th><th>Accuracy</th></tr></thead>
    <tbody>{standings.map((player, index) => <tr key={player.address}><td>{index + 1}</td><td><Link href={`/profile/${player.username || player.address}`}>{displayName(player)}</Link></td><td>{player.provisional ? "Provisional" : player.rank}</td><td>{player.rating}</td><td>{seasonal ? player.seasonXp : player.xp}</td><td>{percent(player.stats.accuracy)}</td></tr>)}</tbody></table></div>;
}

export function ProfileSummary({ player }: { player: Player }) {
  return <article className={styles.card}>
    <p className={styles.kicker}>{player.wallet.toUpperCase()} · SOLANA</p>
    <h2 className={styles.profileIdentity}>{player.avatar && <span aria-hidden="true" className={styles.avatar} data-avatar={player.avatar}>{avatars[player.avatar].mark}</span>}{displayName(player)}</h2>
    {player.bio && <p>{player.bio}</p>}
    <div className={styles.stats}>
      <div><strong>{player.level}</strong><small>Level</small></div>
      <div><strong>{player.xp}</strong><small>Lifetime XP</small></div>
      <div><strong>{player.provisional ? "Provisional" : player.rank}</strong><small>{player.rating} rating</small></div>
    </div>
    <progress value={player.xp % 100} max="100" aria-label="XP toward the next level" />
    <div className={styles.split}><small>{100 - (player.xp % 100)} XP to Level {player.level + 1}</small><small>{player.stats.correct} correct · {percent(player.stats.accuracy)} accuracy</small></div>
  </article>;
}

export function Calls({ dashboard }: { dashboard?: Dashboard }) {
  if (!dashboard?.calls.length) return <p className={styles.empty}>Your verified predictions will appear here.</p>;
  return <div className={styles.tableWrap}><table><thead><tr><th>Market</th><th>Mode</th><th>Call</th><th>Confidence</th><th>Outcome</th><th>Evidence</th></tr></thead>
    <tbody>{dashboard.calls.map((call) => {
      const market = dashboard.eventMarkets.find((item) => item.id === call.eventId);
      const label = (side: string) => market?.outcomes.find((outcome) => outcome.id === side)?.label ?? side;
      const evidence = call.evidence;
      return <tr key={call.id}>
        <td><Link href={market ? `/markets/events/${market.id}` : call.asset === "predict" ? `/markets/pm-amm?market=${call.market}` : `/markets/${call.asset}?mode=free-play`}>{market?.title ?? (call.asset === "predict" ? "PREDICT outcome" : `${call.asset.toUpperCase()} / USD`)}</Link></td><td>{call.asset === "predict" ? "PREDICT · Devnet" : "Free play"}</td><td>{label(call.side)}{call.priceRule && call.priceRule.format !== "direction" && <small> · {priceFormats[call.priceRule.format]}</small>}</td><td>{call.asset === "predict" ? "—" : `${call.confidence}%`}</td>
        <td>{!call.result ? `Pending · ${clock(call.settlesAt)}` : call.result === "Void" ? "Void" : `${label(call.result)} · ${call.result === call.side ? "Correct" : "Incorrect"}`}</td>
        <td>{!evidence ? "—" : evidence.provider === "Kraken" && evidence.benchmark ? `${evidence.pair} ${evidence.open} → ${evidence.close} · ${evidence.benchmark.pair} ${evidence.benchmark.open} → ${evidence.benchmark.close}` : evidence.provider === "Kraken" ? `Kraken ${evidence.open} → ${evidence.close}${call.priceRule?.format === "volume" ? ` · ${evidence.volume} volume` : call.priceRule && ["target", "volatility", "breakout", "breakdown"].includes(call.priceRule.format) ? ` · High ${evidence.high} / Low ${evidence.low}` : ""}` : <a href={evidence.url} target="_blank" rel="noreferrer">Published evidence ↗</a>}</td>
      </tr>;
    })}</tbody></table></div>;
}

export function Intelligence({ dashboard }: { dashboard?: Dashboard }) {
  if (!dashboard?.me) return <p className={styles.empty}>Sign in to see your forecasting performance.</p>;
  return <>
    <div className={styles.columns}><article className={styles.card}><h2>Asset performance</h2>
      <ul className={styles.list}>{dashboard.categoryStats.map((row) => <li key={row.asset}><span>{row.name}</span><strong>{percent(row.accuracy)}</strong><small>{row.correct + row.incorrect} resolved calls</small></li>)}</ul></article>
    <article className={styles.card}><h2>Confidence calibration</h2><p>A well-calibrated 70% call is correct about 70 times in 100.</p>
      <ul className={styles.list}>{dashboard.calibration.map((row) => <li key={row.lower}><span>{row.lower}–{row.lower + 9}% confidence</span><strong>{percent(row.accuracy)}</strong><small>{row.count} calls</small></li>)}</ul></article></div>
    <h2>Call history</h2><Calls dashboard={dashboard} />
  </>;
}

export function ProfileEdit({ player, action, pending }: { player?: Player | null; action: RunAction; pending: boolean }) {
  const [username, setUsername] = useState(player?.username ?? "");
  const [bio, setBio] = useState(player?.bio ?? "");
  const [avatar, setAvatar] = useState(player?.avatar ?? "");
  if (!player) return <p className={styles.empty}>Sign in to edit your player profile.</p>;
  return <form className={styles.card} onSubmit={(event) => {
    event.preventDefault();
    void action(() => request("actions/profile", { username, bio, avatar }), "Profile saved.");
  }}><label className={styles.field}>Username<input autoComplete="username" required minLength={3} maxLength={20} value={username} pattern="[A-Za-z0-9_]+" onChange={(event) => setUsername(event.target.value)} /></label>
    <label className={styles.field}>Biography<textarea maxLength={200} value={bio} onChange={(event) => setBio(event.target.value)} /></label>
    <fieldset className={styles.avatarPicker}><legend>Avatar</legend>
      {Object.entries({ "": { label: "Initials", mark: username.slice(0, 2).toUpperCase() || "?" }, ...avatars }).map(([key, option]) => <label key={key}>
        <input type="radio" name="avatar" value={key} checked={avatar === key} onChange={() => setAvatar(key as typeof avatar)} />
        <span className={styles.avatar} data-avatar={key} aria-hidden="true">{option.mark}</span>{option.label}
      </label>)}
    </fieldset>
    <div className={styles.pairs}><button className={styles.primary} type="submit" disabled={pending}>Save profile</button>{player.username && <Link href={`/profile/${player.username}`}>View public profile</Link>}</div>
  </form>;
}

export function Achievements({ player, rewards }: { player?: Player | null; rewards: boolean }) {
  if (!player) return <p className={styles.empty}>Sign in to see your unlocks.</p>;
  return <div className={styles.marketGrid}>{player.badges.map((badge) => <article key={badge.name} className={styles.card}>
    <div className={styles.split}><p className={styles.kicker}>{rewards ? "PROFILE REWARD" : "ACHIEVEMENT"}</p><span className={styles.tag}>{badge.unlocked ? "Unlocked" : "Locked"}</span></div>
    <h2>{badge.name}</h2><p>{badge.description}</p>
  </article>)}</div>;
}

export function Quests({ dashboard, action, pending }: { dashboard?: Dashboard; action: RunAction; pending: boolean }) {
  const query = useSearchParams();
  const groups = ["Overview", "Daily", "Weekly", "Onboarding", "Arena", "Mastery", "Completed"];
  const selection = groups.find((group) => group.toLowerCase() === query.get("view")) ?? "Overview";
  if (!dashboard?.me) return <p className={styles.empty}>Sign in to track and claim quest XP.</p>;
  const rows = dashboard.quests.filter((quest) => selection === "Overview" || (selection === "Completed" ? quest.status === "Claimed" : quest.group === selection));
  return <>
    <nav aria-label="Quest categories" className={styles.durationTabs}>{groups.map((group) =>
      <Link className={selection === group ? styles.primary : styles.subtleButton} key={group} aria-current={selection === group ? "page" : undefined}
        href={group === "Overview" ? "/quests" : `/quests?view=${group.toLowerCase()}`}>{group}</Link>)}</nav>
    {rows.length === 0 && <p className={styles.empty}>No quests in this view.</p>}
    <div className={styles.marketGrid}>{rows.map((quest) => <article key={quest.key} id={quest.id} className={styles.card}>
      <div className={styles.split}><p className={styles.kicker}>{quest.group} · +{quest.xp} XP</p><span className={styles.tag}>{quest.status}</span></div>
      <h2>{quest.title}</h2><p>{quest.description}</p>
      <progress max={quest.goal} value={quest.count} aria-label={`${quest.title} progress`} />
      <div className={styles.split}><small>{quest.count} / {quest.goal}</small>{quest.reset && <small>Resets {clock(quest.reset)}</small>}</div>
      <div className={styles.pairs}><Link className={styles.subtleButton} href={quest.href}>Open activity ↗</Link>
        <button type="button" disabled={pending || quest.status !== "Claimable"}
          onClick={() => void action(() => request("actions/quest", { id: quest.key }), "Quest XP awarded.")}>
          {quest.status === "Claimed" ? "Claimed" : quest.id === "tutorial" ? "Confirm and claim XP" : "Claim XP"}</button></div>
    </article>)}</div>
  </>;
}

export function Community({ screen, dashboard, action, pending }: { screen: string; dashboard?: Dashboard; action: RunAction; pending: boolean }) {
  if (screen === "friends") {
    const friends = dashboard?.leaders.filter((player) => dashboard.friends.includes(player.address)) ?? [];
    return <><p className={styles.empty}>Follow players from their public profiles.</p><Leaderboard leaders={friends} /></>;
  }
  const selected = screen.split("/")[1];
  const groups = dashboard?.guilds.filter((guild) => !selected || guild.id === selected) ?? [];
  return <>
    {!selected && <form className={styles.card} onSubmit={(event) => {
      event.preventDefault();
      const payload = Object.fromEntries(new FormData(event.currentTarget));
      void action(() => request("actions/guild-create", payload), "Guild created.");
    }}><div className={styles.formGrid}><label>Guild name<input name="name" minLength={3} maxLength={40} required /></label><label>Description<input name="description" maxLength={180} /></label></div>
      <button type="submit" disabled={pending || !dashboard?.me}>Create guild</button>
    </form>}
    <div className={styles.marketGrid}>{groups.map((guild) => <article key={guild.id} className={styles.card}><h2><Link href={`/guilds/${guild.id}`}>{guild.name}</Link></h2><p>{guild.description}</p><p>{guild.members.length} members</p>
      <button type="button" disabled={pending || !dashboard?.me || guild.members.includes(dashboard.me.address)} onClick={() => void action(() => request("actions/guild-join", { id: guild.id }), "Joined guild.")}>{guild.members.includes(dashboard?.me?.address ?? "") ? "Member" : "Join guild"}</button></article>)}</div>
    {!selected && Boolean(dashboard?.guildStandings.length) && <article className={styles.card}>
      <h2>Guild standings</h2><p>Completed public Guild Wars, ordered by wins and then earned battle XP.</p>
      <ol className={styles.list}>{dashboard?.guildStandings.map((entry, index) => <li key={entry.id}>
        <Link href={`/guilds/${entry.id}`}>{index + 1}. {entry.name}</Link>
        <span>{entry.wins} W · {entry.losses} L · {entry.draws} D</span><strong>{entry.xp} XP</strong>
      </li>)}</ol>
      <Link className={styles.subtleButton} href="/arena/teams">Browse team battles ↗</Link>
    </article>}
    {!groups.length && <p className={styles.empty}>{selected ? "Guild not found." : "No guilds have been created yet."}</p>}
  </>;
}

export function Competitions({ screen, dashboard, action, pending }: { screen: string; dashboard?: Dashboard; action: RunAction; pending: boolean }) {
  const detail = screen.split("/")[2];
  const leagues = screen.endsWith("leagues");
  const competitions = dashboard?.competitions.filter((event) => event.kind === (leagues ? "League" : "Tournament") && (!detail || event.id === detail)) ?? [];
  return <>{competitions.map((event) => <article className={styles.card} key={event.id}>
    <div className={styles.split}><h2>{leagues ? event.name : <Link href={`/arena/tournaments/${event.id}`}>{event.name}</Link>}</h2><span className={styles.tag}>{event.endsAt < Date.now() ? "Completed" : event.startsAt < Date.now() ? "Active" : "Registration open"}</span></div>
    <p>{new Date(event.startsAt).toISOString().slice(0, 10)} · {event.members.length} registered</p>
    {event.standings.length > 0 && <ul className={styles.list}>{event.standings.map((row) => <li key={row.address}><span>{displayName(row)}</span><strong>{row.xp} XP</strong></li>)}</ul>}
    <button type="button" disabled={pending || !dashboard?.me || event.members.includes(dashboard.me.address) || event.startsAt <= Date.now()} onClick={() => void action(() => request("actions/competition-join", { id: event.id }), "Registration confirmed.")}>{event.members.includes(dashboard?.me?.address ?? "") ? "Registered" : "Register"}</button>
  </article>)}{!competitions.length && <p className={styles.empty}>{detail ? "Competition not found." : "No competitions have been published yet."}</p>}</>;
}

export function Studio({ action, pending }: { action: RunAction; pending: boolean }) {
  return <form className={styles.card} onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void action(() => request("actions/competition-create", {
      name: form.get("name"), kind: form.get("kind"), startsAt: Date.parse(String(form.get("start"))), endsAt: Date.parse(String(form.get("end"))),
    }), "Competition published.");
  }}><h2>Publish a competition</h2><p>Studio access is granted to authorized Solana wallets.</p>
    <div className={styles.formGrid}><label>Name<input name="name" required minLength={3} maxLength={80} /></label><label>Format<select name="kind"><option>Tournament</option><option>League</option></select></label>
      <label>Starts (local time)<input type="datetime-local" name="start" required /></label><label>Ends (local time)<input type="datetime-local" name="end" required /></label></div>
    <button type="submit" disabled={pending}>Publish competition</button>
  </form>;
}
