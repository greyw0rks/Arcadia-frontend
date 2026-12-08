import type { Metadata } from "next";
import { LandingHub } from "./arcade-home";

export const metadata: Metadata = {
  title: "Arcadia Arcade | Celo quizzes",
  description: "Play the original Arcadia skill arcade on Celo.",
};

export default function ArcadePage() {
  return <LandingHub />;
}
