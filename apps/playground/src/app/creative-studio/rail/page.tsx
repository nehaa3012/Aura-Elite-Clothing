import type { Metadata } from "next";
import { STUDIO_GARMENTS } from "@/data/studio-catalog";
import { DiagonalAuraRail } from "@/components/studio/diagonal-aura-rail";

export const metadata: Metadata = {
  title: "The Rail — Interactive Diagonal Showroom",
  description:
    "Aura Elite Clothing V5 interaction-first diagonal clothing rack prototype with continuous take-off-rack inspection.",
};

export default function CreativeStudioRailPage() {
  return <DiagonalAuraRail garments={STUDIO_GARMENTS} />;
}
