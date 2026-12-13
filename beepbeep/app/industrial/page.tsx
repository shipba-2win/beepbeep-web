import { Suspense } from "react";
import { IndustrialView } from "@/components/industrial/IndustrialView";

export const metadata = {
  title: "BeepBeep · Planta Segura Industrial",
  description:
    "Demo industrial de seguridad por proximidad acústica: la maquinaria reduce velocidad o frena en seco cuando detecta el celular de un operador cerca.",
};

export default function IndustrialPage() {
  return (
    <main className="h-dvh w-screen overflow-hidden bg-ink-0">
      <Suspense fallback={<div className="h-dvh w-screen bg-ink-0" />}>
        <IndustrialView />
      </Suspense>
    </main>
  );
}
