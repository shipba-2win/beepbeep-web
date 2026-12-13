import { describe, expect, it } from "vitest";
import {
  bringHomeBackIn,
  createMeadowWorld,
  handleMeadowTap,
  sendVisitorHome,
  spawnVisitingDino,
  startHomeCrossOut,
  stepMeadow,
  triggerChirpWave,
  triggerEarthquake,
} from "./meadowEngine";
import { IDLE_TELEMETRY, WORLD_W } from "./types";

describe("Dino Tamagotchi meadowEngine", () => {
  it("creates a seeded meadow with home dino and interactive chest", () => {
    const w = createMeadowWorld({ peerId: "peer-a", phoneLabel: "Celu A", species: "doux" });
    expect(w.homeDino.species).toBe("doux");
    expect(w.homeDino.name).toBe("Doux");
    expect(w.props.some((p) => p.kind === "chest")).toBe(true);
    expect(w.props.some((p) => p.kind === "tree_round")).toBe(true);
  });

  it("reacts to curious proximity by running to the facing screen edge", () => {
    const w = createMeadowWorld({ peerId: "peer-a", phoneLabel: "Celu A", species: "doux" });
    const startX = w.homeDino.x;
    for (let i = 0; i < 60; i++) {
      stepMeadow(w, 0.03, IDLE_TELEMETRY, {
        peerId: "peer-b",
        label: "Celu B",
        dinoName: "Mort",
        species: "mort",
        distCm: 30,
        edge: "right",
        phase: "curious",
        battery: 0.7,
        platform: "Pixel 9",
      });
    }
    expect(w.homeDino.aiState).toBe("curious_edge");
    expect(w.homeDino.x).toBeGreaterThan(startX + 30);
    expect(w.homeDino.facing).toBe(1);
  });

  it("crosses from Phone A to Phone B, starts a conversation, and returns home", () => {
    const a = createMeadowWorld({ peerId: "a", phoneLabel: "Celu A", species: "doux" });
    const b = createMeadowWorld({ peerId: "b", phoneLabel: "Celu B", species: "mort" });

    let crossed = false;
    startHomeCrossOut(a, { targetPeerId: "b", targetLabel: "Mort", exitEdge: "right", laneRatio: 0.5 });

    for (let i = 0; i < 120; i++) {
      stepMeadow(a, 0.03, IDLE_TELEMETRY, null, {
        onHomeCrossedOut: (info) => {
          crossed = true;
          spawnVisitingDino(b, {
            peerId: "a",
            species: info.species,
            dinoName: info.dinoName,
            enterEdge: "left",
            laneRatio: info.laneRatio,
            fromBattery: 0.2,
            hostBattery: 0.85,
          });
        },
      });
      stepMeadow(b, 0.03, IDLE_TELEMETRY, null);
    }

    expect(crossed).toBe(true);
    expect(a.homeDino.aiState).toBe("away");
    expect(b.visitors.length).toBe(1);
    expect(b.visitors[0].species).toBe("doux");
    expect(b.visitors[0].x).toBeGreaterThan(20);
    expect(b.visitors[0].x).toBeLessThan(WORLD_W);

    // Return home
    let returned = false;
    sendVisitorHome(b, "a");
    for (let i = 0; i < 140; i++) {
      stepMeadow(b, 0.03, IDLE_TELEMETRY, null, {
        onVisitorReturnedOut: (info) => {
          returned = true;
          bringHomeBackIn(a, "right", info.laneRatio);
        },
      });
      stepMeadow(a, 0.03, IDLE_TELEMETRY, null);
    }

    expect(returned).toBe(true);
    expect(b.visitors.length).toBe(0);
    expect(a.homeDino.aiState).not.toBe("away");
  });

  it("responds to sensors (shake, face-down sleep, chirp) and direct taps", () => {
    const w = createMeadowWorld({ peerId: "s1", phoneLabel: "Test", species: "vita" });

    triggerEarthquake(w, false);
    expect(w.homeDino.aiState).toBe("dizzy");
    expect(w.items.length).toBeGreaterThanOrEqual(1);

    triggerChirpWave(w, false);
    expect(w.ripples.some((r) => r.kind === "chirp")).toBe(true);

    const chest = w.props.find((p) => p.kind === "chest")!;
    const beforeCoins = w.stats.coins;
    const hit = handleMeadowTap(w, chest.cx, chest.cy);
    expect(hit).toBe("chest");
    expect(chest.open).toBe(true);
    expect(w.stats.coins).toBeGreaterThan(beforeCoins);

    stepMeadow(w, 0.05, { ...IDLE_TELEMETRY, pose: "face-down" }, null);
    expect(w.homeDino.aiState).toBe("sleeping");
  });
});
