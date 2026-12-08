import "server-only";

import { utils } from "@anchor-lang/core";
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { CU, decodeName, deriveMarketVault, PmAmmClient, randomU48 } from "@pm-amm/sdk";
import type { ParsedTransactionWithMeta } from "@solana/web3.js";
import { assets, minute } from "./model";
import { readFeed } from "./feed";
import type { Call, PredictEvidence, PredictReceipt, PredictTrade } from "./model";
import type { MarketAccount, SwapDirection } from "@pm-amm/sdk";
import { ASSOCIATED_TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { currentPlayer } from "./auth";
import { marketState, minOutput, quoteSwap } from "./pm-amm-quote";
import { ForecastError, transact } from "./store";

const program = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const mint = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const rpcEndpoint = process.env.ARCADIA_DEVNET_RPC || "https://api.devnet.solana.com";
const connection = new Connection(rpcEndpoint, { commitment: "confirmed", disableRetryOnRateLimit: true });
const finalizedClient = PmAmmClient.readOnly(new Connection(rpcEndpoint, { commitment: "finalized", disableRetryOnRateLimit: true }), program, mint);
const client = PmAmmClient.readOnly(connection, program, mint);
let verifiedNetwork: Promise<void> | undefined;
function ensureDevnet() {
  verifiedNetwork ??= connection.getGenesisHash().then((hash) => {
    if (hash !== "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG") throw new ForecastError("PREDICT RPC must connect to Solana devnet.", 503);
  }).catch((error) => {
    verifiedNetwork = undefined;
    throw error;
  });
  return verifiedNetwork;
}
// Discriminator for the PREDICT PM-AMM swap instruction.
const swapDiscriminator = Buffer.from([248, 198, 158, 145, 225, 117, 135, 200]);
const claimDiscriminator = Buffer.from([161, 215, 24, 59, 14, 236, 242, 221]);
const directions = ["usdcToYes", "usdcToNo", "yesToUsdc", "noToUsdc"] as const;

let managedSigner: Keypair | undefined;

function settlementSigner() {
  const secret = process.env.ARCADIA_PREDICT_SETTLEMENT_KEY;
  if (!secret) return undefined;
  if (managedSigner) return managedSigner;
  try {
    const bytes: unknown = JSON.parse(secret);
    if (!Array.isArray(bytes) || bytes.length !== 64 || !bytes.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)) throw new Error();
    managedSigner = Keypair.fromSecretKey(Uint8Array.from(bytes));
    return managedSigner;
  } catch {
    throw new ForecastError("The devnet settlement signer is misconfigured.", 503);
  }
}

function publicKey(address: string) {
  try { return new PublicKey(address); } catch { throw new ForecastError("Invalid Solana account address."); }
}

const cryptoQuestion = /^([A-Z]{3,4})\/USD > (\d{1,8}(?:\.\d{1,8})?) at (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z) Kraken$/;

function cryptoRule(name: string, end: number) {
  const match = cryptoQuestion.exec(name);
  const asset = assets.find(({ id }) => id.toUpperCase() === match?.[1]);
  if (!match || !asset || Number(match[2]) <= 0 || Date.parse(match[3]) !== end) return null;
  return { asset: asset.id, strike: Number(match[2]) };
}

function view(market: PublicKey, account: MarketAccount) {
  const current = marketState(account);
  const name = decodeName(account.name) || "Outcome market";
  const end = account.endTs.toNumber() * 1000;
  const rule = cryptoRule(name, end);
  return { id: market.toBase58(), name, end, authority: account.authority.toBase58(), cryptoRule: rule,
    automaticSettlement: Boolean(rule && settlementSigner()?.publicKey.equals(account.authority)), ...current };
}

async function accountFor(address: string) {
  await ensureDevnet();
  const market = publicKey(address);
  const account = await client.fetchMarket(market);
  if (!account || !account.collateralMint.equals(mint)) throw new ForecastError("This devnet test-collateral market was not found.", 404);
  return { market, account };
}

export async function getOutcomeMarkets(assetId?: string) {
  const asset = assets.find(({ id }) => id === assetId);
  if (assetId && !asset) throw new ForecastError("Unsupported crypto asset.", 404);
  await ensureDevnet();
  const configured = process.env.ARCADIA_PM_AMM_MARKETS?.split(",").map((entry) => entry.trim()).filter(Boolean);
  const discovered = configured?.length
    ? await Promise.all(configured.map((address) => accountFor(address)))
    : (await client.fetchAllMarkets()).filter(({ account }) => account.collateralMint.equals(mint)).map(({ publicKey: market, account }) => ({ market, account }));
  const states = discovered.map(({ market, account }) => view(market, account));
  const managedFirst = (market: ReturnType<typeof view>) =>
    Number(market.automaticSettlement && !market.expired && !market.resolved && market.lEff > 0);
  const byManaged = (a: ReturnType<typeof view>, b: ReturnType<typeof view>) => managedFirst(b) - managedFirst(a);
  if (!asset) return states.sort((a, b) => byManaged(a, b) || b.end - a.end).slice(0, 60);
  return states.filter(({ name }) => {
    // PYTH also names an oracle. Require an explicit token or trading pair.
    if (asset.id === "pyth") return /\b(?:PYTH\s*\/\s*USD|Pyth Network)\b/i.test(name);
    const words = " " + name.toLowerCase().split(/[^a-z0-9]+/).join(" ") + " ";
    return words.includes(" " + asset.id + " ") || words.includes(" " + asset.name.toLowerCase() + " ");
  }).sort((a, b) => byManaged(a, b) || Number(a.resolved || a.expired) - Number(b.resolved || b.expired)
    || (a.resolved || a.expired ? b.end - a.end : a.end - b.end)).slice(0, 60);
}

export async function getOutcomeMarket(address: string) {
  const { market, account } = await accountFor(address);
  return view(market, account);
}
export async function getPosition(marketId: string, owner: string) {
  const { market, account } = await accountFor(marketId);
  const address = publicKey(owner);
  const users = [mint, account.yesMint, account.noMint].map((token) => getAssociatedTokenAddressSync(token, address));
  const vault = deriveMarketVault(program, market);
  const accounts = await connection.getMultipleParsedAccounts([...users, vault]);
  const quantities = accounts.value.map((item) => {
    const data = item?.data;
    if (!data || !("parsed" in data)) return 0;
    return Number(data.parsed.info.tokenAmount.uiAmountString) || 0;
  });
  return { ...view(market, account), usdc: quantities[0], yes: quantities[1], no: quantities[2], vaultCollateral: quantities[3] };
}

async function krakenOutcome(rule: NonNullable<ReturnType<typeof cryptoRule>>, end: number) {
  const feed = await readFeed(rule.asset).catch(() => null);
  const candle = feed?.candles.find(({ time }) => time === end - minute);
  if (!candle) return null;
  return candle.close > rule.strike ? "yes" as const : "no" as const;
}

async function submitManaged(transaction: Transaction, signer: Keypair) {
  const block = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = signer.publicKey;
  transaction.recentBlockhash = block.blockhash;
  transaction.sign(signer);
  const signature = await connection.sendRawTransaction(transaction.serialize(), { maxRetries: 2, preflightCommitment: "confirmed" });
  const { value } = await connection.confirmTransaction({ ...block, signature }, "confirmed");
  if (value.err) throw new ForecastError("The devnet transaction did not succeed.", 503);
  return signature;
}

const settlementRuns = new Map<string, Promise<"settled" | "pending" | "skipped">>();

async function resolveManaged(market: PublicKey, account: MarketAccount, signer: Keypair) {
  const end = account.endTs.toNumber() * 1000;
  const rule = cryptoRule(decodeName(account.name), end);
  if (account.resolved || end > Date.now() || !rule || !account.authority.equals(signer.publicKey)
    || !account.collateralMint.equals(mint)) return "skipped" as const;
  const side = await krakenOutcome(rule, end);
  if (!side) return "pending" as const;
  try {
    const transaction = new Transaction().add(await client.ix.resolveMarket({ signer: signer.publicKey, market, side }));
    await submitManaged(transaction, signer);
  } catch (error) {
    if ((await client.fetchMarket(market))?.resolved) return "skipped" as const;
    throw error;
  }
  return "settled" as const;
}

function runManagedSettlement(market: PublicKey, account: MarketAccount, signer: Keypair) {
  const id = market.toBase58();
  const running = settlementRuns.get(id);
  if (running) return running;
  const run = resolveManaged(market, account, signer).finally(() => settlementRuns.delete(id));
  settlementRuns.set(id, run);
  return run;
}

export async function settleManagedCryptoMarkets(marketId?: string) {
  const signer = settlementSigner();
  if (!signer) return { enabled: false, settled: 0, pending: 0, failed: 0 };
  await ensureDevnet();
  const markets = marketId ? [await accountFor(marketId)]
    : (await client.fetchAllMarkets()).map(({ publicKey: market, account }) => ({ market, account }));
  const now = Date.now();
  const due = markets.filter(({ account }) => {
    const end = account.endTs.toNumber() * 1000;
    return !account.resolved && end <= now && account.authority.equals(signer.publicKey)
      && account.collateralMint.equals(mint) && cryptoRule(decodeName(account.name), end);
  }).sort((a, b) => b.account.endTs.toNumber() - a.account.endTs.toNumber());
  const results = await Promise.allSettled(due.slice(0, 12).map(({ market, account }) => runManagedSettlement(market, account, signer)));
  return { enabled: true, settled: results.filter((item) => item.status === "fulfilled" && item.value === "settled").length,
    pending: Math.max(0, due.length - results.length) + results.filter((item) => item.status === "fulfilled" && item.value === "pending").length,
    failed: results.filter((item) => item.status === "rejected").length };
}

function selectDirection(value: unknown): SwapDirection {
  const direction = directions.find((entry) => entry === value);
  if (!direction) throw new ForecastError("Choose a buy or sell direction.");
  return direction;
}

function tokenDelta(tx: ParsedTransactionWithMeta, address: PublicKey, tokenMint: PublicKey) {
  const index = tx.transaction.message.accountKeys.findIndex((key) => key.pubkey.equals(address));
  const byMint = ({ accountIndex, mint: address }: { accountIndex: number; mint: string }) => accountIndex === index && address === tokenMint.toBase58();
  const pre = tx.meta?.preTokenBalances?.find(byMint);
  const post = tx.meta?.postTokenBalances?.find(byMint);
  return BigInt(post?.uiTokenAmount.amount ?? 0) - BigInt(pre?.uiTokenAmount.amount ?? 0);
}

function swapFees(tx: ParsedTransactionWithMeta, index: number, recipients: PublicKey[]) {
  const enabled = new Set(recipients.map((key) => key.toBase58()));
  const inner = tx.meta?.innerInstructions?.find((entry) => entry.index === index);
  return (inner?.instructions ?? []).reduce((total, instruction) => {
    if (!("parsed" in instruction) || instruction.program !== "spl-token") return total;
    const item = instruction.parsed;
    const amount = item?.info?.tokenAmount?.amount ?? item?.info?.amount;
    return (item?.type === "transfer" || item?.type === "transferChecked") && enabled.has(item.info?.destination)
      && typeof amount === "string" && /^\d+$/.test(amount) ? total + BigInt(amount) : total;
  }, 0n);
}

async function verifyActivity(action: "verify" | "verify-claim", raw: unknown, wallet: string, address: string) {
  const signature = String(raw ?? "");
  if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(signature)) throw new ForecastError("Enter a Solana transaction signature.");
  const { market, account } = await accountFor(address);
  const signer = publicKey(wallet);
  const tx = await connection.getParsedTransaction(signature, { commitment: "finalized", maxSupportedTransactionVersion: 0 });
  if (!tx) throw new ForecastError("Solana is still finalizing this transaction. Try verification again shortly.", 409);
  const claim = action === "verify-claim";
  const discriminator = claim ? claimDiscriminator : swapDiscriminator;
  const programInstructions = tx.transaction.message.instructions.flatMap((ix, index) =>
    ix.programId.equals(program) && "data" in ix ? [{ ix, index, data: Buffer.from(utils.bytes.bs58.decode(ix.data)) }] : [],
  );
  const [matched] = programInstructions;
  if (!tx.meta || tx.meta.err || tx.blockTime === null || tx.blockTime === undefined
    || !tx.transaction.message.accountKeys.some((key) => key.signer && key.pubkey.equals(signer))
    || tx.transaction.message.instructions.some(({ programId }) =>
      !programId.equals(program) && !programId.equals(ComputeBudgetProgram.programId) && !programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID))
    || programInstructions.length !== 1 || !matched.data.subarray(0, 8).equals(discriminator)
    || !matched.ix.accounts[0]?.equals(signer) || !matched.ix.accounts[1]?.equals(market) || !matched.ix.accounts[2]?.equals(mint)
    || !matched.ix.accounts[3]?.equals(account.yesMint) || !matched.ix.accounts[4]?.equals(account.noMint)) {
    throw new ForecastError("The signature does not verify this PREDICT action by this wallet in this market.", 422);
  }
  const collateralAta = getAssociatedTokenAddressSync(mint, signer);
  const collateral = tokenDelta(tx, collateralAta, mint);
  let details: NonNullable<PredictReceipt["details"]>;
  if (claim) {
    const winnerMint = account.winningSide === 1 ? account.yesMint : account.noMint;
    const winnerAta = getAssociatedTokenAddressSync(winnerMint, signer);
    if (!matched.ix.accounts[8]?.equals(collateralAta) || collateral <= 0n || !account.resolved
      || ![1, 2].includes(account.winningSide) || tokenDelta(tx, winnerAta, winnerMint) !== -collateral) {
      throw new ForecastError("The transaction did not redeem winning tokens for matching collateral.", 422);
    }
    details = { kind: "claim", payout: collateral.toString() };
  } else {
    const direction = directions[matched.data[8]] as PredictTrade["direction"] | undefined;
    if (!direction || matched.data.length !== 25 || !matched.ix.accounts[6]?.equals(collateralAta)) throw new ForecastError("This swap is outside Arcadia’s supported directions.", 422);
    const buy = direction === "usdcToYes" || direction === "usdcToNo";
    const isYes = direction === "usdcToYes" || direction === "yesToUsdc";
    const outcomeMint = isYes ? account.yesMint : account.noMint;
    const outcomeAta = getAssociatedTokenAddressSync(outcomeMint, signer);
    const outcome = tokenDelta(tx, outcomeAta, outcomeMint);
    const input = matched.data.readBigUInt64LE(9);
    // PREDICT waives the creator share when the trader is also the market creator.
    const creatorKeepsShare = account.authority.equals(signer) && matched.ix.accounts[10]?.equals(program);
    const creatorShare = creatorKeepsShare ? (input * 200n / 10_000n) / 2n : 0n;
    if (!matched.ix.accounts[isYes ? 7 : 8]?.equals(outcomeAta)
      || (buy ? collateral !== -(input - creatorShare) || outcome <= 0n : outcome !== -input || collateral <= 0n)) {
      throw new ForecastError("Wallet token balances do not match the signed swap.", 422);
    }
    if (!tx.meta.innerInstructions) throw new ForecastError("Solana did not return the inner transfers needed to index these fees.", 503);
    const fees = swapFees(tx, matched.index, matched.ix.accounts.slice(9, 11).filter((key) => !key.equals(program) && !key.equals(collateralAta)));
    details = { kind: "swap", direction, collateral: (buy ? -collateral : collateral).toString(),
      outcome: (buy ? outcome : -outcome).toString(), fees: fees.toString() };
  }
  const receipt: PredictReceipt = { signature, wallet, market: market.toBase58(), slot: tx.slot, time: tx.blockTime * 1000, details };
  return { receipt, marketEnd: account.endTs.toNumber() * 1000, resolved: account.resolved };
}

export async function resolvePredictCalls(calls: Call[], now: number) {
  const grouped = new Map<string, Call[]>();
  for (const call of calls) {
    const matching = grouped.get(call.market) ?? [];
    matching.push(call);
    grouped.set(call.market, matching);
  }
  const outcomes = await Promise.all([...grouped.entries()].slice(0, 12).map(async ([market, positions]) => {
    const verified = await settlementAccount(market);
    if (!verified) return [];
    return positions.flatMap((call) => {
      if (verified.end !== call.settlesAt) return [];
      const evidence: PredictEvidence = { provider: "PREDICT", url: `https://solscan.io/account/${market}?cluster=devnet`,
        signature: call.id, observedAt: now };
      return [{ id: call.id, result: verified.result, evidence }];
    });
  }));
  return outcomes.flat();
}

const lastSettlementReads = new Map<string, { until: number; result: ReturnType<typeof readSettlement> }>();
async function readSettlement(market: string) {
  try {
    await ensureDevnet();
    const account = await finalizedClient.fetchMarket(publicKey(market));
    if (!account || !account.collateralMint.equals(mint)) return null;
    const result = account.winningSide === 1 ? "Yes" as const : account.winningSide === 2 ? "No" as const : null;
    return account.resolved && result ? { result, end: account.endTs.toNumber() * 1000 } : null;
  } catch {
    return null;
  }
}
function settlementAccount(market: string) {
  const now = Date.now();
  for (const [id, entry] of lastSettlementReads) if (entry.until <= now) lastSettlementReads.delete(id);
  const previous = lastSettlementReads.get(market);
  if (previous) return previous.result;
  const result = readSettlement(market);
  lastSettlementReads.set(market, { until: now + 12_000, result });
  return result;
}

export async function pmAmmAction(action: string, input: Record<string, unknown>, key: string | null) {
  const player = await transact((state) => currentPlayer(state, key), false);
  if (!player) throw new ForecastError("Sign in with a Solana wallet to continue.", 401);
  await ensureDevnet();
  const signer = publicKey(player.address);
  const address = String(input.market ?? "");
  if (action === "verify" || action === "verify-claim") {
    const signature = String(input.signature ?? "");
    const existing = await transact((state) => state.onchain[signature], false);
    if (existing?.details && existing.wallet === player.address && existing.market === address
      && existing.details.kind === (action === "verify" ? "swap" : "claim")) return existing;
    const { receipt, marketEnd, resolved } = await verifyActivity(action, signature, player.address, address);
    return transact((state) => {
      const detail = receipt.details;
      const eligibleBuy = detail?.kind === "swap" && (detail.direction === "usdcToYes" || detail.direction === "usdcToNo");
      const marketCallExists = Object.values(state.calls).some((call) =>
        call.asset === "predict" && call.player === player.address && call.market === address,
      );
      // Only finalized purchases verified while the market is open can enter competition.
      if (!state.onchain[receipt.signature] && eligibleBuy && !resolved && Date.now() < marketEnd && receipt.time < marketEnd && !marketCallExists) {
        state.calls[receipt.signature] = { id: receipt.signature, player: player.address, market: address, asset: "predict",
          confidence: 65, side: detail.direction === "usdcToYes" ? "Yes" : "No",
          placedAt: receipt.time, startsAt: receipt.time, settlesAt: marketEnd };
      }
      state.onchain[receipt.signature] = receipt;
      return receipt;
    });
  }

  const permitted = process.env.ARCADIA_ADMIN_WALLETS?.split(",").some((entry) => entry.trim() === player.address);
  const transaction = new Transaction();
  let marketId = address;
  function prepareOutcomeAccounts(account: MarketAccount) {
    for (const outcomeMint of [account.yesMint, account.noMint]) {
      transaction.add(createAssociatedTokenAccountIdempotentInstruction(signer, getAssociatedTokenAddressSync(outcomeMint, signer), signer, outcomeMint));
    }
  }
  if (action === "create" || action === "create-crypto") {
    if (!permitted) throw new ForecastError("Market creation requires an authorized wallet.", 403);
    const minutes = Number(input.minutes);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 43200) throw new ForecastError("Use a lifetime of 5–43200 minutes.");
    let end = Date.now() + minutes * minute + (minutes === 5 ? minute : 0);
    let name = String(input.name ?? "").trim();
    if (action === "create-crypto") {
      const asset = assets.find(({ id }) => id === input.asset);
      const strike = String(input.strike ?? "").trim();
      if (!asset || !/^\d{1,8}(?:\.\d{1,8})?$/.test(strike) || Number(strike) <= 0) throw new ForecastError("Select a crypto asset and enter a positive USD strike with up to eight decimal places.");
      end = Math.ceil(end / minute) * minute;
      name = asset.pair + " > " + strike + " at " + new Date(end).toISOString().slice(0, 16) + "Z Kraken";
    }
    if (!name || Buffer.byteLength(name, "utf8") > 64) throw new ForecastError("Use a question of 64 bytes or fewer.");
    const id = randomU48();
    marketId = client.marketPda(id).toBase58();
    const managed = action === "create-crypto" ? settlementSigner() : undefined;
    if (action === "create-crypto" && !managed) throw new ForecastError("Automatic crypto settlement is not configured.", 503);
    transaction.add(ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY }), await client.ix.initializeMarket({
      authority: managed?.publicKey ?? signer, marketId: id, name, endTs: Math.floor(end / 1000), initialPriceBps: 5000, collateralMint: mint,
    }));
    if (managed) return { market: marketId, signature: await submitManaged(transaction, managed) };
  } else {
    const { market, account } = await accountFor(address);
    if (action === "claim") {
      if (!account.resolved || account.winningSide < 1 || account.winningSide > 2) throw new ForecastError("This market has no claimable result.", 409);
      const winnerMint = account.winningSide === 1 ? account.yesMint : account.noMint;
      const winnerAta = getAssociatedTokenAddressSync(winnerMint, signer);
      const { value } = await connection.getParsedAccountInfo(winnerAta);
      const parsed = value?.data;
      const amount = BigInt(parsed && "parsed" in parsed ? parsed.parsed.info.tokenAmount.amount : "0");
      if (amount <= 0n) throw new ForecastError("This wallet has no winning outcome tokens to claim.", 409);
      transaction.add(createAssociatedTokenAccountIdempotentInstruction(signer, getAssociatedTokenAddressSync(mint, signer), signer, mint));
      prepareOutcomeAccounts(account);
      transaction.add(await client.ix.claimWinnings({ signer, market, amount, collateralMint: mint }));
    } else if (action === "settle") {
      const end = account.endTs.toNumber() * 1000;
      const rule = cryptoRule(decodeName(account.name), end);
      if (!account.authority.equals(signer) || (!rule && !permitted)) throw new ForecastError("Only the authorized market resolver can settle.", 403);
      if (account.resolved || end > Date.now()) throw new ForecastError("This market cannot settle yet.");
      let side = input.side;
      if (rule) {
        side = await krakenOutcome(rule, end);
        if (!side) throw new ForecastError("The committed Kraken settlement candle is unavailable.", 409);
      }
      if (side !== "yes" && side !== "no") throw new ForecastError("Choose the winning outcome.");
      transaction.add(await client.ix.resolveMarket({ signer, market, side }));
    } else if (action === "liquidity") {
      const amount = Math.round(Number(input.amount) * 1_000_000);
      if (!Number.isSafeInteger(amount) || amount < 10_000 || amount > 1_000_000_000) throw new ForecastError("Enter between 0.01 and 1000 mUSDC.");
      transaction.add(ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY }));
      prepareOutcomeAccounts(account);
      transaction.add(await client.ix.depositLiquidity({ signer, market, amount, collateralMint: mint }));
    } else if (action === "quote" || action === "swap") {
      const direction = selectDirection(input.direction);
      const amount = Math.round(Number(input.amount) * 1_000_000);
      const bps = Number(input.slippage);
      if (!Number.isSafeInteger(amount) || amount < 10_000 || amount > 1_000_000_000 || !Number.isInteger(bps) || bps < 1 || bps > 500) throw new ForecastError("Enter 0.01–1000 units and 1–500 bps slippage.");
      const current = marketState(account);
      if (current.resolved || current.expired) throw new ForecastError("Trading is closed in this market.", 409);
      if (current.lEff <= 0) throw new ForecastError("Liquidity has not been added to this market.", 409);
      const price = quoteSwap(account, direction, amount);
      const minimum = minOutput(price, bps);
      if (!Number.isSafeInteger(minimum) || minimum <= 0) throw new ForecastError("This market cannot quote the requested order.");
      if (action === "quote") return { out: price.out, fee: price.fee, minimum };
      const approvedMinimum = Number(input.minimum);
      if (!Number.isSafeInteger(approvedMinimum) || approvedMinimum <= 0 || approvedMinimum > price.out) throw new ForecastError("Quote changed. Review a fresh quote before signing.", 409);
      transaction.add(ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY }));
      prepareOutcomeAccounts(account);
      transaction.add(await client.ix.swap({
        signer, market, direction, amountIn: amount, minOutput: approvedMinimum, creatorAuthority: account.authority, collateralMint: mint,
      }));
    } else {
      throw new ForecastError("Unknown PREDICT operation.", 404);
    }
  }
  const block = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = signer;
  transaction.recentBlockhash = block.blockhash;
  return { ...block, market: marketId, data: transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64") };
}
