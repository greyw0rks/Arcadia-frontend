import type { PredictReceipt } from "./model";

export function predictCashFlow(receipts: PredictReceipt[], market: string, wallet: string) {
  let spent = 0n;
  let sales = 0n;
  let redemptions = 0n;
  for (const { market: id, wallet: owner, details } of receipts) {
    if (id !== market || owner !== wallet || !details) continue;
    if (details.kind === "claim") redemptions += BigInt(details.payout);
    else if (details.direction === "usdcToYes" || details.direction === "usdcToNo") spent += BigInt(details.collateral);
    else sales += BigInt(details.collateral);
  }
  return { spent, sales, redemptions, net: sales + redemptions - spent };
}

export function formatTestUsdc(amount: bigint) {
  const value = amount < 0n ? -amount : amount;
  const fraction = (value % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "").padEnd(2, "0");
  return (amount < 0n ? "−" : "") + (value / 1_000_000n).toLocaleString("en-US") + "." + fraction;
}
