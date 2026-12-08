import type { duelView, getDashboard, publicProfile } from "../../lib/forecasting/competition";
import type { liveMarkets } from "../../lib/forecasting/feed";

export type Dashboard = ReturnType<typeof getDashboard>;
export type EventMarket = Dashboard["eventMarkets"][number];
export type TeamBattle = Dashboard["teamBattles"][number];
export type Market = Awaited<ReturnType<typeof liveMarkets>>[number];
export type Player = ReturnType<typeof publicProfile>;
export type Duel = ReturnType<typeof duelView>;

export async function request<T>(path: string, input?: unknown): Promise<T> {
  const response = await fetch(`/v1/${path}`, input === undefined ? undefined : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  const content = await response.json();
  if (!response.ok) throw new Error(content.error || "Arcadia could not complete the request.");
  return content;
}

export function displayName(player?: { username?: string; address?: string | null }) {
  if (player?.username) return player.username;
  return player?.address ? `${player.address.slice(0, 5)}…${player.address.slice(-4)}` : "Awaiting opponent";
}

export function percent(value: number | null) {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}
