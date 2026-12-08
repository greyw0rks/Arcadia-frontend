"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { assets, avatars } from "../../lib/forecasting/model";
import { displayName, percent } from "./data";
import type { Dashboard, Market } from "./data";
import { Sparkline } from "./market-panel";
import styles from "./forecasting.module.css";

const paths = {
  app: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  markets: "M5 3v18m7-16v16m7-18v16M3 7h4v8H3z M10 11h4v6h-4z M17 5h4v8h-4z",
  arena: "m4 3 15 15m-4 1 4-4m-1 5 2 1 1-1-1-2M20 3l-8 8m-8 4 5 5m-3-3-3 3",
  ranked: "M7 4h10v6a5 5 0 0 1-10 0zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4m-5 3v5m-4 1h8",
  seasons: "m3 7 5 4 4-7 4 7 5-4-2 11H5zm2 15h14",
  quests: "M19 11a7 7 0 1 1-6-7m-1 8 7-7m-3 0h3v3m-7 0a4 4 0 1 0 4 4",
  guilds: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2",
  rewards: "M3 10h18v3H3zm2 3v8h14v-8m-7-3v11m0-11c-7 0-7-6-4-6 2 0 4 3 4 6zm0 0c7 0 7-6 4-6-2 0-4 3-4 6z",
  intelligence: "M4 4v16h16M7 16l4-5 3 2 5-7",
  portfolio: "M4 5h14v4H5a2 2 0 1 0 0 4h16v7H5a2 2 0 0 1-2-2V7m18 7h-5v3h5",
  friends: "M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM6 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1M21 11h-4M19 9v4",
  connect: "M7 7v4m10-4v4M5 11h14l-3 5H8zm7 5v5",
  settings: "m9 3 6 0 1 3 3 1 2 5-2 4-3 1-1 3H9l-1-3-3-1-2-4 2-5 3-1zm6 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0zm-1 5 5 5",
  bell: "M6 9a6 6 0 0 1 12 0v4l2 3H4l2-3zm4 10h4",
  terminal: "M3 5h18v14H3zm4 4 3 3-3 3m6 0h4",
} satisfies Record<string, string>;

export function AppIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

export function CommandSearch({ dashboard }: { dashboard?: Dashboard }) {
  const [term, setTerm] = useState("");
  const [show, setShow] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        setShow(true);
        field.current?.focus();
      }
      if (event.key === "Escape") setShow(false);
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const entries = [
    ...assets.map((asset) => ({ name: `${asset.name} · ${asset.pair}`, href: `/markets/${asset.id}` })),
    ...(dashboard?.leaders ?? []).map((player) => ({ name: player.username, href: `/profile/${player.username}` })),
    ...(dashboard?.eventMarkets ?? []).map((market) => ({ name: market.title, href: `/markets/events/${market.id}` })),
    ...(dashboard?.competitions ?? []).map((event) => ({ name: event.name, href: event.kind === "League" ? "/arena/leagues" : `/arena/tournaments/${event.id}` })),
  ].filter(({ name }) => name.toLowerCase().includes(term.toLowerCase().trim())).slice(0, 8);
  return <div className={styles.command} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setShow(false);
  }}>
    <div><AppIcon name="search" /><input ref={field} aria-label="Search markets, players and competitions" placeholder="Search Arcadia" type="search" value={term} onFocus={() => setShow(true)} onChange={(event) => { setTerm(event.target.value); setShow(true); }} /><kbd>Ctrl K</kbd></div>
    {show && <div className={styles.commandResults}>{entries.map((entry) => <Link href={entry.href} key={entry.href + entry.name} onClick={() => { setTerm(""); setShow(false); }}>{entry.name}<span aria-hidden>↗</span></Link>)}{entries.length === 0 && <p>No matches.</p>}</div>}
  </div>;
}

function Avatar({ label, choice }: { label: string; choice?: Dashboard["leaders"][number]["avatar"] }) {
  return <span className={styles.avatar} data-avatar={choice} aria-hidden="true">{choice ? avatars[choice].mark : label.trim().slice(0, 2).toUpperCase()}</span>;
}

export function FriendsRail({ dashboard }: { dashboard?: Dashboard }) {
  const followed = dashboard?.leaders.filter((player) => dashboard.friends.includes(player.address)) ?? [];
  return <aside className={styles.friendsRail} aria-label="Friends">
    <Link href="/friends" className={styles.railTitle} aria-label="View friends">FRIENDS</Link>
    {followed.slice(0, 8).map((player) => <Link key={player.address} href={`/profile/${player.username}`} aria-label={player.username} title={player.username}><Avatar label={player.username} choice={player.avatar} /></Link>)}
    <Link href="/leaderboards" aria-label="Find players" title="Find players" className={styles.railAdd}>+</Link>
  </aside>;
}

export function DashboardHome({ dashboard, markets, signIn }: { dashboard?: Dashboard; markets: Market[]; signIn: () => void }) {
  const player = dashboard?.me;
  const xp = player?.xp ?? 0;
  const name = player ? displayName(player) : "Guest forecaster";
  const season = new Date().toISOString().slice(0, 7);
  const competitions = dashboard?.competitions.filter((event) => event.endsAt >= Date.now()).slice(0, 3) ?? [];
  const quests = (dashboard?.quests ?? []).filter((quest) => quest.group === "Daily");
  return <>
    <section className={styles.playerDeck}>
      <div className={styles.playerMain}>
        <div className={styles.identity}><Avatar label={player ? name : "AR"} choice={player?.avatar} /><div><p className={styles.kicker}>{player ? `LEVEL ${player.level} · ${player.provisional ? "PROVISIONAL" : player.rank.toUpperCase()}` : "PLAYER PROFILE"}</p><h1>{name}</h1>
          <div className={styles.segmentBar} role="progressbar" aria-label="XP toward next level" aria-valuenow={xp % 100}>{Array.from({ length: 10 }, (_, i) => <span key={i} style={{opacity: i < Math.ceil((xp % 100) / 10) ? 1 : .18}} />)}</div>
          <small>{player ? `${100 - xp % 100} XP to Level ${player.level + 1}` : "Connect a Solana wallet to track progression."}</small></div></div>
        <div className={styles.quickStats}><div><strong>{player?.stats.correct ?? "—"}</strong><small>Correct calls</small></div><div><strong>{player?.wins ?? "—"}</strong><small>Duel wins</small></div><div><strong>{player ? percent(player.stats.accuracy) : "—"}</strong><small>Accuracy</small></div></div>
      </div>
      <div className={styles.personalScore}><div><strong>{player ? xp : "—"}</strong><span> XP</span><small>Lifetime progression</small></div>
        <div className={styles.badges}>{player?.badges.filter((badge) => badge.unlocked).map((badge) => <Link key={badge.name} href="/achievements" aria-label={badge.name} title={badge.name}><AppIcon name="rewards" /></Link>)}</div>
        {player ? <Link href="/profile/edit">View player profile ↗</Link> : <button type="button" className={styles.primary} onClick={signIn}>Connect wallet</button>}
      </div>
    </section>
    <div className={styles.dashboardGrid}>
      <section><div className={styles.sectionLine}><div><p className={styles.kicker}>THE MARKET IS YOUR PLAYING FIELD</p><h2>Market terminals</h2></div><Link href="/markets">All markets ↗</Link></div>
        <div className={styles.featureCards}>
          {(markets.length ? markets : assets.map((asset) => ({ ...asset, asset: asset.id, available: false, history: [], price: null }))).map((market, index) =>
            <Link href={`/markets/${market.asset}`} key={market.asset} className={styles.featureCard}>
              <div className={styles.cardArtwork} data-index={index}><strong>{market.pair.split("/")[0]}</strong><span>{market.available ? "OPEN" : "PRICE FEED"}</span></div>
              <div className={styles.cardBody}><span>{market.name}</span><strong>{market.price === null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(market.price)}</strong>
                <Sparkline values={market.history} color={market.color} /><small>Open terminal <span aria-hidden>↗</span></small></div>
            </Link>)}
        </div>
        {competitions.length > 0 && <div className={styles.competitionStrip}>{competitions.map((event) => <Link key={event.id} href={event.kind === "League" ? "/arena/leagues" : `/arena/tournaments/${event.id}`}>{event.name}<small>{event.members.length} registered</small></Link>)}</div>}
        <article className={styles.seasonBanner}><div><p className={styles.kicker}>SEASON {season}</p><h2>Make your next call count.</h2></div><Link href="/arena" className={styles.primary}>Enter the Arena ↗</Link></article>
      </section>
      <section className={styles.questRail}><div className={styles.sectionLine}><h2>Quests</h2><Link href="/quests">View all ↗</Link></div>
        {quests.map((quest) => <Link key={quest.key} href={`/quests?view=daily#${quest.id}`} className={styles.quest}><strong>{quest.title}</strong><small>+{quest.xp} XP · {quest.status}</small><progress value={quest.count} max={quest.goal} aria-label={quest.title + " progress"} /></Link>)}
        <article className={styles.quest}><strong>Guest practice</strong><small>Try an Up or Down call on simulated data.</small><Link href="/predictions">Open practice ↗</Link></article>
      </section>
    </div>
  </>;
}
