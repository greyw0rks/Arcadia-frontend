import "server-only";

import { randomUUID } from "node:crypto";
import { currentPlayer } from "./auth";
import { eventAction, eventView } from "./events";
import { applyResult, award, notify } from "./market-results";
import { claimQuest, playerQuests } from "./quests";
import { avatars } from "./model";
import { publicGuildStandings, settleTeamBattles, summarizeBattle, teamAction } from "./teams";
import { alignedPriceFeeds, buildMarketId, comparativeBenchmark, feedFresh, priceRuleFor, readFeed, resolveDue, schedule } from "./feed";
import { assets, duelModes, duelScores, durations, grace, marketDurations, minute, rankName, stats } from "./model";
import { asPriceFormat, priceSides } from "./price-formats";
import type { PriceRule } from "./price-formats";
import type { Asset, Call, ForecastState, MarketDuration, Player } from "./model";
import { ForecastError, transact } from "./store";

export function requestString(body: Record<string, unknown>, key: string) {
  return typeof body[key] === "string" ? body[key] : "";
}

export function isAdmin(address?: string) {
  return Boolean(address && process.env.ARCADIA_ADMIN_WALLETS?.split(",").some((entry) => entry.trim() === address));
}

export function tournamentView(state: ForecastState, competition: ForecastState["competitions"][string]) {
  const calls = Object.values(state.calls);
  return {
    ...competition,
    standings: competition.members.map((address) => {
      const player = state.players[address];
      const records = calls.filter((call) => call.player === address && call.placedAt >= competition.startsAt && call.settlesAt <= competition.endsAt);
      const results = stats(records);
      return { address, username: player?.username, xp: results.correct * 25, ...results };
    }).sort((a, b) => b.xp - a.xp || (b.accuracy ?? 0) - (a.accuracy ?? 0)),
  };
}

export function seasonStart(now = Date.now()) {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
}

export function publicProfile(state: ForecastState, player: Player) {
  const calls = Object.values(state.calls).filter((call) => call.player === player.address);
  const events = Object.values(state.xp).filter((event) => event.player === player.address);
  const xp = events.reduce((sum, event) => sum + event.amount, 0);
  const time = new Date();
  const midnight = Date.UTC(time.getUTCFullYear(), time.getUTCMonth(), time.getUTCDate());
  const weekStart = midnight - ((time.getUTCDay() + 6) % 7) * 1440 * minute;
  const counter = (start: number) => events.reduce((sum, event) => sum + (event.time >= start ? event.amount : 0), 0);
  const wins = Object.values(state.duels).filter((duel) => duel.winner === player.address).length;
  const overview = stats(calls);
  return {
    ...player, xp, rank: rankName(player.rating), level: 1 + Math.floor(xp / 100), provisional: player.matches < 3,
    dailyXp: counter(midnight), weeklyXp: counter(weekStart), seasonXp: counter(seasonStart()),
    stats: overview, wins,
    badges: [
      { name: "First Contact", description: "Resolve a correct call", unlocked: overview.correct >= 1 },
      { name: "Market Reader", description: "Resolve 10 correct calls", unlocked: overview.correct >= 10 },
      { name: "Duel Victor", description: "Win an Arena duel", unlocked: wins >= 1 },
    ],
  };
}

export function duelView(state: ForecastState, duel: ForecastState["duels"][string]) {
  const scores = duelScores(duel, Object.values(state.calls)).map(({ value: _value, ...score }) => ({
    ...score, username: score.player ? state.players[score.player]?.username : undefined,
    wallet: score.player ? state.players[score.player]?.wallet : undefined,
  }));
  return { ...duel, scores };
}

export async function advance() {
  const now = Date.now();
  const snapshot = await transact((state) => {
    const unresolved = Object.values(state.calls).filter((call) => call.asset !== "event" && !call.result && call.settlesAt + 5000 <= now);
    const due = unresolved.filter((call) => call.asset !== "predict");
    const predict = unresolved.filter((call) => call.asset === "predict");
    const ending = [...Object.values(state.duels), ...Object.values(state.teamBattles)].some((match) => match.end && match.end <= now && !match.completedAt);
    return { due, predict, ending };
  }, false);
  if (!snapshot.due.length && !snapshot.predict.length && !snapshot.ending) return;
  const [results, onchainResults] = await Promise.all([
    resolveDue(snapshot.due, now),
    snapshot.predict.length
      ? import("./pm-amm").then(({ resolvePredictCalls }) => resolvePredictCalls(snapshot.predict, now)).catch(() => [])
      : [],
  ]);
  if (!results.length && !onchainResults.length && !snapshot.ending) return;
  await transact((state) => {
    for (const result of [...results, ...onchainResults]) {
      const call = state.calls[result.id];
      if (call) applyResult(state, call, result.result, result.evidence, now);
    }
    settleTeamBattles(state, now);

    const calls = Object.values(state.calls);
    for (const duel of Object.values(state.duels)) {
      if (!duel.start || !duel.end || !duel.opponent || duel.completedAt || duel.cancelled) continue;
      const [left, right] = duelScores(duel, calls);
      const earliestTarget = Math.min(left.targetTime ?? Infinity, right.targetTime ?? Infinity);
      const cutoff = Math.min(earliestTarget, duel.end);
      if (now < cutoff) continue;
      const awaiting = calls.some((call) => !call.result && call.placedAt >= duel.start! && call.settlesAt <= cutoff
        && (call.player === duel.creator || call.player === duel.opponent));
      if (awaiting && now < cutoff + grace) continue;
      const scoreDifference = left.value === right.value ? 0 : left.value > right.value ? 1 : -1;
      duel.completedAt = now;
      duel.scoredThrough = cutoff;
      duel.winner = scoreDifference === 0 ? null : scoreDifference > 0 ? duel.creator : duel.opponent;
      if (duel.winner) award(state, duel.winner, `${duel.id}:winner`, 50, "Duel victory");
      if (duel.ranked && left.correct + left.incorrect >= 1 && right.correct + right.incorrect >= 1) {
        const creator = state.players[duel.creator];
        const opponent = state.players[duel.opponent];
        const expected = 1 / (1 + 10 ** ((opponent.rating - creator.rating) / 400));
        const result = scoreDifference === 0 ? 0.5 : scoreDifference > 0 ? 1 : 0;
        const delta = Math.round(32 * (result - expected));
        creator.rating = Math.max(0, creator.rating + delta);
        opponent.rating = Math.max(0, opponent.rating - delta);
        creator.matches += 1;
        opponent.matches += 1;
      }
      for (const player of [duel.creator, duel.opponent]) {
        notify(state, player, `${duel.id}:${player}:finished`, duel.winner ? (duel.winner === player ? "You won an Arena duel" : "An Arena duel ended") : "An Arena duel ended in a draw");
      }
    }
  });
}

export function getDashboard(state: ForecastState, key: string | null) {
  const player = currentPlayer(state, key);
  const address = player?.address;
  const calls = Object.values(state.calls).filter((call) => address && call.player === address).reverse().slice(0, 80);
  const allPlayerCalls = Object.values(state.calls).filter((call) => address && call.player === address);
  const events = Object.values(state.xp).filter((event) => address && event.player === address).reverse().slice(0, 50);
  const currentSession = key ? state.sessions[key] : undefined;
  const sessions = Object.entries(state.sessions).filter(([, session]) => session.player === address && session.expires > Date.now()).map(([id, session]) => ({ id, createdAt: session.createdAt, current: id === key }));
  const alerts = Object.values(state.alerts).filter((alert) => address && alert.player === address).reverse().slice(0, 50);
  const duels = Object.values(state.duels).filter((duel) => !duel.cancelled && (duel.visibility === "public" || (address && (duel.creator === address || duel.opponent === address)))).reverse().slice(0, 100);
  const leaders = Object.values(state.players).filter((entry) => entry.username).map((entry) => publicProfile(state, entry)).sort((a, b) => b.rating - a.rating || b.xp - a.xp).slice(0, 100);
  const metrics = {
    forecasters: Object.keys(state.players).length,
    resolved: Object.values(state.calls).filter((call) => call.result && call.result !== "Void").length,
    verifiedTransactions: Object.values(state.onchain).filter((entry) => entry.details?.kind !== "claim").length,
    completed: Object.values(state.duels).filter((duel) => duel.completedAt && !duel.cancelled).length,
  };
  return {
    admin: isAdmin(address),
    quests: player ? playerQuests(state, player) : [],
    guildStandings: publicGuildStandings(state),
    eventMarkets: Object.values(state.eventMarkets).map((event) => eventView(state, event)).reverse(),
    teamBattles: Object.values(state.teamBattles).filter((battle) => battle.visibility === "public" || (address && battle.squads.some((squad) => squad.players.includes(address)))).map((battle) => summarizeBattle(state, battle)).reverse(),
    me: player ? publicProfile(state, player) : null, calls, events, alerts, sessions, leaders, metrics,
    sessionXp: currentSession ? Object.values(state.xp).filter((event) => event.player === address && event.time >= currentSession.createdAt).reduce((sum, event) => sum + event.amount, 0) : 0,
    duels: duels.map((duel) => duelView(state, duel)), guilds: Object.values(state.guilds), competitions: Object.values(state.competitions).map((competition) => tournamentView(state, competition)),
    onchain: address ? Object.values(state.onchain).filter((tx) => tx.wallet === address).reverse() : [],
    bookmarks: address ? state.bookmarks[address] ?? [] : [], friends: address ? state.friends[address] ?? [] : [],
    categoryStats: assets.map((asset) => ({ asset: asset.id, name: asset.name, ...stats(allPlayerCalls.filter((call) => call.asset === asset.id)) })),
    calibration: [50, 60, 70, 80, 90].map((lower) => {
      const bucket = allPlayerCalls.filter((call) => call.asset !== "predict" && call.confidence >= lower && call.confidence < lower + 10);
      const { accuracy, correct, incorrect } = stats(bucket);
      return { lower, accuracy, count: correct + incorrect };
    }),
  };
}

function requirePlayer(state: ForecastState, key: string | null) {
  const player = currentPlayer(state, key);
  if (!player) throw new ForecastError("Sign in with a Solana wallet to continue.", 401);
  return player;
}

export async function performAction(name: string, body: Record<string, unknown>, key: string | null) {
  const now = Date.now();
  const id = requestString(body, "id");
  let verifiedMarket: { asset: Asset; startsAt: number; duration: MarketDuration; rule: PriceRule } | undefined;
  if (name === "call") {
    await transact((state) => requirePlayer(state, key), false);
    const match = /^([a-z]+)-(\d{13})(?:-(\d+)(?:-([a-z]+))?)?$/.exec(requestString(body, "market"));
    const startsAt = match ? Number(match[2]) : 0;
    const duration = marketDurations.find((size) => size === Number(match?.[3] ?? 1));
    const asset = assets.find((entry) => entry.id === match?.[1])?.id;
    const format = asPriceFormat(match?.[4] ?? "direction");
    if (!asset || !format || !duration || startsAt <= now || startsAt % minute) throw new ForecastError("This round is closed. Refresh the market.", 409);
    const [feed, benchmark] = await Promise.all([
      readFeed(asset, duration).catch(() => null),
      format === "comparative" ? readFeed(comparativeBenchmark(asset), duration).catch(() => null) : null,
    ]);
    if (!feed || !feedFresh(feed, duration, Date.now())) throw new ForecastError("The price feed is stale. Calls are paused for this market.", 503);
    if ((startsAt !== schedule(now, duration, feed) && startsAt !== schedule(now - 15_000, duration, feed)) || buildMarketId(asset, startsAt, duration, format) !== body.market) throw new ForecastError("The market advanced. Refresh the round.", 409);
    if (format === "comparative" && (!benchmark || !alignedPriceFeeds(feed, benchmark, now, duration))) {
      throw new ForecastError("Both Kraken feeds must be current and aligned for relative performance calls.", 503);
    }
    const rule = priceRuleFor(feed, startsAt, duration, format, asset);
    if (!rule) throw new ForecastError("A committed reference for this format is unavailable.", 503);
    if (format !== "direction" && body.publishedRule !== JSON.stringify(rule)) throw new ForecastError("The published rule changed. Refresh the market and review the latest terms.", 409);
    verifiedMarket = { asset, startsAt, duration, rule };
  }

  return transact((state) => {
    const player = requirePlayer(state, key);
    const address = player.address;
    if (name.startsWith("event-")) return eventAction(state, player, name, body, isAdmin(address));
    if (name.startsWith("team-")) return teamAction(state, player, name, body);
    if (name === "profile") {
      const username = requestString(body, "username").trim();
      const bio = requestString(body, "bio").trim();
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(username) || bio.length > 200 || /^(edit|new|settings)$/i.test(username)) throw new ForecastError("Use 3–20 letters, numbers or underscores for your name and up to 200 characters for your bio.");
      if (Object.values(state.players).some((entry) => entry.address !== address && entry.username.toLowerCase() === username.toLowerCase())) throw new ForecastError("That name is taken.", 409);
      if ("avatar" in body) {
        const avatar = (Object.keys(avatars) as (keyof typeof avatars)[]).find((option) => option === body.avatar);
        if (body.avatar !== "" && !avatar) throw new ForecastError("Choose an Arcadia avatar.");
        player.avatar = avatar;
      }
      player.username = username;
      player.bio = bio;
      return publicProfile(state, player);
    }
    if (name === "call" && verifiedMarket) {
      const { asset, startsAt, duration, rule } = verifiedMarket;
      if (state.pausedAssets.includes(asset) || (rule.format === "comparative" && state.pausedAssets.includes(rule.benchmark))) throw new ForecastError("An operator paused new calls for this market.", 503);
      if (startsAt <= Date.now()) throw new ForecastError("This round has closed.", 409);
      const market = buildMarketId(asset, startsAt, duration, rule.format);
      const sides = priceSides(rule.format);
      const side = sides.find((item) => item === body.side);
      const confidence = body.confidence;
      if (!side || typeof confidence !== "number" || !Number.isInteger(confidence) || confidence < 50 || confidence > 99) throw new ForecastError(`Choose ${sides.join(" or ")} and confidence between 50 and 99 percent.`);
      const callId = `${address}:${buildMarketId(asset, startsAt, duration)}`;
      const existing = state.calls[callId];
      if (existing) {
        if (existing.market === market && existing.side === side && existing.confidence === confidence) return existing;
        throw new ForecastError("This wallet already called that asset and duration for the round.", 409);
      }
      const call: Call = { id: callId, player: address, market, asset, side, confidence, priceRule: rule, placedAt: Date.now(), startsAt, duration, settlesAt: startsAt + duration * minute };
      state.calls[callId] = call;
      award(state, address, `${callId}:entered`, 5, "Eligible call");
      return call;
    }
    if (name === "duel-create") {
      const mode = duelModes.find((entry) => entry === body.mode);
      const minutes = durations.find((entry) => entry === body.minutes);
      const visibility = body.visibility;
      const ranked = body.ranked === true;
      const target = Number(body.target);
      if (!mode || !minutes || (visibility !== "public" && visibility !== "invite")
        || (ranked && (mode !== "XP Battle" || minutes !== 30))
        || !Number.isInteger(target) || target < 1 || target > 1000) throw new ForecastError("Invalid duel settings. Ranked duels use 30-minute XP Battle rules.");
      if (Object.values(state.duels).filter((duel) => duel.creator === address && !duel.opponent && !duel.cancelled && now - duel.createdAt < 24 * 60 * minute).length >= 5) throw new ForecastError("You already have five open challenges.", 409);
      const duelId = randomUUID();
      return state.duels[duelId] = { id: duelId, creator: address, mode, minutes, visibility, ranked, target, createdAt: now };
    }
    if (name === "duel-accept" || name === "duel-cancel") {
      const duel = Object.prototype.hasOwnProperty.call(state.duels, id) ? state.duels[id] : undefined;
      if (!duel || duel.cancelled || duel.opponent || now - duel.createdAt >= 24 * 60 * minute) throw new ForecastError("This challenge is closed.", 409);
      if (name === "duel-cancel") {
        if (duel.creator !== address) throw new ForecastError("Only the host can cancel this challenge.", 403);
        duel.cancelled = true;
        return duel;
      }
      if (duel.creator === address) throw new ForecastError("Another wallet must accept your challenge.", 409);
      const busy = Object.values(state.duels).some((entry) => entry.start && entry.end && entry.end > now && !entry.completedAt
        && [entry.creator, entry.opponent].some((participant) => participant === address || participant === duel.creator));
      if (busy) throw new ForecastError("One of the players is already in an active duel.", 409);
      duel.opponent = address;
      duel.start = now;
      duel.end = now + duel.minutes * minute;
      notify(state, duel.creator, `${id}:accepted`, "Another player accepted your Arena duel");
      return duel;
    }
    if (name === "bookmark" || name === "friend") {
      const bookmarks = name === "bookmark";
      const eligible = bookmarks ? assets.some((asset) => asset.id === id) : Object.prototype.hasOwnProperty.call(state.players, id) && id !== address;
      if (!eligible) throw new ForecastError("This item does not exist.", 404);
      const collection = bookmarks ? state.bookmarks : state.friends;
      const entries = collection[address] ?? [];
      collection[address] = entries.includes(id) ? entries.filter((entry) => entry !== id) : [...entries, id];
      return collection[address];
    }
    if (name === "guild-create") {
      const title = requestString(body, "name").trim();
      const description = requestString(body, "description").trim();
      if (title.length < 3 || title.length > 40 || description.length > 180) throw new ForecastError("Enter a guild name of 3–40 characters and a description under 180 characters.");
      if (Object.values(state.guilds).some((guild) => guild.name.toLowerCase() === title.toLowerCase())) throw new ForecastError("That guild name is already in use.", 409);
      const guildId = randomUUID();
      return state.guilds[guildId] = { id: guildId, name: title, description, owner: address, members: [address] };
    }
    if (name === "guild-join" || name === "competition-join") {
      const list = name === "guild-join" ? state.guilds : state.competitions;
      const group = Object.prototype.hasOwnProperty.call(list, id) ? list[id] : undefined;
      if (!group || ("endsAt" in group && (group.startsAt <= now || group.endsAt <= now))) throw new ForecastError("Registration is closed.", 409);
      if (!group.members.includes(address)) group.members.push(address);
      return group;
    }
    if (name === "quest") return claimQuest(state, player, id, now);
    if (name === "notification-read") {
      for (const alert of Object.values(state.alerts)) if (alert.player === address) alert.read = true;
      return { updated: true };
    }
    if (name === "session-revoke") {
      if (!Object.prototype.hasOwnProperty.call(state.sessions, id) || state.sessions[id].player !== address || key === id) throw new ForecastError("That session does not exist.", 404);
      delete state.sessions[id];
      return { revoked: true };
    }
    if (name === "competition-create") {
      if (!isAdmin(address)) throw new ForecastError("This wallet does not have Studio access.", 403);
      const title = requestString(body, "name").trim();
      const kind = body.kind;
      const startsAt = Number(body.startsAt);
      const endsAt = Number(body.endsAt);
      if (title.length < 3 || title.length > 80 || (kind !== "Tournament" && kind !== "League")
        || !Number.isSafeInteger(startsAt) || !Number.isSafeInteger(endsAt) || startsAt <= now || endsAt <= startsAt) throw new ForecastError("Enter the event name, type, and future dates.");
      const competitionId = randomUUID();
      return state.competitions[competitionId] = { id: competitionId, name: title, kind, startsAt, endsAt, owner: address, members: [] };
    }
    if (name === "admin-market" || name === "admin-xp") {
      if (!isAdmin(address)) throw new ForecastError("Administrator access is required.", 403);
      const reason = requestString(body, "reason").trim();
      if (reason.length < 5 || reason.length > 200) throw new ForecastError("Enter an audit reason between 5 and 200 characters.");
      if (name === "admin-market") {
        const asset = assets.find((item) => item.id === id);
        if (!asset || typeof body.pause !== "boolean") throw new ForecastError("Choose a market and pause state.");
        state.pausedAssets = state.pausedAssets.filter((item) => item !== asset.id);
        if (body.pause) state.pausedAssets.push(asset.id);
      } else {
        const amount = Number(body.amount);
        const recipient = Object.prototype.hasOwnProperty.call(state.players, id) ? state.players[id] : undefined;
        if (!recipient || !Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 1000 || publicProfile(state, recipient).xp + amount < 0) throw new ForecastError("Enter an eligible wallet and an adjustment within its XP balance.");
        award(state, id, randomUUID(), amount, reason);
      }
      state.audit.push({ id: randomUUID(), wallet: address, action: name, details: reason, time: now });
      return { updated: true };
    }
    throw new ForecastError("This action does not exist.", 404);
  });
}
