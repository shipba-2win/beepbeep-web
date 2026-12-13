/** Mirrors the tokens in app/globals.css for code that cannot read CSS variables (the 3D scene). */
export const colors = {
  ink0: "#080a0d",
  ink1: "#0d1015",
  ink2: "#141921",
  line: "#1f2631",
  lineStrong: "#2c3544",
  text: "#e8edf3",
  textDim: "#97a3b3",
  textFaint: "#677386",
  signal: "#c6f135",
  connecting: "#f2b84b",
  lost: "#ff6b5e",
} as const;

export const stateColor = {
  ready: colors.signal,
  connecting: colors.connecting,
  reconnecting: colors.connecting,
  lost: colors.lost,
} as const;
