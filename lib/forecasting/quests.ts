import "server-only";

import { createHash } from "node:crypto";
import { award } from "./market-results";
import type { Call, Duel, ForecastState, Player } from "./model";
import { ForecastError } from "./store";

type Group = "Onboarding" | "Daily" | "Weekly" | "Arena" | "Mastery";
type Progress = {
  calls: Call[];
  correct: Call[];
  resolved: Call[];
  duels: Duel[];
  wins: Duel[];
  player: Player;
  friends: number;
};
type Quest = {
  id: string; title: string; description: string; group: Group; xp: number; goal: number; href: string;
  progress: (context: Progress) => number;
  qualifies?: (context: Progress) => boolean;
};

const distinct = <T,>(values: T[]) => new Set(values).size;
const quests: Quest[] = [
  { id: "tutorial", title: "Learn the rules", description: "Read the market rules and confirm you understand how calls settle.", group: "Onboarding", xp: 100, goal: 1, href: "/market-rules", progress: () => 1 },
  { id: "first-call", title: "First Insight", description: "Resolve your first correct prediction.", group: "Onboarding", xp: 50, goal: 1, href: "/markets", progress: ({ correct }) => correct.length },
  { id: "public-identity", title: "Public Identity", description: "Set a display name and complete your public profile.", group: "Onboarding", xp: 75, goal: 1, href: "/profile/edit", progress: ({ player }) => Number(Boolean(player.username && (player.avatar || player.bio))) },
  { id: "first-friend", title: "First Friend", description: "Follow a player from their public profile.", group: "Onboarding", xp: 50, goal: 1, href: "/leaderboards", progress: ({ friends }) => friends },
  { id: "first-signal", title: "First Signal", description: "Resolve one prediction today.", group: "Daily", xp: 50, goal: 1, href: "/markets", progress: ({ resolved }) => resolved.length },
  { id: "sharp-eye", title: "Sharp Eye", description: "Resolve three correct calls today.", group: "Daily", xp: 100, goal: 3, href: "/markets", progress: ({ correct }) => correct.length },
  { id: "market-explorer", title: "Market Explorer", description: "Make calls across three crypto assets today.", group: "Daily", xp: 150, goal: 3, href: "/markets", progress: ({ calls }) => distinct(calls.filter(({ asset }) => asset !== "event").map(({ asset }) => asset)) },
  { id: "precision-strike", title: "Precision Strike", description: "Reach 75% accuracy today over at least four resolved calls.", group: "Daily", xp: 200, goal: 4, href: "/intelligence", progress: ({ resolved }) => resolved.length, qualifies: ({ correct, resolved }) => correct.length * 4 >= resolved.length * 3 },
  { id: "arena-challenger", title: "Arena Challenger", description: "Complete an eligible open-market duel today.", group: "Daily", xp: 150, goal: 1, href: "/arena", progress: ({ duels }) => duels.length },
  { id: "arena-victor", title: "Arena Victor", description: "Win an eligible duel today.", group: "Daily", xp: 200, goal: 1, href: "/arena", progress: ({ wins }) => wins.length },
  { id: "consistent-forecaster", title: "Consistent Forecaster", description: "Resolve 15 correct predictions this week.", group: "Weekly", xp: 500, goal: 15, href: "/markets", progress: ({ correct }) => correct.length },
  { id: "arena-warrior", title: "Arena Warrior", description: "Complete five eligible duels this week.", group: "Weekly", xp: 500, goal: 5, href: "/arena", progress: ({ duels }) => duels.length },
  { id: "weekly-champion", title: "Weekly Champion", description: "Win three ranked duels this week.", group: "Weekly", xp: 750, goal: 3, href: "/ranked", progress: ({ wins }) => wins.filter(({ ranked }) => ranked).length },
  { id: "precision-expert", title: "Precision Expert", description: "Reach 70% weekly accuracy over at least 15 resolved calls.", group: "Weekly", xp: 800, goal: 15, href: "/intelligence", progress: ({ resolved }) => resolved.length, qualifies: ({ correct, resolved }) => correct.length * 10 >= resolved.length * 7 },
  { id: "enter-arena", title: "Enter the Arena", description: "Complete your first eligible duel.", group: "Arena", xp: 150, goal: 1, href: "/arena", progress: ({ duels }) => duels.length },
  { id: "first-victory", title: "First Victory", description: "Win your first eligible duel.", group: "Arena", xp: 250, goal: 1, href: "/arena", progress: ({ wins }) => wins.length },
  { id: "xp-hunter", title: "XP Hunter", description: "Win an XP Battle.", group: "Arena", xp: 200, goal: 1, href: "/arena", progress: ({ wins }) => wins.filter(({ mode }) => mode === "XP Battle").length },
  { id: "arena-veteran", title: "Arena Veteran", description: "Complete 25 eligible duels.", group: "Arena", xp: 1000, goal: 25, href: "/arena", progress: ({ duels }) => duels.length },
  { id: "sol-analyst", title: "SOL Analyst", description: "Resolve five correct Solana price calls.", group: "Mastery", xp: 250, goal: 5, href: "/markets/sol", progress: ({ correct }) => correct.filter(({ asset }) => asset === "sol").length },
  { id: "btc-analyst", title: "BTC Analyst", description: "Resolve five correct Bitcoin price calls.", group: "Mastery", xp: 250, goal: 5, href: "/markets/btc", progress: ({ correct }) => correct.filter(({ asset }) => asset === "btc").length },
];

const dayMs = 86_400_000;
const dates = (now: number) => {
  const daily = Math.floor(now / dayMs) * dayMs;
  return { daily, weekly: daily - ((new Date(daily).getUTCDay() + 6) % 7) * dayMs };
};

function hasScoredCall(duel: Duel, address: string, calls: Call[]) {
  return calls.some((call) => call.player === address && call.result && call.result !== "Void" && duel.start !== undefined
    && duel.end !== undefined && duel.completedAt !== undefined && call.placedAt >= duel.start
    && call.settlesAt <= (duel.scoredThrough ?? duel.end) && (call.verifiedAt ?? call.settlesAt) <= duel.completedAt);
}

export function playerQuests(state: ForecastState, player: Player, now = Date.now()) {
  const { daily, weekly } = dates(now);
  const allCalls = Object.values(state.calls);
  const calls = allCalls.filter((call) => call.player === player.address && call.asset !== "predict" && call.result !== "Void");
  const duels = Object.values(state.duels).filter((duel) => duel.completedAt && duel.opponent && !duel.cancelled
    && [duel.creator, duel.opponent].includes(player.address) && hasScoredCall(duel, player.address, allCalls));
  const friends = state.friends[player.address]?.length ?? 0;
  function context(from: number): Progress {
    const resolved = calls.filter((call) => call.result && (call.verifiedAt ?? call.settlesAt) >= from);
    const matches = duels.filter((duel) => (duel.completedAt ?? 0) >= from);
    return { player, friends, calls: calls.filter((call) => call.placedAt >= from),
      resolved, correct: resolved.filter((call) => call.result === call.side), duels: matches,
      wins: matches.filter((duel) => duel.winner === player.address) };
  }
  const dailyPool = quests.filter(({ group }) => group === "Daily");
  const offset = (createHash("sha256").update(player.address).digest()[0] + daily / dayMs) % dailyPool.length;
  const dailyIds = new Set(Array.from({ length: 4 }, (_, index) => dailyPool[(offset + index) % dailyPool.length].id));
  const career = context(0);
  const contexts = { Daily: context(daily), Weekly: context(weekly), Arena: career, Onboarding: career, Mastery: career };
  return quests.filter(({ group, id }) => group !== "Daily" || dailyIds.has(id)).map(({ id, title, description, group, xp, goal, href, progress, qualifies }) => {
    const period = group === "Daily" ? daily : group === "Weekly" ? weekly : null;
    const key = period === null ? id : `${id}:${period}`;
    const count = Math.min(goal, progress(contexts[group]));
    const issued = state.xp[`${player.address}:${key}`];
    return { id, key, title, description, group, xp, goal, href, count: issued ? goal : count,
      reset: period === null ? null : period + (group === "Daily" ? dayMs : 7 * dayMs),
      status: issued ? "Claimed" as const : count >= goal && (qualifies?.(contexts[group]) ?? true) ? "Claimable" as const : "In progress" as const };
  });
}

export function claimQuest(state: ForecastState, player: Player, key: string, now: number) {
  const quest = playerQuests(state, player, now).find((row) => row.key === key);
  if (!quest) throw new ForecastError("This quest is no longer active. Refresh the Quest Center.", 409);
  if (quest.status === "In progress") throw new ForecastError("Complete the quest requirement first.", 409);
  if (quest.status === "Claimable") {
    award(state, player.address, `${player.address}:${quest.key}`, quest.xp,
      quest.id === "tutorial" ? "Field guide completed" : quest.id === "first-call" ? "First correct call quest" : quest.title, now);
  }
  return { claimed: quest.id };
}
