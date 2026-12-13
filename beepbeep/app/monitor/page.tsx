import { Suspense } from "react";
import MonitorView from "./MonitorView";

export const metadata = { title: "BeepBeep · Monitor" };

export default function MonitorPage() {
  return (
    <Suspense>
      <MonitorView />
    </Suspense>
  );
}
