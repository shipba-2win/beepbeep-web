/**
 * Round request lock + repeat chaining for the observer that drives Rounds. Pure logic (no React,
 * no sockets): every way out of a request (result, abort, error, timeout, stop, new room) releases
 * the lock, so Run/Stop/Run can never leave the loop stuck.
 */
export interface RoundLoopDeps {
  /** Writes on the observer seat; false when the socket is not open. */
  send: (msg: object) => boolean;
  /** Ids to measure, or undefined for everyone. */
  peers: () => string[] | undefined;
  onBusy: (busy: boolean) => void;
  timeoutMs?: number;
}

export function createRoundLoop(deps: RoundLoopDeps) {
  let inflight = false;
  let repeatsLeft = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const release = () => {
    clearTimeout(timer);
    timer = undefined;
    if (inflight) {
      inflight = false;
      deps.onBusy(false);
    }
  };
  const fail = () => {
    repeatsLeft = 0;
    release();
  };
  const request = () => {
    if (inflight) return;
    const peers = deps.peers();
    inflight = true;
    deps.onBusy(true);
    // Never stay locked if the server answers with nothing.
    timer = setTimeout(fail, deps.timeoutMs ?? 20_000);
    if (!deps.send({ type: "round.request", ...(peers ? { peers } : {}) })) fail();
  };

  return {
    /** One measurement of `repeats` Rounds back to back. Skipped while a Round is in flight. */
    measure(repeats: number) {
      if (inflight) return;
      repeatsLeft = Math.max(0, repeats - 1);
      request();
    },
    /** `round.result` arrived: release and chain the remaining repeats. */
    result() {
      release();
      if (repeatsLeft > 0) {
        repeatsLeft -= 1;
        request();
      }
    },
    /** `round.aborted` or an `error` reply: release; the next tick retries. */
    failed: fail,
    /** Stop, new room, unmount. */
    reset: fail,
    get busy() {
      return inflight;
    },
  };
}
