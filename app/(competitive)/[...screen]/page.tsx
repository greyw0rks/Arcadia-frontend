import { notFound } from "next/navigation";
import { Forecasting } from "../../forecasting/forecasting";
import { routes } from "../../forecasting/routes";

export default async function CompetitivePage({ params }: { params: Promise<{ screen: string[] }> }) {
  const { screen } = await params;
  const path = screen.join("/");
  if (!routes.some((route) => route.test(path))) notFound();
  return <Forecasting screen={path} />;
}
