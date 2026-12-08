"use client";

import Link from "next/link";
import { useState } from "react";
import styles from "../landing.module.css";

export function LandingPreview() {
  const [result, setResult] = useState<"Up" | "Down" | null>(null);
  const [choice, setChoice] = useState<"Up" | "Down" | null>(null);

  function predict(direction: "Up" | "Down") {
    setChoice(direction);
    setResult(Math.random() < 0.64 ? "Up" : "Down");
  }

  return <div className={styles.preview}>
    <div className={styles.previewTop}><span>ARCADIA <b>Practice</b></span><small>SIMULATED ROUND</small></div>
    <div className={styles.previewGrid}>
      <div className={styles.previewMarket}>
        <div><span>PRICE DIRECTION</span><h2>Solana <small>SOL / USD</small></h2></div>
        <svg aria-hidden="true" viewBox="0 0 480 108" preserveAspectRatio="none">
          <path d="M0 27h480M0 55h480M0 82h480" stroke="#cbb9e6" opacity=".25" strokeDasharray="4 5" />
          <path d="M0 94l24-14 24 5 24-19 24 8 24-21 24 16 24-8 24 5 24-26 24 4 24-10 24 16 24-20 24 2 24-12 24 5 24-14 24 4 24-12v105H0z" fill="#b89bf8" opacity=".15" />
          <path d="M0 94l24-14 24 5 24-19 24 8 24-21 24 16 24-8 24 5 24-26 24 4 24-10 24 16 24-20 24 2 24-12 24 5 24-14 24 4 24-12" fill="none" stroke="#dac5ff" strokeWidth="2" />
        </svg>
        <div className={styles.previewActions}>
          {result ? <button onClick={() => { setResult(null); setChoice(null); }}>Play another round</button> : <>
            <button onClick={() => predict("Up")}>↑ Call Up</button><button onClick={() => predict("Down")}>↓ Call Down</button>
          </>}
        </div>
      </div>
      <div className={styles.previewScore}><span>ROUND RESULT</span><strong aria-live="polite">{result ? `${result} · ${result === choice ? "Correct" : "Incorrect"}` : "Make a call"}</strong>
        <span>{result ? "Try more practice markets in Arcadia." : "64% Up · 36% Down"}</span><Link href="/predictions">Open practice ↗</Link></div>
    </div>
  </div>;
}
