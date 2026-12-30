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
    "Institutional Financial Intelligence & Research Observatory for Indian markets (NSE & BSE).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${instrumentSans.variable} ${bodoniModa.variable}`}>
      <body style={{ backgroundColor: "#0D0D0D", color: "#EEEAE4" }}>{children}</body>
    </html>
  );
}
