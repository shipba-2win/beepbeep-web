import { Suspense } from "react";
import { DinoStageView } from "@/components/dino/DinoStageView";

export const metadata = {
  title: "BeepBeep · Dino Tamagotchi",
  description: "Cada celular conectado tiene su propio dinosaurio pixel-art que mira a sus vecinos y cruza de pantalla al pegarlos.",
};

export default function DinoPage() {
  return (
    <main className="h-dvh w-screen overflow-hidden bg-ink-0">
      <Suspense fallback={<div className="h-dvh w-screen bg-ink-0" />}>
        <DinoStageView />
      </Suspense>
    </main>
  );
}
