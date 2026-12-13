"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useMap } from "@/lib/store";
import { IndustrialSimulator } from "./industrialSimulator";

let instance: IndustrialSimulator | null = null;
const getIndustrialSim = () => (instance ??= new IndustrialSimulator());
const noSubscribe = () => () => {};

/** Runs the industrial factory floor simulator while mounted and feeds the shared BeepBeep map store. */
export function useIndustrialSimulator(enabled = true) {
  const simInstance = useSyncExternalStore(noSubscribe, getIndustrialSim, () => null);
  const sim = enabled ? simInstance : null;

  useEffect(() => {
    if (!sim) return;
    const off = sim.subscribe((snap) => useMap.getState().ingest(snap));
    sim.start();
    return () => {
      off();
      sim.stop();
    };
  }, [sim]);

  return sim;
}
