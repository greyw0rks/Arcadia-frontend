import { notFound } from "next/navigation";
import { PartnerWidget } from "../../forecasting/partner-widget";

export default async function Embed({ params }: { params: Promise<{ player: string }> }) {
  const { player } = await params;
  if (!/^[a-zA-Z0-9_]{3,44}$/.test(player)) notFound();
  return <PartnerWidget player={player} />;
}
