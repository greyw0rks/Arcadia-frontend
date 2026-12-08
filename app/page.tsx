import Link from "next/link";
import { ChainHome } from "./arcade/arcade-home";
import { PlatformMetrics } from "./predictions/platform-metrics";
import { LandingPreview } from "./predictions/landing-preview";
import styles from "./landing.module.css";

const questions = [
  ["What is Arcadia?", "Arcadia is a competitive forecasting platform. Make price calls, build a verified player profile, and compete across a shared market."],
  ["Do predictions require money?", "Guest practice and free-play Arena calls require no deposit. A signed wallet message proves ownership for competitive play."],
  ["How do duels work?", "Accept a challenge with published scoring and cutoff rules. Both players can use any eligible market and score as their predictions resolve."],
  ["How are XP and rank calculated?", "Correct eligible calls earn XP. Competitive rank reflects completed ranked duels. Markets that end beyond a duel’s cutoff can still contribute to lifetime XP."],
  ["Which wallets are supported?", "Arcadia supports browser-based Phantom and Solflare connections. The two wallet-native interfaces are proposals."],
  ["How do markets resolve?", "Every round identifies its reference and cutoff. Price rounds use committed exchange candles. Practice rounds use a separate simulated result."],
  ["Can I transfer rewards?", "XP, ranks, and earned profile badges are part of your Arcadia account. Any future transferable reward will have its own eligibility rules."],
];

const includesChainLock = process.env.NEXT_PUBLIC_CHAIN && process.env.NEXT_PUBLIC_CHAIN !== "landing";

export default function HomePage() {
  if (includesChainLock) return <ChainHome />;

  return (
    <main className={styles.site}>
      <section className={styles.hero}>
        <header className={styles.header}>
          <Link href="/" className={styles.wordmark}><span aria-hidden>△</span> ARCADIA</Link>
          <nav aria-label="Main navigation">
            <Link href="/markets">Markets</Link><Link href="/arena">Arena</Link><Link href="/ranked">Ranked</Link>
            <Link href="/connect">Connect</Link><Link href="/developers">Developers</Link>
          </nav>
          <Link className={styles.pill} href="/app">Launch Arcadia <span aria-hidden>↗</span></Link>
        </header>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>PREDICT. COMPETE. ASCEND.</p>
          <h1>The future is a<br />competitive game<span>.</span></h1>
          <p>Forecast real outcomes. Challenge another player. Build a reputation with every call that resolves.</p>
          <div className={styles.actions}>
            <Link href="/app" className={styles.pill}>Enter Arcadia <span aria-hidden>↗</span></Link>
            <Link href="/arena" className={styles.secondary}>Explore Arena</Link>
          </div>
          <small>On Solana · Phantom and Solflare browser wallets</small>
        </div>
        <LandingPreview />
      </section>

      <PlatformMetrics />
      <section className={styles.feature} id="markets">
        <div>
          <p className={styles.eyebrow}>THE PLAYING FIELD</p>
          <h2>The entire market<br />is the game.</h2>
          <p>Choose a market, take a position on the direction, and watch how the call resolves. In a duel, your opponent can choose a completely different market.</p>
          <Link href="/markets" className={styles.secondary}>Explore markets <span aria-hidden>↗</span></Link>
        </div>
        <div className={styles.featureCard}>
          <span className={styles.eyebrow}>FREE-PLAY PRICE MARKETS</span>
          <dl><div><dt>Solana</dt><dd>SOL / USD</dd></div><div><dt>Bitcoin</dt><dd>BTC / USD</dd></div><div><dt>Ethereum</dt><dd>ETH / USD</dd></div></dl>
          <Link href="/predictions">Try a practice round <span aria-hidden>→</span></Link>
        </div>
      </section>

      <section className={styles.feature} id="terminal">
        <div>
          <p className={styles.eyebrow}>ARCADIA TERMINAL</p>
          <h2>Built for serious forecasters.</h2>
          <p>Read committed OHLC candles and volume, add an indicator or price level, and make a call on your chosen duration. An active duel follows you into the terminal.</p>
          <Link href="/markets/sol" className={styles.pill}>Open SOL terminal ↗</Link>
        </div>
        <div className={styles.featureCard}>
          <p className={styles.eyebrow}>PRICE DIRECTION</p>
          <dl><div><dt>Flash</dt><dd>1 minute</dd></div><div><dt>Intraday</dt><dd>1 hour</dd></div><div><dt>Daily</dt><dd>24 hours</dd></div></dl>
          <Link href="/market-rules">Read settlement rules ↗</Link>
        </div>
      </section>

      <section className={styles.grid} aria-label="Arcadia ecosystem">
        <article><p className={styles.eyebrow}>ARENA</p><h2>Your market. Your strategy. Your opponent.</h2><p>Challenge another wallet to an open-market duel and follow both scores as predictions settle.</p><Link href="/arena">Enter Arena ↗</Link></article>
        <article><p className={styles.eyebrow}>RANKED</p><h2>Build a reputation that lasts.</h2><p>Track lifetime XP, competitive rating, accuracy, and confidence calibration from your player profile.</p><Link href="/ranked">Explore rankings ↗</Link></article>
        <article><p className={styles.eyebrow}>SEASONS</p><h2>Every season. A new champion.</h2><p>Follow season standings and join open competitions as they become available.</p><Link href="/seasons">View seasons ↗</Link></article>
        <article><p className={styles.eyebrow}>INTELLIGENCE</p><h2>Understand how you predict.</h2><p>Review results by asset and see how often your confidence matches what actually happened.</p><Link href="/intelligence">Explore intelligence ↗</Link></article>
        <article><p className={styles.eyebrow}>REWARDS</p><h2>Make your record yours.</h2><p>Unlock achievements through correct calls and Arena results. Follow new quests in your dashboard.</p><Link href="/rewards">Explore rewards ↗</Link></article>
        <article><p className={styles.eyebrow}>ARCADIA CONNECT</p><h2>Your reputation travels with your wallet.</h2><p>One competitive network for browser wallets. Explore Arcadia’s public API and Phantom and Solflare reference interfaces.</p><Link href="/connect">Explore Connect ↗</Link></article>
      </section>

      <section className={styles.feature}>
        <div>
          <p className={styles.eyebrow}>BUILD WITH ARCADIA</p>
          <h2>Build competition into your product.</h2>
          <p>Read public market, player and competition data. Use the integration playground to inspect the same API Arcadia uses.</p>
          <div className={styles.actions}><Link className={styles.pill} href="/developers/docs">Developer docs</Link><Link className={styles.secondary} href="/connect/playground">Playground</Link></div>
        </div>
        <pre className={styles.code}><code>{'GET /v1/markets\n\nGET /v1/players/{wallet}/xp\n\nGET /v1/duels/{id}\n\nGET /v1/leaderboards'}</code></pre>
      </section>

      <section className={styles.faq}><p className={styles.eyebrow}>FIELD GUIDE</p><h2>Frequently asked questions</h2>
        {questions.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
      </section>
      <section className={styles.final}><h2>The next call is yours.</h2><Link href="/app" className={styles.pill}>Launch Arcadia ↗</Link></section>
      <footer className={styles.footer}><Link href="/">Arcadia</Link><Link href="/arcade">Celo quiz arcade</Link><Link href="/status">Status</Link><Link href="/help">Help</Link><Link href="/responsible-play">Responsible play</Link><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link></footer>
    </main>
  );
}
