import type { PriceRule, PriceSide } from "./price-formats";

export const assets = [
  { id: "sol", name: "Solana", pair: "SOL/USD", feed: "SOLUSD", color: "#d5b9ff" },
  { id: "btc", name: "Bitcoin", pair: "BTC/USD", feed: "XBTUSD", color: "#fbc88f" },
  { id: "eth", name: "Ethereum", pair: "ETH/USD", feed: "ETHUSD", color: "#b9c7ff" },
  { id: "jup", name: "Jupiter", pair: "JUP/USD", feed: "JUPUSD", color: "#b7ee77" },
  { id: "jto", name: "Jito", pair: "JTO/USD", feed: "JTOUSD", color: "#91e4ca" },
  { id: "pyth", name: "Pyth Network", pair: "PYTH/USD", feed: "PYTHUSD", color: "#e4a9ff" },
] as const;

export const marketDurations = [1, 5, 15, 30, 60, 240, 1440, 10080, 43200] as const;
export type MarketDuration = (typeof marketDurations)[number];
export const durationLabels: Record<MarketDuration, string> = { 1: "1m", 5: "5m", 15: "15m", 30: "30m", 60: "1h", 240: "4h", 1440: "1D", 10080: "7D", 43200: "30D" };
export type Asset = (typeof assets)[number]["id"];
export type Side = PriceSide;
export type EventOutcome = `option-${number}`;
export type CallSide = Side | EventOutcome;
export type Result = CallSide | "Void";
export const duelModes = ["XP Battle", "Call Master", "Precision", "Net Calls", "Streak Battle", "Forecast Master", "First Blood", "XP Race", "All-Rounder", "Endurance"] as const;
export type DuelMode = (typeof duelModes)[number];
export const durations = [5, 15, 30, 60, 240, 1440, 4320, 10080];

export const avatars = {
  orbit: { label: "Orbit", mark: "◉" },
  flare: { label: "Flare", mark: "✦" },
  prism: { label: "Prism", mark: "◆" },
  pulse: { label: "Pulse", mark: "ϟ" },
} as const;
export type Avatar = keyof typeof avatars;

export interface Player {
  avatar?: Avatar;
  address: string;
  username: string;
  wallet: string;
  bio: string;
  createdAt: number;
  rating: number;
  matches: number;
}
export interface Call {
  id: string;
  player: string;
  market: string;
  asset: Asset | "event" | "predict";
  side: CallSide;
  eventId?: string;
  priceRule?: PriceRule;
  confidence: number;
  placedAt: number;
  startsAt: number;
  duration?: MarketDuration;
  settlesAt: number;
  result?: Result;
  evidence?: Evidence | EventEvidence | PredictEvidence;
  verifiedAt?: number;
}
export interface Evidence {
  provider: "Kraken";
  pair: string;
  candleAt: number;
  duration?: MarketDuration;
  open: number;
  close: number;
  high?: number;
  low?: number;
  volume?: number;
  benchmark?: { pair: string; open: number; close: number };
}
export const eventCategories = ["Macro", "Governance", "Science", "Technology", "Sports", "Esports", "World", "Liquidations", "Token Launches", "DeFi", "Solana Ecosystem", "Tokenized Equities", "Commodities", "Entertainment", "Community", "Custom"] as const;
export type EventCategory = (typeof eventCategories)[number];
export interface PredictEvidence {
  provider: "PREDICT";
  url: string;
  signature: string;
  observedAt: number;
}
export type PredictTrade = {
  kind: "swap";
  direction: "usdcToYes" | "usdcToNo" | "yesToUsdc" | "noToUsdc";
  collateral: string;
  outcome: string;
  fees: string;
};
export interface PredictReceipt {
  signature: string;
  wallet: string;
  market: string;
  slot: number;
  time: number;
  details?: PredictTrade | { kind: "claim"; payout: string };
}

export interface EventEvidence {
  provider: "Event source";
  url: string;
  note: string;
  observedAt: number;
}
export interface EventMarket {
  id: string;
  title: string;
  description: string;
  category: EventCategory;
  source: string;
  rules: string;
  outcomes: { id: EventOutcome; label: string }[];
  opensAt: number;
  closesAt: number;
  settlesAt: number;
  result?: EventOutcome | "Void";
  evidence?: EventEvidence;
  resolvedAt?: number;
}
export const teamFormats = { "Duo Battle": 2, "Squad Battle": 5, "Guild Wars": 5 } as const;
export type TeamFormat = keyof typeof teamFormats;
export interface TeamBattle {
  id: string;
  host: string;
  title: string;
  format: TeamFormat;
  minutes: number;
  visibility: "public" | "invite";
  squads: [{ name: string; players: string[]; guild?: string }, { name: string; players: string[]; guild?: string }];
  createdAt: number;
  start?: number;
  end?: number;
  completedAt?: number;
  winner?: 0 | 1 | null;
}

export interface XpEvent { id: string; player: string; amount: number; time: number; reason: string }
export interface Duel {
  id: string;
  creator: string;
  opponent?: string;
  mode: DuelMode;
  minutes: number;
  visibility: "public" | "invite";
  ranked: boolean;
  target: number;
  createdAt: number;
  start?: number;
  end?: number;
  completedAt?: number;
  scoredThrough?: number;
  winner?: string | null;
  cancelled?: true;
}
export interface Guild { id: string; name: string; description: string; owner: string; members: string[] }
export interface Challenge { address: string; message: string; expires: number; wallet: string }
export interface Session { player: string; expires: number; createdAt: number }
export interface Alert { id: string; player: string; text: string; time: number; read?: true }
export interface Competition { id: string; name: string; startsAt: number; endsAt: number; kind: "Tournament" | "League"; owner: string; members: string[] }
export interface ForecastState {
  players: Record<string, Player>;
  calls: Record<string, Call>;
  duels: Record<string, Duel>;
  xp: Record<string, XpEvent>;
  challenges: Record<string, Challenge>;
  sessions: Record<string, Session>;
  guilds: Record<string, Guild>;
  alerts: Record<string, Alert>;
  competitions: Record<string, Competition>;
  bookmarks: Record<string, string[]>;
  friends: Record<string, string[]>;
  eventMarkets: Record<string, EventMarket>;
  teamBattles: Record<string, TeamBattle>;
  pausedAssets: Asset[];
  audit: { id: string; wallet: string; action: string; details: string; time: number }[];
  faucetCooldowns: Record<string, number>;
  onchain: Record<string, PredictReceipt>;
}
export const emptyState = (): ForecastState => ({
  players: {}, calls: {}, duels: {}, xp: {}, challenges: {}, sessions: {}, guilds: {}, alerts: {},
  competitions: {}, bookmarks: {}, friends: {}, onchain: {}, faucetCooldowns: {}, pausedAssets: [], audit: [], eventMarkets: {}, teamBattles: {},
});

export const minute = 60_000;
export const grace = 2 * minute;

export function rankName(rating: number) {
  const thresholds = [[3500, "Legend"], [3000, "Ascendant"], [2500, "Grandmaster"], [2200, "Master"], [1900, "Diamond"], [1600, "Platinum"], [1300, "Gold"], [1000, "Silver"]] as const;
  return thresholds.find(([minimum]) => rating >= minimum)?.[1] ?? "Bronze";
}

export function stats(calls: Call[]) {
  const settled = calls.filter((call) => call.result && call.result !== "Void");
  const wins = settled.filter((call) => call.result === call.side).length;
  const rated = settled.filter((call) => call.asset !== "predict");
  const brier = rated.length ? rated.reduce((sum, call) => sum + ((call.result === call.side ? 1 : 0) - call.confidence / 100) ** 2, 0) / rated.length : null;
  return { correct: wins, incorrect: settled.length - wins, accuracy: settled.length ? wins / settled.length : null, forecastScore: brier === null ? null : 1 - brier, pending: calls.filter((call) => !call.result).length };
}

export function duelScores(duel: Duel, calls: Call[]) {
  return [duel.creator, duel.opponent].map((player) => {
    const eligible = calls.filter((call) =>
      player && duel.start !== undefined && duel.end !== undefined
      && call.player === player && call.placedAt >= duel.start && call.settlesAt <= duel.end
    ).filter((call) => (!duel.scoredThrough || call.settlesAt <= duel.scoredThrough)
      && (!duel.completedAt || (call.result && (!call.verifiedAt || call.verifiedAt <= duel.completedAt)))).sort((a, b) => a.settlesAt - b.settlesAt || a.id.localeCompare(b.id));
    const data = stats(eligible);
    const wins = eligible.filter((call) => call.result === call.side);
    let longest = 0;
    let streak = 0;
    for (const call of eligible) {
      if (!call.result || call.result === "Void") continue;
      streak = call.result === call.side ? streak + 1 : 0;
      longest = Math.max(longest, streak);
    }
    const xp = data.correct * 25;
    const targetTime = duel.mode === "First Blood"
      ? wins[duel.target - 1]?.settlesAt
      : duel.mode === "XP Race" ? wins[Math.ceil(duel.target / 25) - 1]?.settlesAt : undefined;
    const values = {
      "XP Battle": xp, "Call Master": data.correct, "Precision": data.correct + data.incorrect >= 3 ? data.accuracy ?? 0 : 0,
      "Net Calls": data.correct - data.incorrect, "Streak Battle": longest, "Forecast Master": data.correct + data.incorrect >= 3 ? data.forecastScore ?? 0 : 0,
      "First Blood": targetTime ? -targetTime : -Infinity, "XP Race": targetTime ? -targetTime : -Infinity,
      "All-Rounder": data.correct * 2 - data.incorrect + longest + (data.accuracy ?? 0),
      "Endurance": data.correct - data.incorrect,
    };
    return { player, ...data, xp, streak: longest, value: values[duel.mode], targetTime };
  });
}
