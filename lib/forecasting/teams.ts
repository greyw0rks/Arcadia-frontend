import "server-only";

import { randomUUID } from "node:crypto";
import { award, notify } from "./market-results";
import { durations, grace, minute, stats, teamFormats } from "./model";
import type { Call, ForecastState, Player, TeamBattle, TeamFormat } from "./model";
import { ForecastError } from "./store";

const formats = Object.keys(teamFormats) as TeamFormat[];

function roomCalls(state: ForecastState, battle: TeamBattle, deadline = battle.completedAt) {
  const { start, end } = battle;
  if (start === undefined || end === undefined) return [];
  const players = new Set(battle.squads.flatMap((team) => team.players));
  return Object.values(state.calls).filter((call) => players.has(call.player) && call.placedAt >= start && call.settlesAt <= end
    && (deadline === undefined || (call.result && (call.verifiedAt === undefined || call.verifiedAt <= deadline))));
}

function teamScore(selected: Call[], battle: TeamBattle) {
  return battle.squads.map((squad) => {
    const results = stats(selected.filter((call) => squad.players.includes(call.player)));
    return { ...results, xp: results.correct * 25 };
  });
}

export function summarizeBattle(state: ForecastState, battle: TeamBattle, now = Date.now()) {
  const selected = roomCalls(state, battle);
  const scores = teamScore(selected, battle);
  return {
    ...battle, size: teamFormats[battle.format],
    status: battle.completedAt ? "Completed" : battle.end && battle.end <= now ? "Settling" : battle.start ? "Live" : now - battle.createdAt >= 1440 * minute ? "Expired" : "Recruiting",
    squads: battle.squads.map((squad, index) => ({
      ...squad, ...scores[index],
      lineup: squad.players.map((address) => {
        const player = state.players[address];
        return { address, username: player?.username, wallet: player?.wallet };
      }),
    })),
  };
}

export function publicGuildStandings(state: ForecastState) {
  const rows = new Map(Object.values(state.guilds).map((guild) => [guild.id, {
    id: guild.id, name: guild.name, wins: 0, losses: 0, draws: 0, xp: 0,
  }]));
  for (const battle of Object.values(state.teamBattles)) {
    if (battle.format !== "Guild Wars" || battle.visibility !== "public" || !battle.completedAt || battle.winner === undefined) continue;
    const scores = teamScore(roomCalls(state, battle), battle);
    for (const [index, squad] of battle.squads.entries()) {
      const row = squad.guild ? rows.get(squad.guild) : undefined;
      if (!row) continue;
      row.xp += scores[index].xp;
      if (battle.winner === null) row.draws++;
      else if (battle.winner === index) row.wins++;
      else row.losses++;
    }
  }
  return [...rows.values()].sort((a, b) => b.wins - a.wins || b.xp - a.xp || a.name.localeCompare(b.name));
}

export function settleTeamBattles(state: ForecastState, now: number) {
  for (const battle of Object.values(state.teamBattles)) {
    if (!battle.start || !battle.end || battle.completedAt || battle.end > now) continue;
    const calls = roomCalls(state, battle);
    if (now < battle.end + grace && calls.some((call) => !call.result)) continue;
    const finished = now < battle.end + grace ? now : battle.end + grace;
    const [first, second] = teamScore(roomCalls(state, battle, finished), battle);
    battle.completedAt = finished;
    battle.winner = first.xp === second.xp ? null : first.xp > second.xp ? 0 : 1;
    for (const [index, squad] of battle.squads.entries()) {
      for (const player of squad.players) {
        if (battle.winner === index) award(state, player, `${battle.id}:${player}:winner`, 50, "Team battle victory", now);
        notify(state, player, `${battle.id}:${player}:closed`, battle.winner === null ? "Your team battle ended in a draw" : battle.winner === index ? "Your team won an Arena battle" : "Your team battle ended");
      }
    }
  }
}

function text(input: Record<string, unknown>, key: string) {
  return typeof input[key] === "string" ? input[key].trim() : "";
}

export function teamAction(state: ForecastState, player: Player, action: string, input: Record<string, unknown>) {
  const now = Date.now();
  const address = player.address;
  if (action === "team-create") {
    const title = text(input, "title");
    const format = formats.find((entry) => entry === input.format);
    const visibility = input.visibility;
    const minutes = durations.find((entry) => entry === input.minutes);
    const firstName = text(input, "first");
    const secondName = text(input, "second");
    if (!format || !minutes || (visibility !== "invite" && visibility !== "public") || title.length < 3 || title.length > 80
      || [firstName, secondName].some((name) => name.length < 2 || name.length > 32) || firstName.toLowerCase() === secondName.toLowerCase()) {
      throw new ForecastError("Choose a team format, duration, room name and two distinct team names.");
    }
    let firstGuild: string | undefined;
    let secondGuild: string | undefined;
    if (format === "Guild Wars") {
      const first = Object.values(state.guilds).find((guild) => guild.id === input.firstGuild);
      const second = Object.values(state.guilds).find((guild) => guild.id === input.secondGuild);
      if (!first || !second || first.id === second.id) throw new ForecastError("Select two distinct guilds.");
      if (first.owner !== address) throw new ForecastError("Only the first guild's owner can issue this challenge.", 403);
      firstGuild = first.id;
      secondGuild = second.id;
    }
    if (Object.values(state.teamBattles).filter((entry) => entry.host === address && !entry.start && now - entry.createdAt < 1440 * minute).length >= 5) {
      throw new ForecastError("You already host five recruiting battles.", 409);
    }
    const id = randomUUID();
    const battle: TeamBattle = {
      id, host: address, title, format, visibility, minutes, createdAt: now,
      squads: [{ name: firstName, players: [address], guild: firstGuild }, { name: secondName, players: [], guild: secondGuild }],
    };
    state.teamBattles[id] = battle;
    return summarizeBattle(state, battle, now);
  }
  const id = text(input, "id");
  const battle = Object.prototype.hasOwnProperty.call(state.teamBattles, id) ? state.teamBattles[id] : undefined;
  if (!battle) throw new ForecastError("Team battle not found.", 404);
  if (action === "team-join") {
    const team = input.team;
    if (team !== 0 && team !== 1) throw new ForecastError("Choose a team.");
    if (battle.squads[team].players.includes(address)) return summarizeBattle(state, battle, now);
    if (battle.squads.some((squad) => squad.players.includes(address))) throw new ForecastError("Your wallet is already on the other team.", 409);
    if (battle.start || now - battle.createdAt >= 1440 * minute) throw new ForecastError("This team battle is no longer recruiting.", 409);
    const squad = battle.squads[team];
    if (squad.players.length >= teamFormats[battle.format]) throw new ForecastError("This team is full.", 409);
    if (squad.guild && !state.guilds[squad.guild]?.members.includes(address)) throw new ForecastError("Join the registered guild first.", 403);
    squad.players.push(address);
    if (battle.squads.every((roster) => roster.players.length === teamFormats[battle.format])) {
      if (battle.squads.some((roster) => roster.guild && !roster.players.every((wallet) => state.guilds[roster.guild!]?.members.includes(wallet)))) {
        throw new ForecastError("Every player must still belong to their registered guild.", 409);
      }
      battle.start = now;
      battle.end = now + battle.minutes * minute;
      for (const roster of battle.squads) for (const wallet of roster.players) notify(state, wallet, `${id}:${wallet}:started`, `${battle.title} started`);
    }
    return summarizeBattle(state, battle, now);
  }
  throw new ForecastError("Unknown team action.", 404);
}
