"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { request } from "./data";
import styles from "./forecasting.module.css";

export type PredictMarket = { id: string; name: string; price: number; winner: "yes" | "no" | null; authority: string; automaticSettlement: boolean; cryptoRule: { asset: string; strike: number } | null; end: number; resolved: boolean; expired: boolean; x: number; y: number };

export function usePredictMarkets(asset?: string, refresh = true) {
  return useQuery({
    queryKey: ["pm-markets", asset],
    queryFn: () => request<PredictMarket[]>(asset ? "pm-amm?asset=" + encodeURIComponent(asset) : "pm-amm"),
    retry: 1,
    staleTime: 20_000,
    refetchInterval: refresh ? 30_000 : false,
  });
}

export function PredictMarketChoices({ choices, heading, selected, disabled, onSelect }: {
  choices: PredictMarket[];
  heading: string;
  selected?: PredictMarket;
  disabled?: boolean;
  onSelect?: (id: string) => void;
}) {
  const headingId = useId();
  const [limit, setLimit] = useState(6);
  const visible = choices.slice(0, limit);
  if (selected && !visible.some(({ id }) => id === selected.id)) visible.unshift(selected);

  return <section className={styles.pmMarketPicker} aria-labelledby={headingId}>
    <h2 id={headingId}>{heading}</h2>
    {!onSelect && <p className={styles.pmMarketContext}>Trade with test mUSDC on Solana devnet.</p>}
    <div className={styles.pmMarketGrid}>
      {visible.map((entry) => {
        const active = selected?.id === entry.id;
        const item = active ? selected : entry;
        const yes = Math.round(item.price * 100);
        const card = <>
          <strong>{item.name}</strong>
          <span className={styles.pmMarketStatus}>
            {item.resolved ? "Resolved" : item.expired ? "Awaiting resolution" : item.x + item.y > 0 ? "Open" : "Needs liquidity"}
            {item.automaticSettlement && <span>Automatic settlement</span>}
          </span>
          <span className={styles.pmMarketPrices}><span>Yes <b>{yes}%</b></span><span>No <b>{100 - yes}%</b></span></span>
        </>;
        return onSelect ? <button type="button" key={item.id} className={styles.pmMarketCard} aria-pressed={active}
          aria-controls="pm-amm-order" disabled={disabled} onClick={() => onSelect(item.id)}>{card}</button>
          : <Link key={item.id} className={styles.pmMarketCard}
            href={"/markets/pm-amm?market=" + item.id} prefetch={false}>{card}</Link>;
      })}
    </div>
    {choices.length > limit && <button type="button" onClick={() => setLimit((current) => current + 6)}>Show more markets</button>}
  </section>;
}

export function PredictMarketDirectory() {
  const markets = usePredictMarkets();
  const open = markets.data?.filter((market) => !market.expired && !market.resolved && market.x + market.y > 0) ?? [];
  if (open.length) return <PredictMarketChoices heading="PREDICT PM-AMM" choices={open} />;
  return <section className={styles.pmMarketPicker}>
    <h2>PREDICT PM-AMM</h2>
    {markets.isPending ? <p className={styles.empty} role="status">Loading devnet markets…</p>
      : markets.isError ? <p className={styles.error} role="alert">{markets.error.message}{" "}
        <button type="button" onClick={() => void markets.refetch()}>Retry</button></p>
      : <p className={styles.empty}>No funded outcome markets are open right now.</p>}
  </section>;
}
