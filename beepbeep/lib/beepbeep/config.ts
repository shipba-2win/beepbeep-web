/**
 * WebSocket URL of beepbeep-server. Set NEXT_PUBLIC_BEEPBEEP_WS_URL (wss:// in production).
 * Without it, the browser's own host on the server's default port, so phones on the same
 * network reach the laptop's server without extra setup.
 */
export function serverUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_BEEPBEEP_WS_URL;
  if (fromEnv) return fromEnv;
  if (typeof window === "undefined") return "ws://localhost:3000/ws";
  const scheme = window.location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${window.location.hostname}:3000/ws`;
}
