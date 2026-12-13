import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoundLoop } from "./roundLoop";

function setup(open = true) {
  const sent: object[] = [];
  const loop = createRoundLoop({ send: (m) => (open && sent.push(m) > 0), peers: () => undefined, onBusy: () => {} });
  return { sent, loop };
}

describe("round loop", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("chains repeats and ignores ticks while a Round is in flight", () => {
    const { sent, loop } = setup();
    loop.measure(3);
    loop.measure(3);
    expect(sent).toHaveLength(1);
    loop.result();
    loop.result();
    expect(sent).toHaveLength(3);
    loop.result();
    expect(sent).toHaveLength(3);
    expect(loop.busy).toBe(false);
  });

  it("works again after reset (Stop then Run), even with a late result", () => {
    const { sent, loop } = setup();
    loop.measure(3);
    loop.reset();
    expect(loop.busy).toBe(false);
    loop.result(); // late result of the stopped Round must not chain
    expect(sent).toHaveLength(1);
    loop.measure(1);
    expect(sent).toHaveLength(2);
  });

  it("releases on abort and error, and on timeout", () => {
    const { sent, loop } = setup();
    loop.measure(2);
    loop.failed();
    loop.measure(1);
    expect(sent).toHaveLength(2);
    vi.advanceTimersByTime(20_001);
    expect(loop.busy).toBe(false);
    loop.measure(1);
    expect(sent).toHaveLength(3);
  });

  it("does not lock when the socket is closed", () => {
    const { loop } = setup(false);
    loop.measure(1);
    expect(loop.busy).toBe(false);
  });
});
