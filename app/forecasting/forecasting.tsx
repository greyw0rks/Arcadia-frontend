"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { assets } from "../../lib/forecasting/model";
import type { PriceFormat } from "../../lib/forecasting/price-formats";
import type { MarketDuration } from "../../lib/forecasting/model";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArenaPanel, DuelDetail, DuelSetup } from "./arena-panel";
import { ConnectPanel, Documents, information } from "./connect-panel";
import { AppIcon, CommandSearch, DashboardHome, FriendsRail } from "./dashboard-v2";
import { displayName, request } from "./data";
import type { Dashboard, Duel, Market, Player } from "./data";
import { EventDetail, EventMarketForm, EventMarkets } from "./event-markets";
import { TeamBattles } from "./team-battles";
import { MarketGrid, MarketPanel } from "./market-panel";
import type { RunAction } from "./market-panel";
import { Achievements, Calls, Community, Competitions, Intelligence, Leaderboard, ProfileEdit, ProfileSummary, Quests, Studio } from "./progression";
import { PredictMarketDirectory } from "./predict-market-grid";
import { SignIn } from "./sign-in";
import styles from "./forecasting.module.css";

const PmAmmPanel = dynamic(() => import("./pm-amm-panel").then((module) => module.PmAmmPanel));
const PredictAnalytics = dynamic(() => import("./predict-analytics").then((module) => module.PredictAnalytics));
const navigation = [
  ["app", "Overview", "⌂"], ["markets", "Markets", "↗"], ["arena", "Arena", "◇"], ["ranked", "Ranked", "◈"],
  ["seasons", "Seasons", "◷"], ["quests", "Quests", "◎"], ["guilds", "Guilds", "♧"], ["rewards", "Rewards", "✦"],
  ["intelligence", "Intelligence", "∿"], ["portfolio", "Portfolio", "▤"], ["friends", "Friends", "⊕"], ["connect", "Connect", "↔"], ["settings", "Settings", "⚙"],
] as const;

const titles: Record<string, string> = {
  app: "Overview", markets: "Markets", "markets/create": "Create market", "markets/pm-amm": "PREDICT · Solana devnet",
  "integrations/predict": "PREDICT protocol analytics",
  "markets/events": "Event markets", "arena/teams": "Team competitions", "arena/teams/create": "Create a team competition",
  arena: "Arcadia Arena", "arena/duels": "Duels", "arena/duels/create": "Create a duel", "arena/tournaments": "Tournaments",
  "arena/leagues": "Leagues", ranked: "Ranked", leaderboards: "Leaderboard", seasons: "Seasons", quests: "Quests",
  achievements: "Achievements", guilds: "Guilds", rewards: "Rewards", intelligence: "Forecasting intelligence", portfolio: "Portfolio",
  "profile/edit": "Edit player profile", friends: "Friends", notifications: "Notifications", settings: "Settings",
  connect: "Arcadia Connect", "connect/phantom": "Phantom reference", "connect/solflare": "Solflare reference", "connect/playground": "Integration playground",
  developers: "Developers", "developers/docs": "Developer documentation", studio: "Arcadia Studio", "studio/competitions": "Manage competitions",
  "studio/integrations": "Integration resources", admin: "Platform administration", status: "Platform status", help: "Help center",
  "market-rules": "Market rules", "responsible-play": "Responsible play", terms: "Participation terms", privacy: "Privacy",
};

type AdminState = { pausedAssets: string[]; audit: { id: string; wallet: string; action: string; details: string; time: number }[] };
type ServiceStatus = { database: boolean; feeds: { asset: string; available: boolean; asOf: number | null }[] };

export function Forecasting({ screen, freePlay = false, predictAsset, predictMarket }: {
  screen: string;
  freePlay?: boolean;
  predictAsset?: string;
  predictMarket?: string;
}) {
  const base = screen.split("/")[0];
  const second = screen.split("/")[1];
  const duelId = screen.startsWith("arena/duels/") && screen.split("/")[2] !== "create" ? screen.split("/")[2] : undefined;
  const profileId = (base === "player" || base === "profile") && second !== "edit" ? second : undefined;
  const isMarket = base === "markets" && assets.some((asset) => asset.id === second);
  const queryClient = useQueryClient();
  const [signing, setSigning] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [duration, setDuration] = useState<MarketDuration>(1);
  const [format, setFormat] = useState<PriceFormat>("direction");
  const [theme, setTheme] = useState("atmosphere");
  useEffect(() => { setTheme(localStorage.getItem("arcadia-theme") ?? "atmosphere"); }, []);

  const dashboardQuery = useQuery({ queryKey: ["forecast-dashboard"], queryFn: () => request<Dashboard>("dashboard"), refetchInterval: 5000, retry: 1 });
  const marketQuery = useQuery({ queryKey: ["forecast-markets"], queryFn: () => request<Market[]>("markets"), enabled: (base === "markets" && !second) || base === "app", refetchInterval: 8000 });
  const terminalQuery = useQuery({ queryKey: ["forecast-terminal", second, duration, format], queryFn: () => request<Market>(`markets/${second}?duration=${duration}&format=${format}`), enabled: isMarket, refetchInterval: 8000 });
  const duelQuery = useQuery({ queryKey: ["forecast-duel", duelId], queryFn: () => request<Duel>(`duels/${duelId}`), enabled: Boolean(duelId), refetchInterval: 3000, retry: false });
  const profileQuery = useQuery({ queryKey: ["forecast-player", profileId], queryFn: () => request<Player>(`players/${encodeURIComponent(profileId!)}`), enabled: Boolean(profileId), retry: false });
  const statusQuery = useQuery({ queryKey: ["forecast-status"], queryFn: () => request<ServiceStatus>("status"), enabled: base === "status" || base === "admin", refetchInterval: 15_000 });
  const dashboard = dashboardQuery.data;
  const markets = marketQuery.data ?? [];
  const market = terminalQuery.data;
  const me = dashboard?.me;
  const signIn = () => setSigning(true);
  const common = { dashboard, pending };
  const active = dashboard?.duels.find((duel) => duel.start && !duel.completedAt && (duel.creator === me?.address || duel.opponent === me?.address));
  const adminQuery = useQuery({ queryKey: ["forecast-admin"], queryFn: () => request<AdminState>("admin"), enabled: base === "admin" && Boolean(dashboard?.admin), retry: false });
  const activeTeam = dashboard?.teamBattles.find((battle) => battle.status === "Live" && battle.squads.some((squad) => squad.players.includes(me?.address ?? "")));
  const notifications = dashboard?.alerts.filter((alert) => !alert.read).length ?? 0;
  const title = (isMarket ? assets.find(({ id }) => id === second)?.name : titles[screen]) ?? (screen.startsWith("markets/events/") ? "Event market" : screen.startsWith("arena/teams/") ? "Team battle" : market ? market.name : profileId ? "Player profile" : duelId ? screen.endsWith("/results") ? "Duel results" : "Live duel" : titles[base] ?? "Arcadia");

  async function refresh() {
    await queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("forecast-") });
  }
  const action: RunAction = async (task, success) => {
    setPending(true);
    setNotice(undefined);
    try {
      await task();
      await refresh();
      if (success) setNotice({ message: success });
      return true;
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : "This action could not be completed.", error: true });
      return false;
    } finally {
      setPending(false);
    }
  };

  function content() {
    if (screen === "integrations/predict") return <PredictAnalytics />;
    if (screen === "app") return <DashboardHome dashboard={dashboard} markets={markets} signIn={signIn} />;
    if (screen === "markets/events") return <EventMarkets dashboard={dashboard} />;
    if (screen.startsWith("markets/events/")) return <EventDetail id={screen.split("/")[2]} {...common} action={action} signIn={signIn} />;
    if (screen === "markets/create" && dashboard?.admin) return <EventMarketForm action={action} pending={pending} />;
    if (screen === "markets") return <>
      <div className={styles.pairs}>
        <Link href="/markets/events">Event markets ↗</Link>
        <Link href="/integrations/predict">PREDICT analytics ↗</Link>
        <Link href="/market-rules">Resolution rules</Link>
      </div>
      <PredictMarketDirectory />
      <h2>Crypto terminals</h2>
      <MarketGrid markets={markets} saved={dashboard?.bookmarks} />
    </>;
    if (screen === "markets/pm-amm" || base === "portfolio") return <PmAmmPanel player={me} signIn={signIn} assetFilter={predictAsset} linkedMarket={predictMarket} portfolio={base === "portfolio"} receipts={dashboard?.onchain} admin={dashboard?.admin} />;
    if (isMarket) return <>
      <nav className={styles.pairs} aria-label="Market participation mode">
        <Link className={freePlay ? styles.subtleButton : styles.primary} aria-current={freePlay ? undefined : "page"} href={`/markets/${second}`}>Devnet trading</Link>
        <Link className={freePlay ? styles.primary : styles.subtleButton} aria-current={freePlay ? "page" : undefined} href={`/markets/${second}?mode=free-play`}>Free play</Link>
      </nav>
      <MarketPanel key={second} readOnly={!freePlay} market={market} duration={duration} setDuration={setDuration} format={format} setFormat={setFormat} {...common} action={action} signIn={signIn} />
      {terminalQuery.isError && <p className={styles.error}>{terminalQuery.error.message}</p>}
      {!freePlay && <PmAmmPanel key={second} assetFilter={second} player={me} signIn={signIn} portfolio={false} receipts={dashboard?.onchain} admin={dashboard?.admin} />}
      <h2>Your calls</h2><Calls dashboard={dashboard} />
    </>;
    if (screen === "arena/teams" || screen.startsWith("arena/teams/")) return <TeamBattles mode={screen.split("/")[2]} {...common} action={action} signIn={signIn} />;
    if (screen === "arena" || screen === "arena/duels") return <ArenaPanel dashboard={dashboard} all={screen !== "arena"} />;
    if (screen === "arena/duels/create") return <DuelSetup me={me} signIn={signIn} action={action} pending={pending} />;
    if (duelId) return <DuelDetail duel={duelQuery.data} me={me} signIn={signIn} action={action} pending={pending} results={screen.endsWith("/results")} />;
    if (screen.startsWith("arena/tournaments") || screen === "arena/leagues") return <Competitions screen={screen} {...common} action={action} />;
    if (base === "ranked" || base === "leaderboards") return <><div className={styles.pairs}><Link href="/arena/duels/create">Start a ranked challenge ↗</Link><Link href="/leaderboards">Global standings</Link></div><Leaderboard leaders={dashboard?.leaders} /></>;
    if (base === "seasons") {
      const today = new Date();
      const activeSeason = today.toISOString().slice(0, 7);
      return <><article className={styles.banner}><p className={styles.kicker}>MONTHLY SEASON</p><h2>{second ?? activeSeason}</h2><p>Season XP totals reset at the start of each calendar month UTC.</p><div className={styles.pairs}><Link href={`/seasons/${activeSeason}`}>Current season</Link><Link href="/arena/tournaments">View competitions ↗</Link></div></article>
        {(second && second !== activeSeason) ? <p className={styles.empty}>Historical standings have not been published.</p> : <Leaderboard leaders={dashboard?.leaders} seasonal />}</>;
    }
    if (base === "intelligence") return <Intelligence dashboard={dashboard} />;
    if (base === "quests") return <Quests {...common} action={action} />;
    if (base === "achievements" || base === "rewards") return <><div className={styles.pairs}><Link href="/quests">Quests</Link><Link href="/achievements">Achievement gallery</Link></div><Achievements player={me} rewards={base === "rewards"} /></>;
    if (base === "guilds" || base === "friends") return <Community screen={screen} {...common} action={action} />;
    if (screen === "profile/edit") return <ProfileEdit key={me?.address ?? "guest"} player={me} action={action} pending={pending} />;
    if (profileId) {
      const player = profileQuery.data;
      if (!player) return <p className={styles.empty}>{profileQuery.isLoading ? "Loading player…" : "Player not found."}</p>;
      const followed = dashboard?.friends.includes(player.address);
      return <><ProfileSummary player={player} /><Achievements player={player} rewards={false} />
        {me && me.address !== player.address && <button disabled={pending} type="button" onClick={() => void action(() => request("actions/friend", { id: player.address }), followed ? "Player unfollowed." : "Player followed.")}>{followed ? "Unfollow" : "Follow player"}</button>}</>;
    }
    if (base === "settings") return <article className={styles.card}><h2>Appearance</h2><label className={styles.field}>Theme
      <select value={theme} onChange={(event) => { setTheme(event.target.value); localStorage.setItem("arcadia-theme", event.target.value); }}>
        <option value="atmosphere">Atmosphere</option><option value="phantom">Phantom</option><option value="solar">Solar</option><option value="contrast">High contrast</option>
      </select></label><h2>Sessions</h2>
      {me ? <><p>{me.address}</p><ul className={styles.list}>{dashboard.sessions.map((session) => <li key={session.id}><span>{new Date(session.createdAt).toISOString().slice(0, 16).replace("T", " ")} UTC</span>
        {session.current ? <small>Current session</small> : <button type="button" disabled={pending} onClick={() => void action(() => request("actions/session-revoke", { id: session.id }), "Session revoked.")}>Revoke</button>}</li>)}</ul>
        <button type="button" disabled={pending} onClick={() => void action(() => request("auth/logout", {}), "Signed out.")}>Sign out</button></> : <button onClick={signIn}>Sign in</button>}</article>;
    if (base === "notifications") return <article className={styles.card}><h2>Your notifications</h2>
      {notifications > 0 && <button type="button" onClick={() => void action(() => request("actions/notification-read", {}), "Notifications marked read.")} disabled={pending}>Mark all read</button>}
      <ul className={styles.list}>{dashboard?.alerts.map((alert) => <li key={alert.id}><span>{alert.text}</span><small>{alert.read ? "Read" : "New"}</small></li>)}</ul>
      {!dashboard?.alerts.length && <p>No notifications yet.</p>}</article>;
    if (base === "connect" || base === "developers" || screen === "studio/integrations") return <ConnectPanel screen={screen} dashboard={dashboard} />;
    if (base === "studio") return <><Studio action={action} pending={pending} /><Competitions screen="arena/tournaments" {...common} action={action} /></>;
    if (base === "admin" && !dashboard?.admin) return <p className={styles.empty}>Use an authorized Solana wallet to open administration.</p>;
    if (base === "admin") return <>
      <article className={styles.card}><h2>Market operations</h2>
        <ul className={styles.list}>{assets.map(({ id: asset }) => {
          const paused = adminQuery.data?.pausedAssets.includes(asset);
          return <li key={asset}><span>{asset.toUpperCase()} · {paused ? "Paused" : "Open"}</span>
            <form className={styles.pairs} onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void action(() => request("actions/admin-market", { id: asset, pause: !paused, reason: form.get("reason") }), "Market status updated.");
            }}><input name="reason" aria-label={asset.toUpperCase() + " audit reason"} placeholder="Audit reason" minLength={5} required /><button type="submit" disabled={pending}>{paused ? "Resume" : "Pause"}</button></form>
          </li>;
        })}</ul>
      </article>
      <form className={styles.card} onSubmit={(event) => {
        event.preventDefault();
        void action(() => request("actions/admin-xp", Object.fromEntries(new FormData(event.currentTarget))), "XP adjustment added.");
      }}><h2>Adjust XP</h2><div className={styles.formGrid}><label>Wallet address<input name="id" required /></label><label>Adjustment<input name="amount" type="number" min="-1000" max="1000" required /></label><label>Audit reason<input name="reason" minLength={5} maxLength={200} required /></label></div>
        <button type="submit" disabled={pending}>Record adjustment</button>
      </form>
      <article className={styles.card}><h2>Audit log</h2><ul className={styles.list}>{adminQuery.data?.audit.map((entry) => <li key={entry.id}><strong>{entry.action}</strong><span>{entry.details}</span><small>{new Date(entry.time).toISOString()}</small></li>)}</ul><Link href="/studio/competitions">Manage competitions ↗</Link></article>
    </>;
    if (base === "status") return <article className={styles.card}><h2>Services</h2><p>Storage: {statusQuery.data ? statusQuery.data.database ? "Operational" : "Unavailable" : "Checking"}</p>
      <ul className={styles.list}>{statusQuery.data?.feeds.map((feed) => <li key={feed.asset}><span>{feed.asset.toUpperCase()} feed</span><small>{feed.available ? "Operational" : "Unavailable"}</small></li>)}</ul>
</article>;
    return information[screen] ? <Documents screen={screen} /> : <Documents screen="help" />;
  }

  return <main className={styles.world} data-theme={theme}>
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link href="/app" className={styles.wordmark}><span aria-hidden="true">◈</span> ARCADIA</Link>
        <CommandSearch dashboard={dashboard} />
        <div className={styles.account}><Link href="/notifications" aria-label={notifications ? `Notifications (${notifications})` : "Notifications"}><AppIcon name="bell" /><span className={styles.notificationText}>Notifications{notifications > 0 ? ` (${notifications})` : ""}</span></Link>{me ? <Link className={styles.primary} href="/profile/edit">{displayName(me)}</Link> : <button className={styles.primary} onClick={signIn}>My Wallet</button>}</div>
      </header>
      <div className={styles.layout}>
        <nav className={styles.nav} aria-label="Arcadia app">{navigation.map(([href, label]) => <Link key={href} href={`/${href}`} aria-label={label} title={label} aria-current={base === href ? "page" : undefined}><AppIcon name={href} /><span className={styles.navLabel}>{label}</span></Link>)}
          <div className={styles.terminalShortcuts} aria-label="Crypto terminal shortcuts">{assets.map(({ id: asset }) => <Link key={asset} href={`/markets/${asset}`} aria-label={`Open ${asset.toUpperCase()} terminal`} title={`${asset.toUpperCase()} terminal`} aria-current={isMarket && second === asset ? "page" : undefined}>{asset.toUpperCase()}</Link>)}</div>
        </nav>
        <div className={styles.body}>
          {screen !== "app" && <h1>{title}</h1>}
          {active && duelId !== active.id && <Link className={styles.duelBar} href={`/arena/duels/${active.id}`}><span><b>LIVE DUEL</b> {active.mode}</span><span>{me?.xp ?? 0} Lifetime XP</span><span key={active.scores.map((score) => score.xp).join("-")} className={styles.duelLead}>{active.scores.map((score) => score.xp).join(" : ")} Duel XP ↗</span></Link>}
          {activeTeam && !screen.endsWith(activeTeam.id) && <Link className={styles.duelBar} href={`/arena/teams/${activeTeam.id}`}><span><b>TEAM BATTLE</b> {activeTeam.title}</span><span>{activeTeam.squads.map((squad) => squad.xp).join(" : ")} Team XP ↗</span></Link>}
          {dashboardQuery.isError && <p className={styles.error} role="alert">{dashboardQuery.error?.message} <button type="button" onClick={() => void refresh()}>Retry</button></p>}
          {notice && <p className={notice.error ? styles.error : styles.notice} role={notice.error ? "alert" : "status"}>{notice.message}</p>}
          {content()}
        </div>
        <FriendsRail dashboard={dashboard} />
      </div>
      <footer className={styles.footer}><Link href="/help">Help</Link><Link href="/status">Status</Link><Link href="/arcade">Celo quiz arcade</Link><Link href="/responsible-play">Responsible play</Link><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link></footer>
    </div>
    <nav className={styles.mobileDock} aria-label="Quick navigation">{navigation.slice(0, 4).map(([href, label, symbol]) => <Link key={href} href={`/${href}`} aria-label={label} aria-current={base === href ? "page" : undefined}><span aria-hidden="true">{symbol}</span></Link>)}<Link href="/settings" aria-label="Settings">⚙</Link></nav>
    {signing && <SignIn onClose={() => setSigning(false)} onSuccess={() => { setSigning(false); void refresh(); }} />}
  </main>;
}
