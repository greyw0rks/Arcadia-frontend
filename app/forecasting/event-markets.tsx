"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { eventCategories } from "../../lib/forecasting/model";
import { request } from "./data";
import type { Dashboard, EventMarket } from "./data";
import type { RunAction } from "./market-panel";
import styles from "./forecasting.module.css";

function showDate(time: number) {
  return new Date(time).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

export function EventMarkets({ dashboard }: { dashboard?: Dashboard }) {
  const [category, setCategory] = useState("All");
  const [status, setStatus] = useState("All");
  const [query, setQuery] = useState("");
  const markets = (dashboard?.eventMarkets ?? []).filter((market) => (category === "All" || market.category === category)
    && (status === "All" || market.status === status) && market.title.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <div className={styles.pairs}><Link href="/markets">Crypto terminals</Link>{dashboard?.admin && <Link className={styles.primary} href="/markets/create">Publish event</Link>}</div>
    <div className={styles.toolbar}>
      <label>Search events<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}>{["All", ...eventCategories].map((name) => <option key={name}>{name}</option>)}</select></label>
      <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}>{["All", "Scheduled", "Open", "Awaiting resolution", "Resolved", "Void"].map((name) => <option key={name}>{name}</option>)}</select></label>
    </div>
    <div className={styles.marketGrid}>{markets.map((market) => <article key={market.id} className={styles.card}>
      <div className={styles.split}><p className={styles.kicker}>{market.category.toUpperCase()} · FREE PLAY</p><span className={styles.tag}>{market.status}</span></div>
      <h2>{market.title}</h2><p>{market.description}</p>
      <p>{market.outcomes.map((item) => item.label).join(" · ")}</p>
      <small>{market.totalCalls} calls · Closes {showDate(market.closesAt)}</small>
      <Link className={styles.subtleButton} href={`/markets/events/${market.id}`}>Open event ↗</Link>
    </article>)}</div>
    {!markets.length && <p className={styles.empty}>{dashboard ? "No published event markets match these filters." : "Loading event markets…"}</p>}
  </>;
}

export function EventMarketForm({ action, pending }: { action: RunAction; pending: boolean }) {
  const router = useRouter();
  return <form className={styles.card} onSubmit={(event) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    void action(async () => {
      const market = await request<EventMarket>("event-markets", {
        ...form, outcomes: String(form.outcomes).split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
        closesAt: Date.parse(String(form.closesAt)), settlesAt: Date.parse(String(form.settlesAt)),
        opensAt: form.opensAt ? Date.parse(String(form.opensAt)) : undefined,
      });
      router.push(`/markets/events/${market.id}`);
    }, "Event published.");
  }}>
    <h2>Publish an event market</h2>
    <label>Question<input name="title" minLength={12} maxLength={130} required /></label>
    <div className={styles.formGrid}><label>Category<select name="category">{eventCategories.map((name) => <option key={name}>{name}</option>)}</select></label><label>Official source<input name="source" type="url" placeholder="https://" required /></label></div>
    <label>Event description<textarea name="description" minLength={15} maxLength={1600} required /></label>
    <label>Resolution rules<textarea name="rules" minLength={20} maxLength={2000} required /></label>
    <label>Outcomes (one per line)<textarea name="outcomes" defaultValue={"Yes\nNo"} rows={3} required /></label>
    <div className={styles.formGrid}><label>Opens (optional, local time)<input name="opensAt" type="datetime-local" /></label>
      <label>Calls close (local time)<input name="closesAt" type="datetime-local" required /></label><label>Resolution time (local time)<input name="settlesAt" type="datetime-local" required /></label></div>
    <button type="submit" className={styles.primary} disabled={pending}>Publish event</button>
  </form>;
}

export function EventDetail({ id, dashboard, action, pending, signIn }: { id: string; dashboard?: Dashboard; action: RunAction; pending: boolean; signIn: () => void }) {
  const query = useQuery({ queryKey: ["forecast-event", id], queryFn: () => request<EventMarket>(`event-markets/${id}`), refetchInterval: 5000, retry: false });
  const market = query.data;
  const [confidence, setConfidence] = useState(65);
  const active = dashboard?.calls.find((call) => call.eventId === id);
  const duel = dashboard?.duels.find((entry) => entry.start && !entry.completedAt && (entry.creator === dashboard.me?.address || entry.opponent === dashboard.me?.address));
  const team = dashboard?.teamBattles.find((entry) => entry.status === "Live" && entry.squads.some((squad) => squad.players.includes(dashboard.me?.address ?? "")));
  if (!market) return <p className={styles.empty}>{query.error?.message ?? "Loading event…"}</p>;
  const outcomeLabel = (side: string) => market.outcomes.find((item) => item.id === side)?.label ?? side;
  const minimum = Math.ceil(100 / market.outcomes.length);
  return <>
    <article className={styles.banner}><p className={styles.kicker}>{market.category.toUpperCase()} · EVENT MARKET</p><h2>{market.title}</h2><p>{market.description}</p><small>{market.status} · {market.totalCalls} calls</small></article>
    <div className={styles.columns}>
      <article className={styles.card}><h2>Event timeline</h2><ul className={styles.list}>
        <li><strong>Opens</strong><span>{showDate(market.opensAt)}</span></li><li><strong>Calls close</strong><span>{showDate(market.closesAt)}</span></li>
        <li><strong>Scheduled resolution</strong><span>{showDate(market.settlesAt)}</span></li></ul>
        <h3>Resolution rules</h3><p>{market.rules}</p><a className={styles.subtleButton} href={market.source} target="_blank" rel="noreferrer">Official source ↗</a>
        {market.result && <><strong>{`Outcome: ${outcomeLabel(market.result)}`}</strong>{market.evidence && <><p>{market.evidence.note}</p><a className={styles.subtleButton} href={market.evidence.url} target="_blank" rel="noreferrer">View settlement evidence ↗</a></>}</>}
      </article>
      <article className={styles.card}><h2>Make a call</h2>
        <ul className={styles.list}>{market.forecasts.map((item) => <li key={item.id}><span>{item.label}</span><small>{item.calls} calls</small></li>)}</ul>
        <small>Counts reflect submitted calls. Each correct resolution earns 25 XP.</small>
        {duel?.end && <small>{market.settlesAt <= duel.end ? "This event can count toward your duel." : "This event resolves after your duel cutoff."}</small>}
        {team?.end && <small>{market.settlesAt <= team.end ? "This event can count toward your team battle." : "This event resolves after your team cutoff."}</small>}
        {active ? <p>You called {outcomeLabel(active.side)} at {active.confidence}% confidence.</p> : market.status === "Open" && <>
          <label>Confidence · {Math.max(minimum, confidence)}%<input type="range" min={minimum} max={99} value={Math.max(minimum, confidence)} onChange={(event) => setConfidence(Number(event.target.value))} /></label>
          <div className={styles.pairs}>{market.outcomes.map((outcome) => <button key={outcome.id} type="button" disabled={pending} onClick={() => dashboard?.me
            ? void action(() => request(`event-markets/${id}/call`, { side: outcome.id, confidence: Math.max(minimum, confidence) }), "Event call recorded.")
            : signIn()}>{outcome.label}</button>)}</div></>}
      </article>
    </div>
    {dashboard?.admin && !market.result && <form className={styles.card} onSubmit={(event) => {
      event.preventDefault();
      const body = Object.fromEntries(new FormData(event.currentTarget));
      void action(() => request(`event-markets/${id}/resolve`, { ...body, observedAt: Date.parse(String(body.observedAt)) }), "Event settled.");
    }}>
      <h2>Publish resolution</h2><label>Result<select name="result">{market.outcomes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}<option>Void</option></select></label>
      <label>Evidence URL<input name="evidence" type="url" defaultValue={market.source} required /></label>
      <label>Evidence observed (local time)<input name="observedAt" type="datetime-local" required /></label>
      <label>Evidence summary<textarea name="note" minLength={12} maxLength={1200} required /></label>
      <button type="submit" disabled={pending}>Publish final result</button>
    </form>}
  </>;
}
