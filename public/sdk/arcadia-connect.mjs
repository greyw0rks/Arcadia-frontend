/** Read Arcadia Connect from a browser or Node.js. */
export class ArcadiaConnect {
  constructor(origin) {
    this.base = new URL("/v1/", origin);
  }

  async get(path) {
    const response = await fetch(new URL(path, this.base));
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? `Arcadia responded with HTTP ${response.status}`);
    return body;
  }

  markets() { return this.get("markets"); }
  eventMarkets() { return this.get("event-markets"); }
  eventMarket(id) { return this.get(`event-markets/${encodeURIComponent(id)}`); }
  teamBattle(id) { return this.get(`team-battles/${encodeURIComponent(id)}`); }
  profile(wallet) { return this.get(`players/${encodeURIComponent(wallet)}`); }
  xp(wallet) { return this.get(`players/${encodeURIComponent(wallet)}/xp`); }
  duel(id) { return this.get(`duels/${encodeURIComponent(id)}`); }
  standings() { return this.get("leaderboards"); }
  competitions() { return this.get("competitions"); }

  subscribe(onUpdate) {
    const stream = new EventSource(new URL("events", this.base));
    stream.addEventListener("progression", (event) => onUpdate(JSON.parse(event.data)));
    return () => stream.close();
  }
}
