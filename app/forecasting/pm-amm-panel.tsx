"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatTestUsdc, predictCashFlow } from "../../lib/forecasting/predict-cash-flow";
import type { PredictReceipt } from "../../lib/forecasting/model";
import { assets } from "../../lib/forecasting/model";
import type { Transaction } from "@solana/web3.js";
import { request } from "./data";
import type { Player } from "./data";
import styles from "./forecasting.module.css";

type Market = { id: string; name: string; price: number; winner: "yes" | "no" | null; authority: string; automaticSettlement: boolean; cryptoRule: { asset: string; strike: number } | null; end: number; resolved: boolean; expired: boolean; x: number; y: number };
type Position = Market & { usdc: number; yes: number; no: number; vaultCollateral: number };
type Quote = { out: number; fee: number; minimum: number };
type Prepared = { market: string; data: string; blockhash: string; lastValidBlockHeight: number };
type Wallet = { publicKey?: { toString(): string } | null; connect(): Promise<unknown>; signTransaction(tx: Transaction): Promise<Transaction> };
type ActivityReceipt = { market: string; signature: string; kind: "swap" | "claim" };
type FaucetReceipt = { signature: string; includesSol: boolean; retryAt: number };
type Browser = Window & { phantom?: { solana?: Wallet }; solflare?: Wallet };

export function PmAmmPanel({ player, signIn, portfolio, assetFilter, linkedMarket = "", receipts = [], admin }: {
  player?: Player | null;
  signIn: () => void;
  portfolio: boolean;
  assetFilter?: string;
  linkedMarket?: string;
  receipts?: PredictReceipt[];
  admin?: boolean;
}) {
  const queryClient = useQueryClient();
  const asset = assets.find((entry) => entry.id === assetFilter);
  const assetQuery = asset ? "?asset=" + asset.id : "";
  const [market, setMarket] = useState("");
  const [cardLimit, setCardLimit] = useState(6);
  const [op, setOp] = useState("usdcToYes");
  const [amount, setAmount] = useState("1");
  const [liquidity, setLiquidity] = useState("6");
  const [slippage, setSlippage] = useState("100");
  const [quote, setQuote] = useState<{ terms: Quote; order: string; wallet: string }>();
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [faucet, setFaucet] = useState<(FaucetReceipt & { wallet: string })>();
  const [receipt, setReceipt] = useState<ActivityReceipt>();

  const markets = useQuery({ queryKey: ["pm-markets", asset?.id], queryFn: () => request<Market[]>("pm-amm" + assetQuery), retry: 1, staleTime: 20_000, refetchInterval: portfolio ? false : 30_000 });
  const catalog = markets.data ?? [];
  const requestedMarket = market || linkedMarket;
  const linked = useQuery({ queryKey: ["pm-market-detail", requestedMarket], queryFn: () => request<Market>("pm-amm/" + requestedMarket),
    enabled: !portfolio && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(requestedMarket) && !catalog.some(({ id }) => id === requestedMarket), retry: false });
  const held = portfolio && player ? [...new Set(receipts.filter((item) => item.wallet === player.address).map((item) => item.market))] : [];
  const choices = linked.data && !catalog.some((entry) => entry.id === linked.data?.id) ? [linked.data, ...catalog] : catalog;
  const id = portfolio ? held.find((entry) => entry === market) ?? held[0]
    : choices.find((entry) => entry.id === requestedMarket)?.id || linked.data?.id || choices.find((entry) => entry.automaticSettlement && !entry.resolved && !entry.expired && entry.x + entry.y > 0)?.id
    || choices.find((entry) => !entry.resolved && !entry.expired && entry.x + entry.y > 0)?.id || choices[0]?.id;
  const position = useQuery({ queryKey: ["pm-position", id, player?.address], queryFn: () => request<Position>(`pm-amm/${id}/${player?.address}`), enabled: Boolean(id && player), retry: false, refetchInterval: 30_000 });
  const selected = position.data ?? choices.find((entry) => entry.id === id);
  const visibleCards = choices.slice(0, cardLimit);
  if (selected && !visibleCards.some((entry) => entry.id === selected.id)) visibleCards.unshift(selected);
  const cash = id && player ? predictCashFlow(receipts, id, player.address) : undefined;
  const settledCash = position.data?.resolved && position.data.winner && position.data[position.data.winner] === 0;
  const hasCash = cash && (cash.spent > 0n || cash.sales > 0n || cash.redemptions > 0n);
  const args = { market: id, amount: Number(amount), slippage: Number(slippage), direction: op };
  const order = JSON.stringify(args);
  const reviewed = quote && quote.order === order && quote.wallet === player?.address ? quote.terms : undefined;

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
    await Promise.all([position.refetch(), markets.refetch(), queryClient.invalidateQueries({ queryKey: ["forecast-dashboard"] })]);
  }

  async function publishCrypto(input: Record<string, unknown>) {
    await run(async () => {
      const published = await request<{ market: string }>("pm-amm/create-crypto", input);
      setMarket(published.market);
      setNotice("Published on Solana devnet with automatic Kraken settlement.");
      await markets.refetch();
    });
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
      if (indexed) {
        setReceipt(item);
        setMarket(prepared.market);
        setQuote(undefined);
      }
      const status = await connection.confirmTransaction({ signature, blockhash: prepared.blockhash, lastValidBlockHeight: prepared.lastValidBlockHeight }, indexed ? "finalized" : "confirmed");
      if (status.value.err) throw new Error("Solana rejected the transaction.");
      if (indexed) await verify(item);
      else {
        setNotice("Confirmed on Solana devnet.");
        if (operation === "create") setMarket(prepared.market);
        await Promise.all([markets.refetch(), ...(id ? [position.refetch()] : [])]);
      }
    });
  }

  return <>
    <article className={styles.banner}><p className={styles.kicker}>PREDICT PM-AMM · SOLANA DEVNET</p><h2>{portfolio ? "Outcome token positions" : "Trade test outcomes"}</h2><p>Uses test mUSDC on Solana devnet. Review an execution quote, then choose Sign devnet trade to open wallet approval. Your first eligible buy in a market locks your competitive prediction when Arcadia verifies it before the cutoff.</p>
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
    {asset && <div className={styles.split}>
      <p>{asset.name} matches by market title. PREDICT markets have their own questions, outcomes and settlement rules.</p>
      <Link href="/markets/pm-amm">Browse all PREDICT markets ↗</Link>
    </div>}
    {asset && markets.isSuccess && !choices.some((entry) => !entry.resolved && !entry.expired && entry.x + entry.y > 0) &&
      <p className={styles.empty}>No open {asset.name} outcome markets have test mUSDC liquidity right now.</p>}
    {!asset && !portfolio && markets.data?.length === 0 && <p className={styles.empty}>No test-collateral markets were returned.</p>}
    {portfolio && player && held.length === 0 && <p className={styles.empty}>Your verified trades and redemptions will appear here. <Link href="/markets">Browse crypto markets ↗</Link></p>}
    {position.isError && <p className={styles.error}>{position.error.message} <button type="button" onClick={() => void position.refetch()}>Retry position</button></p>}
    {portfolio && held.length > 0 && <label className={styles.field}>Your outcome markets<select value={id} onChange={(event) => setMarket(event.target.value)}>
      {held.map((entry) => <option key={entry} value={entry}>{choices.find((choice) => choice.id === entry)?.name ?? (selected?.id === entry ? selected.name : entry)}</option>)}
    </select></label>}
    {!portfolio && visibleCards.length > 0 && <section className={styles.pmMarketPicker} aria-labelledby="pm-amm-markets">
      <h2 id="pm-amm-markets">Outcome markets</h2>
      <div className={styles.pmMarketGrid}>
        {visibleCards.map((entry) => {
          const item = selected?.id === entry.id ? selected : entry;
          const yes = Math.round(item.price * 100);
          return <button type="button" key={item.id} className={styles.pmMarketCard} aria-pressed={item.id === id}
            aria-controls="pm-amm-order" disabled={pending} onClick={() => { setMarket(item.id); setQuote(undefined); }}>
            <strong>{item.name}</strong>
            <span className={styles.pmMarketStatus}>
              {item.resolved ? "Resolved" : item.expired ? "Awaiting resolution" : item.x + item.y > 0 ? "Open" : "Needs liquidity"}
              {item.automaticSettlement && <span>Automatic settlement</span>}
            </span>
            <span className={styles.pmMarketPrices}><span>Yes <b>{yes}%</b></span><span>No <b>{100 - yes}%</b></span></span>
          </button>;
        })}
      </div>
      {choices.length > cardLimit && <button type="button" onClick={() => setCardLimit((current) => current + 6)}>Show more markets</button>}
    </section>}
    {selected && <article id="pm-amm-order" className={styles.card}>
      <div className={styles.split}><h2>{selected.name}</h2><a href={`https://solscan.io/account/${selected.id}?cluster=devnet`} target="_blank" rel="noreferrer">Market account ↗</a></div>
      <div className={styles.stats}><div><strong>{Math.round(selected.price * 100)}%</strong><small>Implied Yes price</small></div><div><strong>{Math.round((1 - selected.price) * 100)}%</strong><small>Implied No price</small></div><div><strong>{((selected.x + selected.y) / 1e6).toFixed(2)}</strong><small>Curve reserves</small></div></div>
      {position.data && <p>mUSDC {position.data.usdc.toFixed(2)} · Yes {position.data.yes.toFixed(2)} · No {position.data.no.toFixed(2)} · Vault {position.data.vaultCollateral.toFixed(2)} mUSDC</p>}
      {hasCash && <section aria-label="Verified test mUSDC activity">
        <h3>Verified test mUSDC activity</h3>
        <div className={styles.stats}>
          <div><strong>{formatTestUsdc(cash.spent)}</strong><small>Spent buying tokens</small></div>
          <div><strong>{formatTestUsdc(cash.sales)}</strong><small>Received from sales</small></div>
          <div><strong>{formatTestUsdc(cash.redemptions)}</strong><small>Received from redemption</small></div>
          <div><strong>{cash.net > 0n ? "+" : ""}{formatTestUsdc(cash.net)}</strong><small>{settledCash ? "Net test mUSDC after settlement" : "Net test mUSDC cash flow"}</small></div>
        </div>
        <p>Totals use verified wallet debits and credits, including swap fees. They exclude unindexed trades, transfers and devnet SOL network fees.</p>
      </section>}
      {!selected.resolved && <p>{selected.expired ? (selected.automaticSettlement ? "Awaiting automatic settlement" : "Awaiting resolution") : "Trading closes " + new Date(selected.end).toISOString().slice(0, 16).replace("T", " ") + " UTC"}</p>}
      {selected.cryptoRule && <p>Yes pays 1 mUSDC per token if the Kraken one-minute candle closing at the market deadline closes strictly above the strike. Otherwise No pays. {selected.automaticSettlement ? "Arcadia settles automatically after Kraken confirms that candle." : "The market authority signs the result."}</p>}
      {selected.resolved && <p>Winning outcome {selected.winner === "yes" ? "Yes" : selected.winner === "no" ? "No" : "unavailable"}</p>}
      {selected.winner && position.data && position.data[selected.winner] > 0 && <button type="button" disabled={pending} onClick={() => void submit("claim", { market: id })}>Sign redemption for test mUSDC</button>}
      {!portfolio && !selected.resolved && !selected.expired && selected.x + selected.y <= 0 && <p>This market needs test mUSDC liquidity before you can trade.</p>}
      {!portfolio && !selected.resolved && !selected.expired && selected.x + selected.y > 0 && <>
        <div className={styles.formGrid}><label>Order<select value={op} onChange={(event) => { setOp(event.target.value); setQuote(undefined); }}><option value="usdcToYes">Buy Yes</option><option value="usdcToNo">Buy No</option><option value="yesToUsdc">Sell Yes</option><option value="noToUsdc">Sell No</option></select></label>
          <label>Input amount <small>({op.startsWith("usdc") ? "mUSDC" : op === "yesToUsdc" ? "Yes tokens" : "No tokens"})</small><input type="number" min=".01" max="1000" step=".01" value={amount} onChange={(event) => { setAmount(event.target.value); setQuote(undefined); }} /></label>
          <label>Slippage tolerance (bps)<input type="number" min="1" max="500" value={slippage} onChange={(event) => { setSlippage(event.target.value); setQuote(undefined); }} /></label></div>
        <div className={styles.pairs}><button type="button" disabled={pending} onClick={() => player ? void run(async () => { setQuote({ terms: await request<Quote>("pm-amm/quote", args), order, wallet: player.address }); }) : signIn()}>Review quote</button>
          {reviewed && <button type="button" disabled={pending} className={styles.primary} onClick={() => void submit("swap", { ...args, minimum: reviewed.minimum })}>Sign devnet trade</button>}</div>
        {reviewed && <p>Estimated {(reviewed.out / 1e6).toFixed(4)} out · {(reviewed.fee / 1e6).toFixed(4)} mUSDC fee before any creator share retained · {(reviewed.minimum / 1e6).toFixed(4)} minimum after slippage</p>}
      </>}
    </article>}
    {!portfolio && player && (admin || selected?.authority === player.address) && <details className={styles.card}><summary>Market operator tools</summary>
      {admin && asset && <form className={styles.formGrid} onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void publishCrypto({ asset: asset.id, ...Object.fromEntries(form) });
      }}><label>{asset.pair} strike (USD)<input name="strike" type="number" min="0.00000001" step="0.00000001" required /></label>
        <label>Duration (minutes)<input name="minutes" type="number" min="5" max="43200" defaultValue="60" required /></label>
        <button type="submit" disabled={pending}>Publish crypto market</button>
      </form>}
      {admin && !asset && <form className={styles.formGrid} onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void submit("create", Object.fromEntries(form));
      }}><label>Market question<input name="name" maxLength={64} required /></label><label>Duration (minutes)<input name="minutes" type="number" min="5" max="43200" defaultValue="60" required /></label>
        <button type="submit" disabled={pending}>Create devnet market</button></form>}
      {id && selected && !selected.resolved && <div className={styles.pairs}>
        {!selected.expired && <form className={styles.formGrid} onSubmit={(event) => {
          event.preventDefault();
          void submit("liquidity", { market: id, amount: Number(liquidity) });
        }}><label>Liquidity (mUSDC)<input type="number" min=".01" max="1000" step=".01" value={liquidity} onChange={(event) => setLiquidity(event.target.value)} required /></label>
          <button type="submit" disabled={pending}>Sign liquidity deposit</button></form>}
        {selected.expired && !selected.automaticSettlement && selected.authority === player.address && (selected.cryptoRule
          ? <button type="button" disabled={pending} onClick={() => void submit("settle", { market: id })}>Verify Kraken close and sign settlement</button>
          : admin && <><button type="button" disabled={pending} onClick={() => void submit("settle", { market: id, side: "yes" })}>Resolve Yes</button><button type="button" disabled={pending} onClick={() => void submit("settle", { market: id, side: "no" })}>Resolve No</button></>)}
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
