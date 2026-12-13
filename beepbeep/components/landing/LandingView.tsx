"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AcousticRippleGrid } from "@/components/bits/AcousticRippleGrid";
import { BlurText } from "@/components/bits/BlurText";
import { DecryptedText } from "@/components/bits/DecryptedText";
import {
  ArrowRightIcon,
  Cube3DIcon,
  DinoIcon,
  FactoryIcon,
  HostRadarIcon,
  LiquidOrbsIcon,
  MonitorIcon,
  PhoneSensorIcon,
  PlusIcon,
  WavePulseIcon,
} from "@/components/bits/Icons";
import { SpotlightCard } from "@/components/bits/SpotlightCard";
import { StarBorder } from "@/components/bits/StarBorder";
import { JoinForm } from "@/components/JoinForm";
import { RoomPlate } from "@/components/RoomPlate";
import { Mark } from "@/components/ui/Mark";
import { copy } from "@/lib/copy";
import { createSession } from "@/lib/motion/MotionClient";
import { rememberSession, useLastSession } from "@/lib/sessionMemory";

const PIPELINE = [
  {
    step: "01",
    title: "Chirp acústico",
    metric: "Browser Mic + Speaker",
    body: "Cada equipo emite un pulso sonoro breve que los demás captan por micrófono. Sin GPS, sin Bluetooth y sin permisos de cámara.",
  },
  {
    step: "02",
    title: "Triangulación MDS",
    metric: "Matriz par a par · cm",
    body: "Las distancias medidas entre cada par alimentan un solver MDS con refinamiento de estrés. Si falta una señal, se muestra honesta como «sin señal».",
  },
  {
    step: "03",
    title: "Orientación en 3D",
    metric: "Cuaterniones · 20 Hz",
    body: "El giroscopio y acelerómetro de cada celular inclinan su modelo 3D a tamaño milimétrico real sobre la mesa en vivo.",
  },
];

const MATRIX_NODES = ["ThinkPad", "iPhone 17", "Xiaomi 14", "iPhone 14"];
const MATRIX_CM: (number | null)[][] = [
  [null, 52.7, 48.4, 61.2],
  [52.7, null, 58.5, 54.7],
  [48.4, 58.5, null, null],
  [61.2, 54.7, null, null],
];

export function LandingView() {
  const router = useRouter();
  const lastSession = useLastSession();
  const activeCode = lastSession ?? "DEMO42";
  const [hoveredPair, setHoveredPair] = useState<[number, number] | null>([0, 1]);

  const launchNewHost = () => {
    createSession()
      .then((fresh) => {
        rememberSession(fresh);
        router.push(`/s/${fresh}`);
      })
      .catch(() => {});
  };

  return (
    <div className="relative h-dvh overflow-y-auto bg-ink-0 text-text">
      {/* Top sticky navigation header */}
      <header className="sticky top-0 z-40 border-b border-line bg-ink-0/92 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-4 px-5">
          <Link href="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
            <Mark size={18} />
            <span>{copy.appName}</span>
            <span className="hidden items-end gap-[2px] pl-1 sm:inline-flex" aria-hidden>
              {[0.5, 0.9, 0.65, 1, 0.45].map((h, i) => (
                <span
                  key={i}
                  className="acoustic-bar block w-[2px] rounded-full bg-signal"
                  style={{ height: `${Math.round(h * 11)}px`, animationDelay: `${i * 140}ms` }}
                />
              ))}
            </span>
          </Link>

          <nav className="hidden items-center gap-6 text-[13px] text-text-dim md:flex" aria-label="Secciones">
            <Link href="/industrial" className="inline-flex items-center gap-1.5 font-semibold text-signal transition-opacity hover:opacity-85">
              <FactoryIcon size={15} />
              Planta Segura
            </Link>
            <Link href="/dino" className="inline-flex items-center gap-1.5 transition-colors hover:text-text">
              <DinoIcon size={15} />
              Dino
            </Link>
            <Link href="/radar" className="inline-flex items-center gap-1.5 transition-colors hover:text-text">
              <LiquidOrbsIcon size={14} />
              Radar Líquido
            </Link>
            <a href="#como-funciona" className="transition-colors hover:text-text">
              Cómo funciona
            </a>
            <Link href="/models" className="transition-colors hover:text-text">
              Modelos 3D
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href={`/monitor?code=${activeCode}`}
              className="hidden h-9 items-center gap-1.5 rounded-[7px] border border-line bg-ink-1 px-3 text-[12px] font-medium text-text-dim transition-colors hover:border-line-strong hover:text-text sm:inline-flex"
            >
              <MonitorIcon size={14} className="text-signal" />
              Monitoreo
            </Link>
            <button
              type="button"
              onClick={launchNewHost}
              className="inline-flex h-9 items-center gap-1.5 rounded-[7px] bg-signal px-3.5 text-[12px] font-semibold text-ink-0 transition-opacity hover:opacity-90"
            >
              <PlusIcon size={14} />
              Nueva sesión
            </button>
          </div>
        </div>
      </header>

      {/* HERO SECTION backed by interactive React Bits AcousticRippleGrid */}
      <section className="relative overflow-hidden border-b border-line">
        <div className="absolute inset-0">
          <AcousticRippleGrid gap={34} ambientPings interactive />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_25%_35%,transparent_0%,rgba(8,10,13,0.72)_68%,rgba(8,10,13,0.96)_100%)]"
          />
        </div>

        <div className="relative z-10 mx-auto grid max-w-[1200px] items-center gap-10 px-5 pb-16 pt-12 lg:grid-cols-[minmax(0,470px)_1fr] lg:gap-14 lg:pb-24 lg:pt-16">
          <div className="space-y-7">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-line-strong bg-ink-1 px-3.5 py-1.5 text-[12px]">
              <span className="state-dot" data-state="ready" aria-hidden />
              <DecryptedText
                text={copy.home.subtitle}
                className="num text-[11px] text-text-dim"
                speedMs={24}
                animateOnHover
              />
            </div>

            <div className="space-y-4">
              <h1 className="text-[36px] font-semibold leading-[1.06] tracking-[-0.03em] text-text sm:text-[48px]">
                <BlurText text={copy.home.title} />
              </h1>
              <p className="max-w-[46ch] text-[15px] leading-relaxed text-text-dim">
                {copy.home.body}
              </p>
            </div>

            <JoinForm />

            {/* Live factual hardware capabilities strip */}
            <dl className="grid max-w-[440px] grid-cols-3 gap-3 border-t border-line pt-5 text-[12px]">
              <div>
                <dt className="text-text-faint">Resolución</dt>
                <dd className="num mt-0.5 text-[15px] font-medium text-text">cm reales</dd>
              </div>
              <div>
                <dt className="text-text-faint">Orientación</dt>
                <dd className="num mt-0.5 text-[15px] font-medium text-text">20 Hz vivo</dd>
              </div>
              <div>
                <dt className="text-text-faint">Hardware</dt>
                <dd className="num mt-0.5 text-[15px] font-medium text-signal">100% Web</dd>
              </div>
            </dl>
          </div>

          <SpotlightCard className="bg-ink-1/95 shadow-[0_24px_80px_rgba(0,0,0,0.55)]">
            <RoomPlate />
          </SpotlightCard>
        </div>
      </section>

      {/* ROLE SWITCHER MAGIC BENTO (#modos) */}
      <section id="modos" className="mx-auto max-w-[1200px] px-5 py-16 lg:py-24">
        <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="space-y-2">
            <h2 className="text-[26px] font-semibold tracking-tight sm:text-[32px]">
              {copy.home.rolesTitle}
            </h2>
            <p className="max-w-[56ch] text-[14px] text-text-dim">{copy.home.rolesBody}</p>
          </div>
          <span className="num inline-flex items-center gap-2 self-start rounded-[8px] border border-line bg-ink-1 px-3 py-1.5 text-[12px] text-text-dim md:self-auto">
            Atajo global <kbd className="rounded bg-ink-2 px-1.5 py-0.5 text-signal">⌘K</kbd>
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-12">
          {/* Featured Spotlight Card: Industrial Safety 3D Demo */}
          <SpotlightCard className="border-signal/60 bg-ink-1 lg:col-span-12">
            <div className="flex flex-col justify-between gap-6 p-6 md:flex-row md:items-center">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-signal/60 bg-signal/15 text-signal">
                    <FactoryIcon size={21} />
                  </span>
                  <span className="num rounded-full border border-signal/50 bg-signal/15 px-2.5 py-0.5 text-[11px] font-semibold text-signal">
                    Nuevo · Seguridad Industrial 3D
                  </span>
                </div>
                <h3 className="pt-1 text-[24px] font-semibold">Planta Segura · Proximidad acústica en fábricas</h3>
                <p className="max-w-[70ch] text-[13px] leading-relaxed text-text-dim">
                  La misma triangulación centimétrica de celulares en 3D llevada a una nave industrial: una celda robótica CNC monitorea en vivo a qué distancia está el celular de cada operador. Al entrar en zona de precaución baja a velocidad colaborativa (25%) y apaga el láser; al cruzar el límite crítico ejecuta parada segura (E-Stop, 0 RPM) y activa fail-safe si se pierde la señal.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                <Link
                  href="/industrial"
                  className="inline-flex h-11 items-center gap-2 rounded-[8px] bg-signal px-5 text-[13px] font-semibold text-ink-0 transition-opacity hover:opacity-90"
                >
                  <FactoryIcon size={16} />
                  Abrir Planta Segura
                </Link>
              </div>
            </div>
          </SpotlightCard>

          {/* Flagship Hackathon Demo Spotlight Card: Dino Tamagotchi */}
          <SpotlightCard className="border-signal/60 bg-ink-1 lg:col-span-12">
            <div className="flex flex-col justify-between gap-6 p-6 md:flex-row md:items-center">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-signal/60 bg-signal/15 text-signal">
                    <DinoIcon size={21} />
                  </span>
                  <span className="num rounded-full border border-signal/50 bg-signal/15 px-2.5 py-0.5 text-[11px] font-semibold text-signal">
                    Demo Principal · Multi-Celular Pixel Art
                  </span>
                </div>
                <h3 className="pt-1 text-[24px] font-semibold">Dino Tamagotchi · Dinos que cruzan de pantalla</h3>
                <p className="max-w-[70ch] text-[13px] leading-relaxed text-text-dim">
                  Cada celular conectado genera su propio prado pixel-art con su dinosaurio. Reaccionan a la inclinación, sacudidas, batería y pulsos acústicos. Cuando acercás dos celulares se corren al borde y se quedan mirando; al pegarlos, se abre un puente de madera y uno cruza físicamente a la pantalla del otro para charlar y festejar juntos.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                <Link
                  href="/dino"
                  className="inline-flex h-11 items-center gap-2 rounded-[8px] bg-signal px-5 text-[13px] font-semibold text-ink-0 transition-opacity hover:opacity-90"
                >
                  <DinoIcon size={16} />
                  Abrir Dino Demo
                </Link>
                <Link
                  href="/dino?mode=phone"
                  className="inline-flex h-11 items-center gap-2 rounded-[8px] border border-line-strong bg-ink-2 px-4 text-[13px] font-medium text-text transition-colors hover:border-signal/60 hover:text-signal"
                >
                  Mi Celu
                </Link>
              </div>
            </div>
          </SpotlightCard>

          {/* Featured full-width Spotlight Card: Liquid Glass Proximity Radar */}
          <SpotlightCard className="border-signal/35 lg:col-span-12">
            <div className="flex flex-col justify-between gap-6 p-6 md:flex-row md:items-center">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-signal/45 bg-signal/15 text-signal">
                    <LiquidOrbsIcon size={20} />
                  </span>
                  <span className="num rounded-full border border-signal/40 bg-signal/10 px-2.5 py-0.5 text-[11px] font-medium text-signal">
                    Nuevo · Liquid Glass WebGL
                  </span>
                </div>
                <h3 className="pt-1 text-[22px] font-semibold">Radar Líquido de Proximidad · Mapa estilo Minecraft</h3>
                <p className="max-w-[68ch] text-[13px] leading-relaxed text-text-dim">
                  Burbujas de vidrio líquido que refractan la grilla, chocan y se fusionan con dispersión prismática al acercarte a otro dispositivo. Los equipos fuera de tu campo visual aparecen como puntos punteados con color, nombre y flecha sobre los bordes del celular para que camines hacia ellos.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                <Link
                  href="/radar"
                  className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-signal px-5 text-[13px] font-semibold text-ink-0 transition-opacity hover:opacity-90"
                >
                  <LiquidOrbsIcon size={16} />
                  Abrir Radar Líquido
                </Link>
              </div>
            </div>
          </SpotlightCard>

          {/* Card 1: Host (wide) */}
          <SpotlightCard className="lg:col-span-7">
            <div className="flex h-full flex-col justify-between gap-6 p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-signal/40 bg-signal/12 text-signal">
                    <HostRadarIcon size={20} />
                  </span>
                  <h3 className="pt-1 text-[20px] font-semibold">Modo Host · Mapa 3D</h3>
                  <p className="max-w-[44ch] text-[13px] text-text-dim">
                    Corré la sesión desde la notebook. Invitá celulares con QR, cambiá entre 5 cámaras 3D (Perspectiva, Superior, Lateral, Seguir, Orbitar) y observá cada chirp en tiempo real.
                  </p>
                </div>
                <span className="num shrink-0 rounded-[6px] border border-signal/35 bg-signal/10 px-2.5 py-1 text-[11px] text-signal">
                  /s/{activeCode}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={launchNewHost}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[7px] bg-signal px-4 text-[13px] font-semibold text-ink-0 transition-opacity hover:opacity-90"
                >
                  <PlusIcon size={14} />
                  Crear sala nueva
                </button>
                <Link
                  href={`/s/${activeCode}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[7px] border border-line-strong bg-ink-2 px-3.5 text-[13px] text-text transition-colors hover:border-signal/60 hover:text-signal"
                >
                  Abrir {activeCode}
                  <ArrowRightIcon size={14} />
                </Link>
              </div>
            </div>
          </SpotlightCard>

          {/* Card 2: Monitoreo */}
          <SpotlightCard className="lg:col-span-5">
            <Link href={`/monitor?code=${activeCode}`} className="flex h-full flex-col justify-between gap-6 p-6">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-line-strong bg-ink-2 text-signal">
                    <MonitorIcon size={20} />
                  </span>
                  <span className="num rounded-[6px] border border-line bg-ink-0 px-2.5 py-1 text-[11px] text-text-dim">
                    /monitor
                  </span>
                </div>
                <h3 className="pt-1 text-[20px] font-semibold">Centro de Monitoreo</h3>
                <p className="text-[13px] text-text-dim">
                  Escena 3D + matriz completa de distancias en cm + horizontes artificiales por dispositivo en una sola pantalla de control.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-signal">
                Entrar a Monitoreo
                <ArrowRightIcon size={14} className="transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          </SpotlightCard>

          {/* Card 3: Celular */}
          <SpotlightCard className="lg:col-span-6">
            <Link
              href={activeCode === "DEMO42" ? "/phone" : `/phone?code=${activeCode}`}
              className="flex h-full flex-col justify-between gap-6 p-6"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-line-strong bg-ink-2 text-signal">
                    <PhoneSensorIcon size={20} />
                  </span>
                  <span className="num rounded-[6px] border border-line bg-ink-0 px-2.5 py-1 text-[11px] text-text-dim">
                    /phone · 20 Hz
                  </span>
                </div>
                <h3 className="pt-1 text-[20px] font-semibold">Modo Celular · Peer</h3>
                <p className="text-[13px] text-text-dim">
                  Pensado para pantallas táctiles. Conectá tu teléfono con el código de 6 letras, mantené la pantalla activa y mirá tu horizonte artificial e inclinación en vivo.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text group-hover:text-signal">
                Abrir vista Celular
                <ArrowRightIcon size={14} className="transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          </SpotlightCard>

          {/* Card 4: Modelos 3D */}
          <SpotlightCard className="lg:col-span-6">
            <Link href="/models" className="flex h-full flex-col justify-between gap-6 p-6">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-line-strong bg-ink-2 text-signal">
                    <Cube3DIcon size={20} />
                  </span>
                  <span className="num rounded-[6px] border border-line bg-ink-0 px-2.5 py-1 text-[11px] text-text-dim">
                    /models · 5 equipos
                  </span>
                </div>
                <h3 className="pt-1 text-[20px] font-semibold">Catálogo de Modelos 3D</h3>
                <p className="text-[13px] text-text-dim">
                  Inspeccioná cada modelo procedural a escala milimétrica real: iPhone 17, iPhone 14, Xiaomi 14, Tablet y ThinkPad con iluminación de estudio.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text group-hover:text-signal">
                Explorar modelos 3D
                <ArrowRightIcon size={14} className="transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          </SpotlightCard>
        </div>
      </section>

      {/* HOW IT WORKS + INTERACTIVE DISTANCE MATRIX PREVIEW (#como-funciona) */}
      <section id="como-funciona" className="border-t border-line bg-ink-1/40">
        <div className="mx-auto max-w-[1200px] px-5 py-16 lg:py-24">
          <div className="mb-10 max-w-[60ch] space-y-2">
            <h2 className="text-[26px] font-semibold tracking-tight sm:text-[32px]">
              {copy.home.howTitle}
            </h2>
            <p className="text-[14px] text-text-dim">{copy.home.howBody}</p>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {PIPELINE.map((item) => (
              <SpotlightCard key={item.step} className="bg-ink-1">
                <div className="flex h-full flex-col justify-between gap-5 p-6">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="num text-[12px] font-semibold text-signal">{item.step}</span>
                      <span className="num rounded-[5px] border border-line bg-ink-0 px-2 py-0.5 text-[11px] text-text-dim">
                        {item.metric}
                      </span>
                    </div>
                    <h3 className="text-[18px] font-semibold">{item.title}</h3>
                    <p className="text-[13px] leading-relaxed text-text-dim">{item.body}</p>
                  </div>
                </div>
              </SpotlightCard>
            ))}
          </div>

          {/* Interactive Distance Matrix showcase */}
          <SpotlightCard className="mt-6 bg-ink-1">
            <div className="grid gap-6 p-6 lg:grid-cols-[minmax(0,320px)_1fr] lg:items-center">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2 text-[12px] font-medium text-signal">
                  <WavePulseIcon size={15} />
                  Incertidumbre honesta
                </div>
                <h3 className="text-[20px] font-semibold">Matriz par a par en vivo</h3>
                <p className="text-[13px] leading-relaxed text-text-dim">
                  Cada celda refleja la distancia acústica real en centímetros. Cuando un par pierde línea de sonido, BeepBeep nunca inventa ni interpola: marca el vínculo como <span className="num text-lost">sin señal</span>.
                </p>
                {hoveredPair && (
                  <div className="rounded-[8px] border border-line bg-ink-0 px-3.5 py-2.5 text-[12px]">
                    <span className="text-text-faint">Par inspeccionado: </span>
                    <span className="font-medium text-text">
                      {MATRIX_NODES[hoveredPair[0]]} ↔ {MATRIX_NODES[hoveredPair[1]]}
                    </span>
                    <span className="num ml-2 font-semibold text-signal">
                      {MATRIX_CM[hoveredPair[0]][hoveredPair[1]] !== null
                        ? `${MATRIX_CM[hoveredPair[0]][hoveredPair[1]]?.toFixed(1)} cm`
                        : copy.noSignal}
                    </span>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] border-collapse text-[12px]">
                  <thead>
                    <tr>
                      <th className="p-2 text-left font-normal text-text-faint">Equipo</th>
                      {MATRIX_NODES.map((n) => (
                        <th key={n} className="p-2 text-right font-medium text-text-dim">
                          {n}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {MATRIX_NODES.map((rowName, r) => (
                      <tr key={rowName} className="border-t border-line">
                        <th className="p-2 text-left font-medium text-text">{rowName}</th>
                        {MATRIX_NODES.map((colName, c) => {
                          const cm = MATRIX_CM[r][c];
                          const isDiag = r === c;
                          const isHighlighted =
                            hoveredPair &&
                            ((hoveredPair[0] === r && hoveredPair[1] === c) ||
                              (hoveredPair[0] === c && hoveredPair[1] === r));
                          return (
                            <td
                              key={colName}
                              onMouseEnter={() => !isDiag && setHoveredPair([r, c])}
                              className={`num p-2 text-right transition-colors ${
                                isDiag
                                  ? "text-text-faint/40"
                                  : isHighlighted
                                    ? "rounded-[6px] bg-signal/15 font-semibold text-signal"
                                    : cm === null
                                      ? "text-lost"
                                      : "text-text-dim hover:bg-ink-2"
                              }`}
                            >
                              {isDiag ? "—" : cm === null ? copy.noSignal : `${cm.toFixed(1)} cm`}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </SpotlightCard>
        </div>
      </section>

      {/* BOTTOM CTA + FOOTER */}
      <footer className="border-t border-line pb-28 pt-14">
        <div className="mx-auto max-w-[1200px] px-5">
          <div className="flex flex-col items-start justify-between gap-6 rounded-[14px] border border-line-strong bg-ink-1 p-7 sm:flex-row sm:items-center">
            <div className="space-y-1.5">
              <h2 className="text-[22px] font-semibold">¿Listo para mapear la mesa?</h2>
              <p className="text-[13px] text-text-dim">
                Abrí el simulador 3D en un clic o iniciá una sesión real con tu celular.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <StarBorder speedSec={4.5}>
                <button
                  type="button"
                  onClick={launchNewHost}
                  className="inline-flex h-10 items-center gap-2 rounded-[7.5px] bg-signal px-5 text-[13px] font-semibold text-ink-0 transition-opacity hover:opacity-90"
                >
                  <PlusIcon size={15} />
                  Crear sesión Host
                </button>
              </StarBorder>
              <Link
                href="/monitor"
                className="inline-flex h-[43px] items-center gap-2 rounded-[9px] border border-line-strong bg-ink-2 px-4 text-[13px] font-medium text-text transition-colors hover:border-signal/60 hover:text-signal"
              >
                <MonitorIcon size={15} />
                Centro de Monitoreo
              </Link>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 text-[12px] text-text-faint">
            <span className="flex items-center gap-2 text-text-dim">
              <Mark size={14} />
              {copy.appName} · Triangulación acústica en el navegador
            </span>
            <div className="flex flex-wrap items-center gap-5">
              <Link href="/s/DEMO42" className="hover:text-text">
                Host Demo
              </Link>
              <Link href="/monitor" className="hover:text-text">
                Monitoreo
              </Link>
              <Link href="/phone" className="hover:text-text">
                Celular
              </Link>
              <Link href="/models" className="hover:text-text">
                Modelos 3D
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
