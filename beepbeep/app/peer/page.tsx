import { Suspense } from "react";
import { PeerView } from "./PeerView";

export const metadata = { title: "BeepBeep · Peer" };

export default function PeerPage() {
  return (
    <Suspense fallback={null}>
      <PeerView />
    </Suspense>
  );
}
