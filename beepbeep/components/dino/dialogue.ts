import type { DinoSpecies, HangoutTurn } from "./types";

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export interface DialogueContext {
  hostName: string;
  hostSpecies: DinoSpecies;
  hostBattery: number | null;
  hostPlatform: string | null;
  visitorName: string;
  visitorSpecies: DinoSpecies;
  visitorBattery: number | null;
  visitorPlatform: string | null;
}

/**
 * Generates a witty, sensor-aware Spanish conversation between two dinos hanging out on one screen.
 * Incorporates real phone battery, platform and species personality when present.
 */
export function buildHangoutScript(ctx: DialogueContext): HangoutTurn[] {
  const turns: HangoutTurn[] = [];

  // 1. Arrival greeting
  const greetings = [
    `¡Buenas ${ctx.hostName}! Me crucé por el puente`,
    `¡Che ${ctx.hostName}! Qué lindo tu patio`,
    `¡Al fin nos pegaron! ¿Todo bien ${ctx.hostName}?`,
    `¡Acá llegué! ¿Sale un matecito?`,
  ];
  turns.push({ speaker: "visitor", text: pick(greetings), emote: "wave" });

  // 2. Host welcome
  const welcomes = [
    `¡${ctx.visitorName}! Pasá, ponete cómodo`,
    `¡Qué alegría verte! Te escuché por BeepBeep`,
    `¡Por fin visitas! Abramos el cofre`,
    `¡Crack ${ctx.visitorName}! Mirá qué pastito tengo`,
  ];
  turns.push({ speaker: "host", text: pick(welcomes), emote: "heart", kick: true });

  // 3. Real sensor / telemetry banter!
  if (ctx.hostBattery !== null && ctx.hostBattery < 0.28) {
    const pct = Math.round(ctx.hostBattery * 100);
    turns.push({
      speaker: "visitor",
      text: `Che, tenés ${pct}% de bata... ¡traigo energía!`,
      emote: "star",
    });
    turns.push({
      speaker: "host",
      text: `¡Gracias! Estaba medio dormido`,
      emote: "heart",
    });
  } else if (ctx.visitorBattery !== null && ctx.visitorBattery < 0.28) {
    const pct = Math.round(ctx.visitorBattery * 100);
    turns.push({
      speaker: "host",
      text: `¿Venís con ${pct}% de batería? ¡Descansá acá!`,
      emote: "heart",
    });
    turns.push({
      speaker: "visitor",
      text: `¡De una! Me salvaste la siesta`,
      emote: "music",
    });
  } else if (ctx.hostPlatform && ctx.hostPlatform.length <= 24) {
    turns.push({
      speaker: "visitor",
      text: `Qué nave este ${ctx.hostPlatform}, corre joya`,
      emote: "star",
    });
    turns.push({
      speaker: "host",
      text: `¡Y sin GPS ni Bluetooth! Puro sonido`,
      emote: "music",
      kick: true,
    });
  } else {
    const midBanter: [string, string][] = [
      ["¿Escuchaste el chirp? ¡BEEP BEEP!", "¡Jaja sí! Me vibraron hasta las escamas"],
      ["¡Traje monedas del otro celu!", "¡Vamooo! Vamos a juntar más"],
      ["Qué flash cruzar de pantalla en vivo", "¡Chocá esos cinco prehistóricos!"],
      ["Si nos inclinan nos vamos rodando", "¡Jaja agarrate del árbol!"],
    ];
    const [lineA, lineB] = pick(midBanter);
    turns.push({ speaker: "visitor", text: lineA, emote: "music" });
    turns.push({ speaker: "host", text: lineB, emote: "heart", kick: true });
  }

  // 4. Shared celebration moment
  const endings = [
    "¡Aguante Ship BA!",
    "¡Dinos acústicos al poder!",
    "¡Qué bien se está acá!",
    "¡Si nos separan vuelvo corriendo!",
  ];
  turns.push({ speaker: "visitor", text: pick(endings), emote: "heart", kick: true });

  return turns;
}

export function randomCuriousLine(neighborName: string, distCm: number): string {
  const cm = Math.round(distCm);
  const lines = [
    `¿Sos vos ${neighborName}? (${cm} cm)`,
    `¡Eh! ¡Acercate un poco más!`,
    `¡Te veo del otro lado!`,
    `¡Pegá los celus así cruzo!`,
    `¡${neighborName}! ¡A ${cm} cm!`,
  ];
  return pick(lines);
}

export function randomSensorLine(
  kind:
    | "shake"
    | "tilt"
    | "sleep"
    | "wake"
    | "upside"
    | "spin"
    | "chirp"
    | "pet"
    | "snack"
    | "chest"
    | "lowBattery"
    | "return",
): string {
  const map: Record<typeof kind, readonly string[]> = {
    shake: ["¡TERREMOTO!", "¡Pará que me mareo!", "¡Uyy se cayeron monedas!", "¡Temblor jurásico!"],
    tilt: ["¡Wiiii me resbalo!", "¡Ey, enderezá el celu!", "¡Surf en el pasto!"],
    sleep: ["Zzz... qué siestón", "A mimir...", "Zzz..."],
    wake: ["¡Buen día!", "¡Uy me desperté!", "¡A explorar!"],
    upside: ["¡Estoy al revés!", "¡Todo patas arriba!"],
    spin: ["¡Vueltita!", "¡Mirá qué trompo!"],
    chirp: ["♪ ¡Beep Beep!", "¡Onda acústica!", "♪ ¡Ping!"],
    pet: ["¡Jeje qué lindo!", "¡Más mimos!", "¡Rawr feliz!", "¡Gracias amigo!"],
    snack: ["¡Ñam ñam!", "¡Qué rico!", "¡Dame otra!"],
    chest: ["¡Tesoro jurásico!", "¡Monedas gratis!", "¡Jackpot!"],
    lowBattery: ["Batería baja... *bostezo*", "Necesito un cargador..."],
    return: ["¡Nos vemos!", "¡Vuelvo a mi celu!", "¡Qué linda visita!"],
  };
  return pick(map[kind]);
}
