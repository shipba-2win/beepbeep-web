import { Suspense } from "react";
import { MonitorView } from "@/components/monitor/MonitorView";

export const metadata = {
  title: "BeepBeep · Centro de Monitoreo",
  description: "Supervisión en vivo de dispositivos, matriz de distancias y telemetría de orientación.",
};

export default function MonitorPage() {
  return (
    <Suspense fallback={<main className="h-dvh bg-ink-0" />}>
      <MonitorView />
    </Suspense>
  );
}
