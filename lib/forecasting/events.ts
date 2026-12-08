import "server-only";

import { randomUUID } from "node:crypto";
import { applyResult, award } from "./market-results";
import { eventCategories } from "./model";
import type { Call, EventMarket, EventOutcome, ForecastState, Player } from "./model";
import { ForecastError } from "./store";

function value(input: Record<string, unknown>, name: string) {
  return typeof input[name] === "string" ? input[name].trim() : "";
}

function httpsUrl(text: string) {
  try {
    const url = new URL(text);
    if (url.protocol === "https:" && !url.username && !url.password && text.length <= 800) return url;
  } catch {}
  throw new ForecastError("Use a public HTTPS source URL.");
}

export function eventView(state: ForecastState, event: EventMarket, now = Date.now()) {
  const calls = Object.values(state.calls).filter((call) => call.eventId === event.id);
  return {
    ...event,
    status: event.result === "Void" ? "Void" : event.result ? "Resolved" : now < event.opensAt ? "Scheduled" : now < event.closesAt ? "Open" : "Awaiting resolution",
    totalCalls: calls.length,
    forecasts: event.outcomes.map((outcome) => ({ ...outcome, calls: calls.filter((call) => call.side === outcome.id).length })),
  };
}

export function eventAction(state: ForecastState, player: Player, action: string, input: Record<string, unknown>, admin: boolean) {
  const now = Date.now();
  if (action === "event-create") {
    if (!admin) throw new ForecastError("An authorized operator must publish event markets.", 403);
    const title = value(input, "title");
    const description = value(input, "description");
    const rules = value(input, "rules");
    const category = eventCategories.find((item) => item === input.category);
    const source = httpsUrl(value(input, "source"));
    const labels = Array.isArray(input.outcomes) ? input.outcomes.map((item) => typeof item === "string" ? item.trim() : "") : [];
    const opensAt = Number(input.opensAt ?? now);
    const closesAt = Number(input.closesAt);
    const settlesAt = Number(input.settlesAt);
    if (title.length < 12 || title.length > 130 || description.length < 15 || description.length > 1600 || rules.length < 20 || rules.length > 2000 || !category
      || labels.length < 2 || labels.length > 8 || labels.some((label) => label.length < 1 || label.length > 64)
      || new Set(labels.map((label) => label.toLowerCase())).size !== labels.length
      || ![opensAt, closesAt, settlesAt].every(Number.isSafeInteger) || opensAt < now - 60_000 || closesAt <= Math.max(opensAt, now) || settlesAt <= closesAt
      || settlesAt > now + 730 * 86_400_000) throw new ForecastError("Provide a clear question, resolution rules, two to eight distinct outcomes and valid entry and resolution dates.");
    if (Object.values(state.eventMarkets).some((event) => event.title.toLowerCase() === title.toLowerCase() && !event.result)) {
      throw new ForecastError("A market for this question is already published.", 409);
    }
    const id = randomUUID();
    const outcomes = labels.map((label, index) => ({ id: `option-${index + 1}` as EventOutcome, label }));
    const event = { id, title, description, category, source: source.href, rules, outcomes, opensAt, closesAt, settlesAt };
    state.eventMarkets[id] = event;
    state.audit.push({ id: randomUUID(), wallet: player.address, action, details: title, time: now });
    return eventView(state, event, now);
  }
  const id = value(input, "id");
  const market = Object.prototype.hasOwnProperty.call(state.eventMarkets, id) ? state.eventMarkets[id] : undefined;
  if (!market) throw new ForecastError("Event market not found.", 404);
  if (action === "event-call") {
    if (market.result || now < market.opensAt || now >= market.closesAt) throw new ForecastError("This market is closed to calls.", 409);
    const side = market.outcomes.find((item) => item.id === input.side)?.id;
    const confidence = input.confidence;
    const minimum = Math.ceil(100 / market.outcomes.length);
    if (!side || typeof confidence !== "number" || !Number.isInteger(confidence) || confidence < minimum || confidence > 99) {
      throw new ForecastError(`Choose an outcome and a confidence from ${minimum} to 99 percent.`);
    }
    const key = `${player.address}:event:${id}`;
    const previous = state.calls[key];
    if (previous) {
      if (previous.side === side && previous.confidence === confidence) return previous;
      throw new ForecastError("You have already made a call on this event.", 409);
    }
    const call: Call = { id: key, player: player.address, market: id, asset: "event", eventId: id, side, confidence, placedAt: now,
      startsAt: market.opensAt, settlesAt: market.settlesAt };
    state.calls[key] = call;
    award(state, player.address, `${key}:entered`, 5, "Eligible call");
    return call;
  }
  if (action === "event-resolve") {
    if (!admin) throw new ForecastError("An authorized operator must settle event markets.", 403);
    const result = input.result === "Void" ? "Void" : market.outcomes.find((item) => item.id === input.result)?.id;
    const url = httpsUrl(value(input, "evidence"));
    const note = value(input, "note");
    const observedAt = Number(input.observedAt);
    if (market.result) {
      if (market.result === result && market.evidence?.url === url.href && market.evidence.note === note && market.evidence.observedAt === observedAt) return eventView(state, market, now);
      throw new ForecastError("This event already has a published resolution.", 409);
    }
    if (!result || note.length < 12 || note.length > 1200 || !Number.isSafeInteger(observedAt) || observedAt > now
      || observedAt < (result === "Void" ? market.opensAt : market.closesAt)
      || (result !== "Void" && (now < market.settlesAt || url.hostname !== new URL(market.source).hostname))) {
      throw new ForecastError("Use the published source and an observation after the cutoff. Explain the result or why the market must be voided.");
    }
    const evidence = { provider: "Event source", url: url.href, note, observedAt } as const;
    market.result = result;
    market.evidence = evidence;
    market.resolvedAt = now;
    for (const call of Object.values(state.calls)) if (call.eventId === id) applyResult(state, call, result, evidence, now);
    state.audit.push({ id: randomUUID(), wallet: player.address, action, details: `${market.title}: ${result}`, time: now });
    return eventView(state, market, now);
  }
  throw new ForecastError("Unknown event action.", 404);
}
