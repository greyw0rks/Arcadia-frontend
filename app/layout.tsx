import type { Metadata, Viewport } from "next";
import { Space_Grotesk, Space_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

const display = Space_Grotesk({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-display",
});

const mono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  display: "swap",
  variable: "--font-mono",
});

const isCelo = process.env.NEXT_PUBLIC_CHAIN === "celo";

export const metadata: Metadata = {
  title: isCelo ? "Arcadia — quiz arcade on Celo" : "Arcadia | Predict. Compete. Ascend.",
  description: isCelo ? "Stake USDm, USDC or USDT on Celo. Answer questions. Win on-chain." : "Forecast outcomes and compete in Arcadia’s open-market Arena.",
  icons: isCelo ? {
    icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/logo.svg", type: "image/svg+xml" }],
    apple: "/logo.svg",
  } : {
    icon: [{ url: "/arcadia-tab-icon.svg", type: "image/svg+xml", sizes: "any" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${mono.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
