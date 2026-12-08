"use client";

import { useQuery } from "@tanstack/react-query";
import { request } from "../forecasting/data";
import type { Dashboard } from "../forecasting/data";
import styles from "../landing.module.css";

export function PlatformMetrics() {
  const metrics = useQuery({ queryKey: ["public-metrics"], queryFn: () => request<Dashboard["metrics"]>("metrics"), retry: false, staleTime: 30_000 });
  if (!metrics.data) return null;
  return <dl className={styles.metrics} aria-label="Arcadia platform activity">
    <div><dt>Verified forecasters</dt><dd>{metrics.data.forecasters}</dd></div>
    <div><dt>Resolved calls</dt><dd>{metrics.data.resolved}</dd></div>
    <div><dt>Completed duels</dt><dd>{metrics.data.completed}</dd></div>
    <div><dt>Verified devnet transactions</dt><dd>{metrics.data.verifiedTransactions}</dd></div>
  </dl>;
}
