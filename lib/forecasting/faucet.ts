import "server-only";

import { currentPlayer } from "./auth";
import { minute } from "./model";
import { ForecastError, transact } from "./store";

const pmFaucet = "https://pm-amm-devnet.vercel.app/api/faucet";
const cooldown = 60 * minute;
const signaturePattern = /^[1-9A-HJ-NP-Za-km-z]{80,90}$/;

export async function fundDevnetWallet(key: string | null) {
  const now = Date.now();
  const retryAt = now + cooldown;
  const wallet = await transact((state) => {
    const player = currentPlayer(state, key);
    if (!player) throw new ForecastError("Sign in with a Solana wallet to request test mUSDC.", 401);
    for (const [address, until] of Object.entries(state.faucetCooldowns)) {
      if (until <= now) delete state.faucetCooldowns[address];
    }
    const until = state.faucetCooldowns[player.address];
    if (until) throw new ForecastError(`Try the faucet again in ${Math.ceil((until - now) / minute)} minutes.`, 429);
    state.faucetCooldowns[player.address] = retryAt;
    return player.address;
  });

  try {
    const response = await fetch(pmFaucet, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wallet }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(18_000),
    });
    if (response.status === 429) throw new ForecastError("The PREDICT faucet is rate limited. Check your balance and try again later.", 429);
    if (!response.ok) throw new Error();
    const receipt = await response.json();
    if (typeof receipt.signature !== "string" || !signaturePattern.test(receipt.signature)) throw new Error();
    return { signature: receipt.signature, includesSol: Number(receipt.sol) > 0, retryAt };
  } catch (error) {
    if (error instanceof ForecastError) throw error;
    // The sponsor may have submitted a transaction before its response failed.
    await transact((state) => {
      if (state.faucetCooldowns[wallet] === retryAt) state.faucetCooldowns[wallet] = Date.now() + 2 * minute;
    });
    throw new ForecastError("The faucet response could not be confirmed. Check your devnet balance, then try again in two minutes.", 503);
  }
}
