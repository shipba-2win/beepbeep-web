"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Simulator } from "./sim/simulator";
import { useMap } from "./store";

let instance: Simulator | null = null;
const getSimulator = () => (instance ??= new Simulator());
const noSubscribe = () => () => {};

/** Starts the simulator for the lifetime of the component and feeds the map store. Client only. */
export function useSimulator(enabled = true) {
  const instance = useSyncExternalStore(noSubscribe, getSimulator, () => null);
  const sim = enabled ? instance : null;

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
