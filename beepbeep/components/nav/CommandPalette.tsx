"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRightIcon,
  Cube3DIcon,
  DinoIcon,
  FactoryIcon,
  HomeIcon,
  HostRadarIcon,
  LiquidOrbsIcon,
  MonitorIcon,
  PhoneSensorIcon,
  PlusIcon,
} from "@/components/bits/Icons";
import { Mark } from "@/components/ui/Mark";
import { createSession } from "@/lib/motion/MotionClient";
import { SessionCode } from "@/lib/motion/protocol";
import { rememberSession, useLastSession } from "@/lib/sessionMemory";

const sanitize = (v: string) => v.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 6);

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const router = useRouter();
  const pathname = usePathname();
  const lastSession = useLastSession();
  const [code, setCode] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const effectiveCode = code || lastSession || "DEMO42";
  const validInput = code.length === 0 || code === "DEMO42" || SessionCode.safeParse(code).success;

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const go = (href: string, remember?: string) => {
    if (remember) rememberSession(remember);
    onClose();
    router.push(href);
  };

  const createFreshSession = () => {
    createSession()
      .then((fresh) => {
        rememberSession(fresh);
        onClose();
        router.push(`/s/${fresh}`);
      })
      .catch(() => {});
  };

  const items = [
    {
      id: "industrial",
      label: "Planta Segura · Demo Industrial 3D",
      hint: "Celda robótica CNC que frena o baja velocidad al detectar el celular de un operador cerca",
      badge: pathname === "/industrial" ? "Actual" : "Nuevo",
      icon: FactoryIcon,
      accent: true,
      action: () =>
        go(
          effectiveCode === "DEMO42" ? "/industrial" : `/industrial?code=${effectiveCode}`,
          effectiveCode,
        ),
    },
    {
      id: "dino",
      label: "Dino Tamagotchi · Demo Hackathon",
      hint: "Dinosaurios pixel-art que se miran al acercarse y cruzan de pantalla al pegar celus",
      badge: pathname === "/dino" ? "Actual" : "Demo",
      icon: DinoIcon,
      accent: true,
      action: () => go(effectiveCode === "DEMO42" ? "/dino" : `/dino?code=${effectiveCode}`, effectiveCode),
    },
    {
      id: "new-host",
      label: "Crear nueva sesión Host",
      hint: "Genera un código único y abre el mapa 3D",
      badge: "Nuevo",
      icon: PlusIcon,
      accent: true,
      action: createFreshSession,
    },
    {
      id: "radar",
      label: "Radar Líquido · Proximidad",
      hint: "Burbujas Liquid Glass que se fusionan al acercarse + bordes estilo Minecraft",
      badge: pathname === "/radar" ? "Actual" : "Liquid",
      icon: LiquidOrbsIcon,
      action: () => go(effectiveCode === "DEMO42" ? "/radar" : `/radar?code=${effectiveCode}`, effectiveCode),
    },
    {
      id: "host",
      label: `Abrir Host (${effectiveCode})`,
      hint: "Mapa 3D completo, cámaras, invitaciones QR y panel de dispositivos",
      badge: pathname.startsWith("/s/") ? "Actual" : "Mapa 3D",
      icon: HostRadarIcon,
      action: () => go(`/s/${effectiveCode}`, effectiveCode),
    },
    {
      id: "monitor",
      label: `Abrir Monitoreo (${effectiveCode})`,
      hint: "Matriz de distancias en vivo, horizonte por equipo y radar acústico",
      badge: pathname === "/monitor" ? "Actual" : "Telemetría",
      icon: MonitorIcon,
      action: () => go(`/monitor?code=${effectiveCode}`, effectiveCode),
    },
    {
      id: "phone",
      label: `Modo Celular (${effectiveCode})`,
      hint: "Conectar este equipo como nodo de sensores e inclinación a 20 Hz",
      badge: pathname === "/phone" ? "Actual" : "Peer",
      icon: PhoneSensorIcon,
      action: () => go(`/phone?code=${effectiveCode}`, effectiveCode),
    },
    {
      id: "models",
      label: "Catálogo de Modelos 3D",
      hint: "Inspeccionar iPhone, Android, Tablet y Laptop a escala milimétrica",
      badge: pathname === "/models" ? "Actual" : "3D",
      icon: Cube3DIcon,
      action: () => go("/models"),
    },
    {
      id: "home",
      label: "Volver al Inicio",
      hint: "Landing principal, mesa interactiva y selector de roles",
      badge: pathname === "/" ? "Actual" : "Landing",
      icon: HomeIcon,
      action: () => go("/"),
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center bg-black/70 px-4 pt-[12vh]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Cambiar de rol o sesión"
    >
      <div
        className="w-full max-w-[520px] overflow-hidden rounded-[14px] border border-line-strong bg-ink-1 shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div className="flex items-center gap-2.5 text-[13px] font-medium">
            <Mark size={15} />
            <span>Navegación rápida</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="num rounded-[6px] border border-line bg-ink-2 px-2 py-0.5 text-[11px] text-text-dim transition-colors hover:border-line-strong hover:text-text"
          >
            ESC
          </button>
        </div>

        <div className="border-b border-line bg-ink-0/60 p-3">
          <label className="flex items-center gap-3 rounded-[8px] border border-line bg-ink-2 px-3 py-2 focus-within:border-signal">
            <span className="text-[12px] text-text-dim">Código</span>
            <input
              ref={inputRef}
              value={code}
              onChange={(e) => setCode(sanitize(e.target.value))}
              placeholder={lastSession ?? "DEMO42"}
              autoComplete="off"
              spellCheck={false}
              className="num w-full bg-transparent text-[15px] tracking-[0.22em] text-text outline-none placeholder:text-text-faint"
            />
            {code && (
              <button
                type="button"
                onClick={() => setCode("")}
                className="text-[11px] text-text-dim hover:text-text"
              >
                Limpiar
              </button>
            )}
          </label>
          <p className="mt-1.5 px-1 text-[11px] text-text-faint">
            {validInput
              ? `Las vistas Host, Monitoreo y Celular usarán la sesión ${effectiveCode}.`
              : "Ingresá 6 caracteres válidos (sin I, O, 0 ni 1) o dejalo vacío para usar la sesión actual."}
          </p>
        </div>

        <ul className="max-h-[55vh] divide-y divide-line overflow-y-auto">
          {items.map((item) => {
            const Icon = item.icon;
            const disabled = !validInput && (item.id === "host" || item.id === "monitor" || item.id === "phone");
            return (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={item.action}
                  className="group flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-ink-2 disabled:opacity-40"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border ${
                        item.accent
                          ? "border-signal/40 bg-signal/15 text-signal"
                          : "border-line bg-ink-2 text-text-dim group-hover:border-line-strong group-hover:text-text"
                      }`}
                    >
                      <Icon size={17} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-text">{item.label}</p>
                      <p className="truncate text-[12px] text-text-dim">{item.hint}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`num rounded-[5px] border px-2 py-0.5 text-[11px] ${
                        item.accent
                          ? "border-signal/40 bg-signal/10 text-signal"
                          : "border-line bg-ink-0 text-text-dim"
                      }`}
                    >
                      {item.badge}
                    </span>
                    <ArrowRightIcon
                      size={14}
                      className="text-text-faint transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-signal"
                    />
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
