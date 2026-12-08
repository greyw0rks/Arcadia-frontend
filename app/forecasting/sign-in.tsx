"use client";

import { useEffect, useRef, useState } from "react";
import { walletBrowse } from "./wallet-links";
import { request } from "./data";
import styles from "./forecasting.module.css";

type Provider = {
  publicKey?: { toString(): string } | null;
  connect(): Promise<{ publicKey?: { toString(): string } } | void>;
  signMessage(message: Uint8Array, encoding?: "utf8"): Promise<{ signature: Uint8Array } | Uint8Array>;
};
type WalletWindow = Window & { phantom?: { solana?: Provider }; solflare?: Provider };

export function SignIn({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  async function login(wallet: "Phantom" | "Solflare") {
    setError("");
    const browser = window as WalletWindow;
    const provider = wallet === "Phantom" ? browser.phantom?.solana : browser.solflare;
    if (!provider) {
      setError(`Open Arcadia in the ${wallet} browser or enable its extension.`);
      return;
    }
    setPending(wallet);
    try {
      const connection = await provider.connect();
      const address = (connection?.publicKey ?? provider.publicKey)?.toString();
      if (!address) throw new Error("The wallet did not return an address.");
      const { nonce, message } = await request<{ nonce: string; message: string }>("auth/challenge", { address, wallet });
      const proof = await provider.signMessage(new TextEncoder().encode(message), "utf8");
      const signature = proof instanceof Uint8Array ? proof : proof.signature;
      const hex = Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
      await request("auth/verify", { nonce, signature: hex });
      onSuccess();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Wallet sign-in was interrupted.");
    } finally {
      setPending("");
    }
  }

  return <dialog aria-label="Sign in to Arcadia" className={styles.dialog} ref={ref} onCancel={(event) => { event.preventDefault(); if (!pending) onClose(); }}>
    <button type="button" className={styles.close} disabled={Boolean(pending)} onClick={onClose} aria-label="Close wallet dialog">×</button>
    <p className={styles.kicker}>PLAYER IDENTITY</p><h2>Sign in with Solana</h2><p>Sign a message to prove ownership and save your competitive record.</p>
    <div className={styles.walletOptions}>
      <button type="button" disabled={Boolean(pending)} onClick={() => void login("Phantom")}>{pending === "Phantom" ? "Waiting for Signature…" : "Phantom"}</button>
      <button type="button" disabled={Boolean(pending)} onClick={() => void login("Solflare")}>{pending === "Solflare" ? "Waiting for Signature…" : "Solflare"}</button>
    </div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div className={styles.pairs}><a href={walletBrowse("Phantom")}>Open in Phantom</a><a href={walletBrowse("Solflare")}>Open in Solflare</a></div>
  </dialog>;
}
