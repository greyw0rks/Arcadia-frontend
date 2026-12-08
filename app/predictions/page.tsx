import type { Metadata } from "next";
import { Predictions } from "./predictions";

export const metadata: Metadata = {
  title: "Arcadia Forecasting | Practice Arena",
  description: "Call Up or Down in simulated markets and build your forecasting record in Arcadia.",
};

export default function PredictionsPage() {
  return <Predictions />;
}
