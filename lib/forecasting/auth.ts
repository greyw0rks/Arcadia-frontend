import "server-only";

import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import { ForecastError, transact } from "./store";
import type { ForecastState } from "./model";
import type { NextRequest } from "next/server";

export const sessionCookie = "arcadia_session";
const sessionTtl = 30 * 24 * 60 * 60 * 1000;
const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function addressBytes(address: string) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return null;
  let number = 0n;
  for (const char of address) number = number * 58n + BigInt(alphabet.indexOf(char));
  const bytes: number[] = [];
  while (number > 0n) {
    bytes.unshift(Number(number & 255n));
    number >>= 8n;
  }
  const zeroes = address.match(/^1*/)?.[0].length ?? 0;
  if (zeroes + bytes.length !== 32) return null;
  return Buffer.from([...new Array<number>(zeroes).fill(0), ...bytes]);
}

export function digest(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}

export function sessionKey(request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  return token && /^[a-f0-9]{64}$/.test(token) ? digest(token) : null;
}

export function currentPlayer(state: ForecastState, key: string | null) {
  const session = key ? state.sessions[key] : undefined;
  return session && session.expires > Date.now() ? state.players[session.player] : undefined;
}

export async function getChallenge(address: string, wallet: string, origin: string) {
  if (!addressBytes(address) || !["Phantom", "Solflare"].includes(wallet)) throw new ForecastError("Choose a supported wallet.");
  const now = Date.now();
  const expires = now + 5 * 60_000;
  const nonce = randomBytes(18).toString("hex");
  const domain = new URL(origin).host;
  const message = `${domain} wants you to sign in with your Solana account:\n${address}\n\nSign in to Arcadia Forecasting. This message authorizes no transaction.\n\nURI: ${origin}\nVersion: 1\nNonce: ${nonce}\nIssued At: ${new Date(now).toISOString()}\nExpiration Time: ${new Date(expires).toISOString()}`;
  await transact((state) => {
    for (const [key, challenge] of Object.entries(state.challenges)) {
      if (challenge.expires <= now) delete state.challenges[key];
    }
    if (Object.keys(state.challenges).length >= 2000) throw new ForecastError("Sign-in is busy. Try again shortly.", 429);
    if (Object.values(state.challenges).filter((challenge) => challenge.address === address).length >= 4) throw new ForecastError("Too many sign-in requests for this wallet.", 429);
    state.challenges[nonce] = { address, expires, message, wallet };
  });
  return { nonce, message };
}

export async function verifySignature(nonce: string, signature: string, origin: string) {
  if (!/^[a-f0-9]{36}$/.test(nonce) || !/^[a-f0-9]{128}$/i.test(signature)) throw new ForecastError("Invalid sign-in proof.", 401);
  return transact((state) => {
    const challenge = state.challenges[nonce];
    const raw = challenge && addressBytes(challenge.address);
    const now = Date.now();
    if (!challenge || !raw || challenge.expires <= now || !challenge.message.includes(`\nURI: ${origin}\n`)) {
      throw new ForecastError("Sign-in challenge expired. Start again.", 401);
    }
    const key = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw]), format: "der", type: "spki" });
    if (!verify(null, Buffer.from(challenge.message), key, Buffer.from(signature, "hex"))) throw new ForecastError("The wallet signature could not be verified.", 401);
    delete state.challenges[nonce];

    const player = state.players[challenge.address] ?? {
      address: challenge.address, username: "", bio: "", createdAt: now, rating: 1000, matches: 0, wallet: challenge.wallet,
    };
    player.wallet = challenge.wallet;
    state.players[challenge.address] = player;
    const token = randomBytes(32).toString("hex");
    state.sessions[digest(token)] = { player: player.address, createdAt: now, expires: now + sessionTtl };
    return { token, player, sessionTtl };
  });
}
