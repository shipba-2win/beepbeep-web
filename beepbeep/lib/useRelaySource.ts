"use client";

import { useEffect, useState } from "react";
import { RelaySource } from "./motion/relaySource";
import { useMap } from "./store";

/** Connects to the Motion relay for `code` while mounted and feeds the map store. Client only. */
export function useRelaySource(code: string | null) {
  const [source, setSource] = useState<RelaySource | null>(null);

  useEffect(() => {
    if (!code) return;
    const s = new RelaySource(code);
    const off = s.subscribe((snap) => useMap.getState().ingest(snap));
    s.start();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the source is an external system created here
    setSource(s);
    return () => {
      off();
      s.stop();
      setSource(null);
    };
  }, [code]);

  return source;
}
