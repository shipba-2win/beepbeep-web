import { Suspense } from "react";
import { LiquidRadarView } from "@/components/radar/LiquidRadarView";

export const metadata = {
  title: "BeepBeep · Radar Líquido",
  description: "Radar de proximidad Liquid Glass con metaballs y marcadores de mapa estilo Minecraft.",
};

export default function RadarPage() {
  return (
    <main className="h-dvh w-screen overflow-hidden bg-black">
      <Suspense fallback={<div className="h-dvh w-screen bg-black" />}>
        <LiquidRadarView />
      </Suspense>
    </main>
  );
}
