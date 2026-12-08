"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Transaction } from "@solana/web3.js";
import { request } from "./data";
import type { Player } from "./data";
import styles from "./forecasting.module.css";

type Market = { id: string; name: string; price: number; winner: "yes" | "no" | null; end: number; resolved: boolean; expired: boolean; x: number; y: number };
type Position = Market & { usdc: number; yes: number; no: number; vaultCollateral: number };
type Quote = { out: number; fee: number; minimum: number };
type Prepared = { market: string; data: string; blockhash: string; lastValidBlockHeight: number };
type Wallet = { publicKey?: { toString(): string } | null; connect(): Promise<unknown>; signTransaction(tx: Transaction): Promise<Transaction> };
type ActivityReceipt = { market: string; signature: string; kind: "swap" | "claim" };
type FaucetReceipt = { signature: string; includesSol: boolean; retryAt: number };
type Browser = Window & { phantom?: { solana?: Wallet }; solflare?: Wallet };

export function PmAmmPanel({ player, signIn, portfolio }: { player?: Player | null; signIn: () => void; portfolio: boolean }) {
  const linkedMarket = useSearchParams().get("market") ?? "";
  const [market, setMarket] = useState("");
  const [op, setOp] = useState("usdcToYes");
  const [amount, setAmount] = useState("1");
  const [slippage, setSlippage] = useState("100");
  const [quote, setQuote] = useState<Quote>();
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [faucet, setFaucet] = useState<(FaucetReceipt & { wallet: string })>();
  const [receipt, setReceipt] = useState<ActivityReceipt>();

  const markets = useQuery({ queryKey: ["pm-markets"], queryFn: () => request<Market[]>("pm-amm"), retry: 1, staleTime: 20_000 });
  const linked = useQuery({ queryKey: ["pm-market-detail", linkedMarket], queryFn: () => request<Market>(`pm-amm/${linkedMarket}`),
    enabled: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(linkedMarket), retry: false });
  const catalog = markets.data ?? [];
  const choices = linked.data && !catalog.some((entry) => entry.id === linked.data?.id) ? [linked.data, ...catalog] : catalog;
  const id = market || linked.data?.id || choices.find((entry) => !entry.resolved && !entry.expired)?.id || choices[0]?.id;
  const position = useQuery({ queryKey: ["pm-position", id, player?.address], queryFn: () => request<Position>(`pm-amm/${id}/${player?.address}`), enabled: Boolean(id && player), retry: false });
  const selected = position.data ?? choices.find((entry) => entry.id === id);
  const args = { market: id, amount: Number(amount), slippage: Number(slippage), direction: op };

  async function run(task: () => Promise<void>) {
    setPending(true);
    setNotice("");
    try { await task(); } catch (error) {
      setNotice(error instanceof Error ? error.message : "PREDICT could not complete the request.");
    } finally { setPending(false); }
  }

  async function fundWallet() {
    if (!player) { signIn(); return; }
    await run(async () => {
      const funded = await request<FaucetReceipt>("pm-amm/faucet", {});
      setFaucet({ ...funded, wallet: player.address });
      if (id) await position.refetch();
    });
  }

  async function verify(item: ActivityReceipt) {
    await request(item.kind === "claim" ? "pm-amm/verify-claim" : "pm-amm/verify", item);
    setNotice(item.kind === "claim" ? "Redemption finalized and indexed on Solana devnet." : "Swap finalized and indexed on Solana devnet.");
    setQuote(undefined);
    await Promise.all([position.refetch(), markets.refetch()]);
  }

  async function submit(operation: string, input: Record<string, unknown>) {
    if (!player) { signIn(); return; }
    await run(async () => {
      const browser = window as Browser;
      const wallet = player.wallet === "Phantom" ? browser.phantom?.solana : browser.solflare;
      if (!wallet) throw new Error("Enable the wallet associated with this Arcadia session.");
      if (!wallet.publicKey) await wallet.connect();
      if (wallet.publicKey?.toString() !== player.address) throw new Error("Select the same wallet account you used to sign in.");
      const prepared = await request<Prepared>(`pm-amm/${operation}`, input);
      const { Connection, Transaction } = await import("@solana/web3.js");
      const transaction = Transaction.from(Uint8Array.from(atob(prepared.data), (char) => char.charCodeAt(0)));
      const signed = await wallet.signTransaction(transaction);
      const connection = new Connection("https://api.devnet.solana.com", { commitment: "confirmed", disableRetryOnRateLimit: true });
      const signature = await connection.sendRawTransaction(signed.serialize(), { preflightCommitment: "confirmed" });
      const item: ActivityReceipt = { market: prepared.market, signature, kind: operation === "claim" ? "claim" : "swap" };
      const indexed = operation === "swap" || operation === "claim";
      if (indexed) setReceipt(item);
      const status = await connection.confirmTransaction({ signature, blockhash: prepared.blockhash, lastValidBlockHeight: prepared.lastValidBlockHeight }, indexed ? "finalized" : "confirmed");
      if (status.value.err) throw new Error("Solana rejected the transaction.");
      if (indexed) await verify(item);
      else {
        setNotice("Confirmed on Solana devnet.");
        await markets.refetch();
        if (id) await position.refetch();
      }
    });
  }

  return <>
    <article className={styles.banner}><p className={styles.kicker}>PREDICT PM-AMM · SOLANA DEVNET</p><h2>{portfolio ? "Outcome token positions" : "Trade test outcomes"}</h2><p>Uses test mUSDC. Switch your wallet to Solana devnet before signing. Your first eligible buy in a market locks your competitive prediction when Arcadia verifies it before the cutoff.</p>
      <div className={styles.pairs}>
        <button type="button" className={styles.primary} disabled={pending || (faucet?.wallet === player?.address && (faucet?.retryAt ?? 0) > Date.now())} onClick={() => void fundWallet()}>Get test mUSDC</button>
        <Link className={styles.subtleButton} href="/integrations/predict">PREDICT onchain activity ↗</Link>
        <a className={styles.subtleButton} href="https://faucet.solana.com/" target="_blank" rel="noreferrer">Get devnet SOL for fees ↗</a>
      </div>
      {faucet && faucet.wallet === player?.address && <p role="status">
        Faucet transaction submitted. {faucet.includesSol ? "The request also included devnet SOL." : "If your wallet needs SOL for fees, use the Solana faucet above."}{" "}
        <a href={`https://solscan.io/tx/${faucet.signature}?cluster=devnet`} target="_blank" rel="noreferrer">View faucet receipt ↗</a>
        {id && <button type="button" disabled={pending} onClick={() => void position.refetch()}>Refresh balance</button>}
      </p>}
    </article>
    {!player && <button type="button" className={styles.primary} onClick={signIn}>Connect a Solana wallet</button>}
    {markets.isError && <p className={styles.error}>{markets.error.message} <button type="button" onClick={() => void markets.refetch()}>Retry</button></p>}
    {markets.isLoading && <p className={styles.empty}>Reading market accounts from Solana devnet…</p>}
    {markets.data?.length === 0 && <p className={styles.empty}>No test-collateral markets were returned.</p>}
    {choices.length > 0 && <label className={styles.field}>Outcome market<select value={id} onChange={(event) => { setMarket(event.target.value); setQuote(undefined); }}>
      {choices.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.resolved ? "Resolved" : item.expired ? "Awaiting resolution" : "Open"}</option>)}
    </select></label>}
    {selected && <article className={styles.card}>
      <div className={styles.split}><h2>{selected.name}</h2><a href={`https://solscan.io/account/${selected.id}?cluster=devnet`} target="_blank" rel="noreferrer">Market account ↗</a></div>
      <div className={styles.stats}><div><strong>{Math.round(selected.price * 100)}%</strong><small>Implied Yes price</small></div><div><strong>{Math.round((1 - selected.price) * 100)}%</strong><small>Implied No price</small></div><div><strong>{((selected.x + selected.y) / 1e6).toFixed(2)}</strong><small>Curve reserves</small></div></div>
      {position.data && <p>mUSDC {position.data.usdc.toFixed(2)} · Yes {position.data.yes.toFixed(2)} · No {position.data.no.toFixed(2)} · Vault {position.data.vaultCollateral.toFixed(2)} mUSDC</p>}
      {selected.resolved && <p>Outcome: {selected.winner ?? "Unavailable"}</p>}
      {selected.winner && position.data && position.data[selected.winner] > 0 && <button type="button" disabled={pending} onClick={() => void submit("claim", { market: id })}>Claim winning tokens</button>}
      {!portfolio && !selected.resolved && !selected.expired && <>
        <div className={styles.formGrid}><label>Order<select value={op} onChange={(event) => { setOp(event.target.value); setQuote(undefined); }}><option value="usdcToYes">Buy Yes</option><option value="usdcToNo">Buy No</option><option value="yesToUsdc">Sell Yes</option><option value="noToUsdc">Sell No</option></select></label>
          <label>Input amount<input type="number" min=".01" max="1000" step=".01" value={amount} onChange={(event) => { setAmount(event.target.value); setQuote(undefined); }} /></label>
          <label>Slippage tolerance (bps)<input type="number" min="1" max="500" value={slippage} onChange={(event) => { setSlippage(event.target.value); setQuote(undefined); }} /></label></div>
        <div className={styles.pairs}><button type="button" disabled={pending} onClick={() => player ? void run(async () => { setQuote(await request<Quote>("pm-amm/quote", args)); }) : signIn()}>Review quote</button>
          {quote && <button type="button" disabled={pending} className={styles.primary} onClick={() => void submit("swap", { ...args, minimum: quote.minimum })}>Sign test transaction</button>}</div>
        {quote && <p>Estimated {(quote.out / 1e6).toFixed(4)} out · {(quote.fee / 1e6).toFixed(4)} mUSDC fee before any creator share retained · {(quote.minimum / 1e6).toFixed(4)} minimum after slippage</p>}
      </>}
    </article>}
    {!portfolio && player && <details className={styles.card}><summary>Market operator tools</summary>
      <form className={styles.formGrid} onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void submit("create", Object.fromEntries(form));
      }}><label>Market question<input name="name" maxLength={64} required /></label><label>Duration (minutes)<input name="minutes" type="number" min="5" max="43200" defaultValue="60" required /></label>
        <button type="submit" disabled={pending}>Create devnet market</button></form>
      {id && selected && !selected.resolved && <div className={styles.pairs}>
        {!selected.expired && <button type="button" disabled={pending} onClick={() => void submit("liquidity", { market: id, amount: Number(amount) })}>Add {amount} mUSDC liquidity</button>}
        {selected.expired && <><button type="button" disabled={pending} onClick={() => void submit("settle", { market: id, side: "yes" })}>Resolve Yes</button><button type="button" disabled={pending} onClick={() => void submit("settle", { market: id, side: "no" })}>Resolve No</button></>}
      </div>}
    </details>}
    {player && id && <details className={styles.card}><summary>Index an existing devnet transaction</summary>
      <form className={styles.formGrid} onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const item: ActivityReceipt = { market: id, signature: String(form.get("signature") ?? "").trim(), kind: form.get("kind") === "claim" ? "claim" : "swap" };
        setReceipt(item);
        void run(() => verify(item));
      }}>
        <label>Action<select name="kind"><option value="swap">Swap</option><option value="claim">Redemption</option></select></label>
        <label>Transaction signature<input name="signature" required minLength={80} maxLength={90} autoComplete="off" /></label>
        <button type="submit" disabled={pending}>Verify receipt</button>
      </form>
    </details>}
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    {receipt && <div className={styles.pairs}><a href={`https://solscan.io/tx/${receipt.signature}?cluster=devnet`} target="_blank" rel="noreferrer">View transaction ↗</a><button type="button" disabled={pending} onClick={() => void run(() => verify(receipt))}>Verify transaction</button></div>}
  </>;
}
