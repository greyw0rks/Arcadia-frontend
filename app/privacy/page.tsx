import ArcadePolicy from "../arcade/privacy/page";
import { Forecasting } from "../forecasting/forecasting";

export default function PolicyPage() {
  if (process.env.NEXT_PUBLIC_CHAIN && process.env.NEXT_PUBLIC_CHAIN !== "landing") return <ArcadePolicy />;
  return <Forecasting screen="privacy" />;
}
