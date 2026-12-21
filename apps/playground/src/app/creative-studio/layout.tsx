import type { Metadata } from "next";
import { Bodoni_Moda, Inter, Inter_Tight, Syne } from "next/font/google";
import type { ReactNode } from "react";

const bodoni = Bodoni_Moda({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-bodoni",
  display: "swap",
});

const interTight = Inter_Tight({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-inter-tight",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

const syne = Syne({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-syne",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Aura Elite Clothing — WEAR YOUR AURA.",
    template: "%s | Aura Elite Clothing",
  },
  description: "Aura Elite Clothing — Monochrome Atelier flagship concept.",
  icons: {
    icon: "/brand/ae-favicon.png",
  },
  robots: { index: false, follow: false },
};

export default function CreativeStudioLayout({ children }: { children: ReactNode }) {
  return (
    <div
      className={`${bodoni.variable} ${interTight.variable} ${inter.variable} ${syne.variable} min-h-screen bg-[#ffffff] text-[#111111]`}
    >
      {children}
    </div>
  );
}
