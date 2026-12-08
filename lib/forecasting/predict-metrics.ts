import "server-only";

import type { Call, ForecastState, PredictReceipt, PredictTrade } from "./model";

export function predictMetrics(state: ForecastState, activeMarkets: number | null, observedAt: number) {
  const receipts = Object.values(state.onchain).sort((a, b) => b.time - a.time || b.slot - a.slot);
  const trades = receipts.filter((item): item is PredictReceipt & { details: PredictTrade } => item.details?.kind === "swap");
  const older = receipts.filter((item) => !item.details);
  const claims = receipts.filter((item) => item.details?.kind === "claim");
  const wallets = new Map<string, number>();
  for (const item of trades) wallets.set(item.wallet, (wallets.get(item.wallet) ?? 0) + 1);
  const calls = Object.values(state.calls).filter((call) => call.asset === "predict");
  const rounds = Object.values(state.duels).filter((duel) => duel.start && duel.end && !duel.cancelled && duel.opponent);
  function competed(call: Call) {
    return rounds.some((duel) => duel.start! <= call.placedAt && duel.end! >= call.settlesAt
      && (duel.creator === call.player || duel.opponent === call.player)
      && (!duel.scoredThrough || duel.scoredThrough >= call.settlesAt)
      && (!duel.completedAt || Boolean(call.verifiedAt && call.verifiedAt <= duel.completedAt)));
  }
  return {
    network: "devnet" as const, currency: "mUSDC" as const, decimals: 6, observedAt,
    from: receipts.at(-1)?.time ?? null, activeMarkets,
    traders: wallets.size, trades: trades.length, unenrichedLegacyTrades: older.length,
    repeatTraders: [...wallets.values()].filter((count) => count > 1).length,
    collateralVolume: trades.reduce((sum, item) => sum + BigInt(item.details.collateral), 0n).toString(),
    feesPaid: trades.reduce((sum, item) => sum + BigInt(item.details.fees), 0n).toString(),
    outcomeTokens: trades.reduce((sum, item) => sum + BigInt(item.details.outcome), 0n).toString(),
    resolved: calls.filter((call) => Boolean(call.result)).length, claims: claims.length,
    duelParticipants: new Set(calls.filter(competed).map((call) => call.player)).size,
    transactionSuccessRate: null,
    receipts: receipts.slice(0, 30),
  };
}
