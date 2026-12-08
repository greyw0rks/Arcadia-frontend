import { notFound } from "next/navigation";
import { Forecasting } from "../../forecasting/forecasting";
import { routes } from "../../forecasting/routes";

export default async function CompetitivePage({ params, searchParams }: {
  params: Promise<{ screen: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { screen } = await params;
  const path = screen.join("/");
  if (!routes.some((route) => route.test(path))) notFound();
  const query = screen[0] === "markets" || screen[0] === "portfolio" ? await searchParams : {};
  return <Forecasting screen={path} freePlay={query.mode === "free-play"}
    predictAsset={typeof query.asset === "string" ? query.asset : undefined}
    predictMarket={typeof query.market === "string" ? query.market : undefined} />;
}
