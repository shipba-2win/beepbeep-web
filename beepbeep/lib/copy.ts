import type { DeviceState } from "./types";

export const copy = {
  appName: "BeepBeep",
  state: {
    connecting: "Conectando",
    ready: "Listo",
    reconnecting: "Reconectándose",
    lost: "Sin conexión",
  } satisfies Record<DeviceState, string>,
  noSignal: "sin señal",
  unplaced: "Sin posición",
  unplacedHint: "Faltan mediciones para ubicarlo",
  session: "Sesión",
  devices: "Dispositivos",
  distances: "Distancias",
  size: "Tamaño",
  tilt: "Inclinación",
  heading: "Giro",
  copyLink: "Copiar link",
  copied: "Link copiado",
  topView: "Vista superior",
  noWebgl: "Este navegador no pudo iniciar gráficos 3D (WebGL). Probá con otro navegador.",
  emptyTitle: "Nadie se unió todavía",
  emptyBody: "Compartí el código para empezar.",
  dev: {
    title: "Simulador",
    addPhone: "Agregar celular",
    remove: "Quitar",
    drop: "Cortar conexión",
    motion: "Movimiento automático",
    blockPair: "Perder distancia",
  },
};
