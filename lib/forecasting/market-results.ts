import "server-only";

import type { Call, EventEvidence, Evidence, ForecastState, PredictEvidence, Result } from "./model";

export function award(state: ForecastState, player: string, key: string, amount: number, reason: string, time = Date.now()) {
  state.xp[key] ??= { id: key, player, amount, reason, time };
}

export function notify(state: ForecastState, player: string, id: string, text: string) {
  state.alerts[id] ??= { id, player, text, time: Date.now() };
}

export function applyResult(state: ForecastState, call: Call, result: Result, evidence: Evidence | EventEvidence | PredictEvidence | undefined, now: number) {
  if (call.result) return;
  call.result = result;
  call.verifiedAt = now;
  call.evidence = evidence;
  if (call.result === call.side) award(state, call.player, `${call.id}:resolved`, 25, "Correct call", call.settlesAt);
  if (call.result === "Void") award(state, call.player, `${call.id}:voided`, -5, "Void call adjustment", call.settlesAt);
  const market = call.eventId ? state.eventMarkets[call.eventId] : undefined;
  const label = market?.outcomes.find((outcome) => outcome.id === result)?.label ?? result;
  notify(state, call.player, `${call.id}:alert`, `${market?.title ?? (call.asset === "predict" ? "PREDICT market" : call.asset.toUpperCase())} resolved ${label}`);
}
