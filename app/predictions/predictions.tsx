"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties, ReactNode } from "react";
import { getCalls, getServerCalls, isPending, makeCall, markets, resolveCalls, subscribeCalls, XP_PER_LEVEL, XP_PER_WIN } from "./practice";
import type { Choice, Market } from "./practice";
import styles from "./predictions.module.css";

const icons = {
  home: <><path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-6h6v6"/></>,
  chart: <><path d="M3 3v18h18"/><path d="m6 15 5-5 4 3 6-7"/></>,
  activity: <path d="M3 12h4l3-7 4 14 3-7h4"/>,
  arcade: <><rect x="3" y="6" width="18" height="12" rx="5"/><path d="M7 12h4m-2-2v4m6-2h.01m3-2h.01"/></>,
  search: <><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/></>,
  wallet: <><path d="M20 8V5H5a2 2 0 0 0 0 4h16v11H5a2 2 0 0 1-2-2V7"/><path d="M21 13h-5v3h5"/></>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  chevron: <path d="m9 6 6 6-6 6"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  spark: <path d="m12 2 2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7Z"/>,
  up: <path d="M12 19V5m-5 5 5-5 5 5"/>,
  down: <path d="M12 5v14m-5-5 5 5 5-5"/>,
  logo: <><path d="M12 3 3 19h5l4-7 4 7h5Z"/><path d="M10 19h4"/></>,
};

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>;
}

function MarketBadge({ market }: { market: Market }) {
  const glyphs = { sol: "≋", btc: "₿", eth: "♦", gold: "✦" };
  return <span className={styles.marketBadge} style={{ "--market-color": market.color } as CSSProperties} aria-hidden="true">{glyphs[market.id]}</span>;
}

function Chart({ market, large = false }: { market: Market; large?: boolean }) {
  const points = market.series.map((value, index) => `${index * 10},${100 - value}`).join(" ");
  return (
    <svg className={large ? styles.largeChart : styles.chart} viewBox="0 0 120 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 25h120M0 50h120M0 75h120" stroke="currentColor" opacity=".14" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
      <polygon points={`0,100 ${points} 120,100`} fill={market.color} opacity=".11" />
      <polyline points={points} stroke={market.color} fill="none" strokeWidth="1.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Modal({ label, children, onClose }: { label: string; children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => { element.close(); };
  }, []);

  return (
    <dialog ref={dialog} className={styles.dialog} aria-label={label} onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <button type="button" className={styles.close} aria-label="Close dialog" onClick={onClose}><Icon name="close" /></button>
      {children}
    </dialog>
  );
}

type WalletName = "Phantom" | "Solflare";
type WalletProvider = {
  isPhantom?: boolean;
  isSolflare?: boolean;
  publicKey?: { toString(): string } | null;
  connect(): Promise<{ publicKey?: { toString(): string } } | void>;
  on?(event: string, listener: () => void): void;
  off?(event: string, listener: () => void): void;
};
type WalletConnection = { name: WalletName; address: string; provider: WalletProvider };
type WalletBrowser = Window & { phantom?: { solana?: WalletProvider }; solana?: WalletProvider; solflare?: WalletProvider };

export function Predictions() {
  const calls = useSyncExternalStore(subscribeCalls, getCalls, getServerCalls);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [selected, setSelected] = useState<Market | null>(null);
  const [showWallet, setShowWallet] = useState(false);
  const [wallet, setWallet] = useState<WalletConnection | null>(null);
  const [connecting, setConnecting] = useState<WalletName | null>(null);
  const [walletError, setWalletError] = useState("");
  const [message, setMessage] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const marketArea = useRef<HTMLElement>(null);
  const pending = calls.filter(isPending);
  const wins = calls.filter((call) => call.result === call.choice).length;
  const scored = calls.filter((call) => call.result !== undefined).length;
  const xp = wins * XP_PER_WIN;
  const level = 1 + Math.floor(xp / XP_PER_LEVEL);
  const visibleMarkets = markets.filter((market) =>
    (category === "All" || market.category === category)
    && `${market.name} ${market.symbol}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        search.current?.focus();
      }
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  useEffect(() => {
    if (!wallet) return;
    const { provider } = wallet;
    const clear = () => setWallet(null);
    provider.on?.("disconnect", clear);
    provider.on?.("accountChanged", clear);
    return () => {
      provider.off?.("disconnect", clear);
      provider.off?.("accountChanged", clear);
    };
  }, [wallet]);

  async function connectWallet(name: WalletName) {
    const browser = window as WalletBrowser;
    const provider = name === "Phantom"
      ? browser.phantom?.solana ?? (browser.solana?.isPhantom ? browser.solana : undefined)
      : browser.solflare;
    setWalletError("");
    if (!provider) {
      setWalletError(`${name} could not be found. Open this page in the wallet browser or enable its extension.`);
      return;
    }
    setConnecting(name);
    try {
      const connection = await provider.connect();
      const address = (connection?.publicKey ?? provider.publicKey)?.toString();
      if (!address) throw new Error("Missing public key");
      setWallet({ name, address, provider });
      setShowWallet(false);
    } catch {
      setWalletError(`${name} connection did not complete. You can try again or continue as a guest.`);
    } finally {
      setConnecting(null);
    }
  }

  function enterPractice() {
    setCategory("All");
    setQuery("");
    marketArea.current?.scrollIntoView({ block: "start" });
    marketArea.current?.focus({ preventScroll: true });
  }

  function record(market: Market, choice: Choice) {
    if (!makeCall(market.id, choice)) {
      setMessage(`${market.name} already has an open call.`);
    } else {
      setMessage(`${market.name} call recorded: ${choice}.`);
    }
    setSelected(null);
  }

  return (
    <main className={styles.world} id="forecast-home">
      <div className={styles.frame}>
        <nav className={styles.dock} aria-label="Forecasting shortcuts">
          <a href="#forecast-home" aria-label="Overview" title="Overview"><Icon name="home" /></a>
          <a href="#forecast-markets" aria-label="Markets" title="Markets"><Icon name="chart" /></a>
          <a href="#forecast-history" aria-label="My calls" title="My calls"><Icon name="activity" /></a>
          <Link href="/arcade" aria-label="Quiz arcade" title="Quiz arcade"><Icon name="arcade" /></Link>
        </nav>

        <div className={styles.shell}>
          <header className={styles.header}>
            <Link href="/" className={styles.brand}><span className={styles.brandMark}><Icon name="logo" /></span><span>Arcadia</span></Link>
            <nav className={styles.headerNav} aria-label="Forecasting navigation">
              <a href="#forecast-home" aria-current="page">Overview</a>
              <a href="#forecast-markets">Markets</a>
              <a href="#forecast-history">My calls</a>
            </nav>
            <label className={styles.search}>
              <Icon name="search" />
              <input ref={search} type="search" placeholder="Search markets" aria-label="Search markets" value={query} onChange={(event) => {
                setQuery(event.target.value);
                setCategory("All");
              }} />
              <kbd>Ctrl K</kbd>
            </label>
            <button className={styles.wallet} type="button" onClick={() => { setWalletError(""); setShowWallet(true); }}>
              <Icon name="wallet" /><span>{wallet ? wallet.name : "Connect wallet"}</span>
            </button>
          </header>

          <div className={styles.dashboard}>
            <div className={styles.mainColumn}>
              <section className={styles.hero} aria-labelledby="forecast-title">
                <div className={styles.heroCopy}>
                  <span className={styles.eyebrow}><span className={styles.dot} /> Practice arena</span>
                  <h1 id="forecast-title">Predict.<br />Compete.<br /><em>Ascend.</em></h1>
                  <p>Read the market, make your call, and build a forecasting record.</p>
                  <button type="button" className={styles.primary} onClick={enterPractice}>Start practice <Icon name="arrow" /></button>
                </div>
                <span className={styles.heroCaption}>SIMULATED MARKETS</span>
              </section>

              <section id="forecast-markets" ref={marketArea} tabIndex={-1} aria-labelledby="market-heading" className={styles.markets}>
                <div className={styles.sectionHead}>
                  <div><h2 id="market-heading">Practice markets</h2><p>Choose a direction for your next call.</p></div>
                  <div className={styles.filters} role="group" aria-label="Market category">
                    {["All", "Crypto", "Macro"].map((filter) => <button key={filter} type="button" aria-pressed={category === filter} onClick={() => setCategory(filter)}>{filter}</button>)}
                  </div>
                </div>
                <div className={styles.cards}>
                  {visibleMarkets.map((market) => (
                    <article key={market.id} className={styles.card} style={{ "--market-color": market.color } as CSSProperties}>
                      <div className={styles.cardHead}><MarketBadge market={market} /><div><h3>{market.name}</h3><p>{market.symbol} / USD</p></div></div>
                      <Chart market={market} />
                      <div className={styles.odds}><span>{market.odds}% Up</span><span>{100 - market.odds}% Down</span></div>
                      <div className={styles.marketActions}>
                        <button type="button" aria-label={`Call ${market.name}`} onClick={() => setSelected(market)}>{pending.some((call) => call.marketId === market.id) ? "View call" : "Make a call"}<Icon name="chevron" /></button>
                      </div>
                    </article>
                  ))}
                </div>
                {visibleMarkets.length === 0 && <p className={styles.empty}>No markets match your search.</p>}
              </section>
            </div>

            <aside className={styles.sidebar} aria-label="Market watch and player record">
              <section className={styles.panel} aria-labelledby="watch-heading">
                <div className={styles.panelHead}><Icon name="chart" /><h2 id="watch-heading">Market watch</h2></div>
                <ul className={styles.watchList}>
                  {markets.slice(0, 3).map((market) => (
                    <li key={market.id}>
                      <button className={styles.watch} type="button" onClick={() => setSelected(market)}>
                        <MarketBadge market={market} /><span><strong>{market.name}</strong><small>{market.symbol} / USD</small></span>
                        <span className={market.odds >= 50 ? styles.positive : styles.negative}>{market.odds >= 50 ? market.odds + "% Up" : (100 - market.odds) + "% Down"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>

              <section className={`${styles.panel} ${styles.progress}`} aria-labelledby="progress-heading">
                <div className={styles.panelHead}><Icon name="spark" /><h2 id="progress-heading">Your progression</h2></div>
                <div className={styles.score}><strong>Level {level}</strong><span>{xp} XP</span></div>
                <progress max={XP_PER_LEVEL} value={xp % XP_PER_LEVEL} aria-label="XP toward the next level" />
                <div className={styles.scoreMeta}><span>{XP_PER_LEVEL - xp % XP_PER_LEVEL} XP to Level {level + 1}</span><span>{scored ? Math.round(wins / scored * 100) + "% correct" : "No resolved calls"}</span></div>
              </section>

              <section className={styles.panel} id="forecast-history" aria-labelledby="history-heading">
                <div className={styles.panelHead}><Icon name="activity" /><h2 id="history-heading">Your calls</h2></div>
                {calls.length === 0 ? <p className={styles.empty}>Your practice calls will appear here.</p> :
                  <ul className={styles.historyList} tabIndex={0} aria-label="Practice history">
                    {calls.map((call, index) => {
                      const market = markets.find((entry) => entry.id === call.marketId);
                      const won = call.result === call.choice;
                      const state = isPending(call) ? "Pending" : won ? "Correct · +25 XP" : "Incorrect";
                      return <li key={calls.length - index}><span>{market?.symbol} · {call.choice}</span><small className={won ? styles.positive : undefined}>{state}</small></li>;
                    })}
                  </ul>}
                {pending.length > 0 && <button type="button" className={styles.resolve} onClick={() => { resolveCalls(); setMessage("Practice calls resolved."); }}>Resolve practice calls <Icon name="arrow" /></button>}
              </section>
            </aside>
          </div>

          <footer className={styles.footer}><span>Practice data and XP are stored in this browser.</span><Link href="/app">Open competitive Arcadia <Icon name="arrow" /></Link></footer>
        </div>
      </div>
      <div className={styles.srOnly} role="status">{message}</div>

      {selected && (
        <Modal label={`${selected.name} practice market`} onClose={() => setSelected(null)}>
          <div className={styles.modalTitle}><MarketBadge market={selected} /><div><h2>{selected.name}</h2><p>{selected.symbol} / USD · Simulated market</p></div></div>
          <Chart market={selected} large />
          <p>Will the simulated price finish up or down? The practice engine draws the result using the displayed odds when you resolve the round.</p>
          <div className={styles.odds}><span>{selected.odds}% Up</span><span>{100 - selected.odds}% Down</span></div>
          {pending.some((call) => call.marketId === selected.id)
            ? <p className={styles.openCall}>You have a pending {pending.find((call) => call.marketId === selected.id)?.choice} call. Resolve it from Your calls.</p>
            : <div className={styles.choiceRow}>
              <button type="button" onClick={() => record(selected, "Up")}><Icon name="up" /> Call Up</button>
              <button type="button" onClick={() => record(selected, "Down")}><Icon name="down" /> Call Down</button>
            </div>}
        </Modal>
      )}

      {showWallet && (
        <Modal label="Connect a Solana wallet" onClose={() => setShowWallet(false)}>
          <h2>{wallet ? `${wallet.name} connected` : "Connect a wallet"}</h2>
          <p>Practice is available to guests. Connecting displays your Solana address here.</p>
          {wallet ? <>
            <p className={styles.address}>{wallet.address}</p>
            <button className={styles.resolve} type="button" onClick={() => { setWallet(null); setShowWallet(false); }}>Clear wallet from this session</button>
          </> : <div className={styles.walletChoices}>
            {(["Phantom", "Solflare"] as const).map((name) => <button key={name} disabled={connecting !== null} type="button" onClick={() => void connectWallet(name)}><Icon name="wallet" />{connecting === name ? `Connecting ${name}…` : name}<Icon name="chevron" /></button>)}
          </div>}
          {walletError && <p className={styles.walletError} role="alert">{walletError}</p>}
        </Modal>
      )}
    </main>
  );
}
