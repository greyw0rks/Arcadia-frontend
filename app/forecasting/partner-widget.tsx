"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { displayName, percent, request } from "./data";
import type { Player } from "./data";
import styles from "./forecasting.module.css";

export function PartnerWidget({ player }: { player: string }) {
  const profile = useQuery({
    queryKey: ["arcadia-embed", player], queryFn: () => request<Player>(`players/${encodeURIComponent(player)}`), retry: false, refetchInterval: 15000,
  });
  const data = profile.data;
  return <main className={styles.world}>
    <article className={styles.card} style={{ maxWidth: 560, margin: "0 auto", borderRadius: 0 }}>
      <p className={styles.kicker}>ARCADIA CONNECT</p><h1>{data ? displayName(data) : "Player rating and XP"}</h1>
      {data ? <>
        <div className={styles.stats}><div><strong>{data.xp}</strong><small>Lifetime XP</small></div><div><strong>{data.provisional ? "Provisional" : data.rank}</strong><small>Rank</small></div><div><strong>{percent(data.stats.accuracy)}</strong><small>Accuracy</small></div></div>
        <Link href={`/profile/${encodeURIComponent(data.username || data.address)}`} target="_blank" rel="noreferrer">Open Arcadia profile ↗</Link>
      </> : <p>{profile.error?.message ?? "Loading public profile…"}</p>}
    </article>
  </main>;
}
