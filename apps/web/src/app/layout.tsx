import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const instrumentSans = localFont({
  src: "../fonts/InstrumentSans.woff2",
  variable: "--font-sans",
  display: "swap",
  weight: "400 600",
});

const bodoniModa = localFont({
  src: "../fonts/BodoniModa.woff2",
  variable: "--font-display",
  display: "swap",
  weight: "400 500",
});

export const metadata: Metadata = {
  title: "ATLAS Horizon — See the market. Understand it. Trade smarter.",
  description:
    "Obsidian Instrument financial intelligence and market research environment for Indian markets (NSE & BSE).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${instrumentSans.variable} ${bodoniModa.variable}`}>
      <body style={{ backgroundColor: "#07080D", color: "#F2EFE8" }}>{children}</body>
    </html>
  );
}
