"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  CommandIcon,
  Cube3DIcon,
  DinoIcon,
  FactoryIcon,
  HomeIcon,
  HostRadarIcon,
  LiquidOrbsIcon,
  MonitorIcon,
  PhoneSensorIcon,
} from "@/components/bits/Icons";
import { rememberSession, useLastSession } from "@/lib/sessionMemory";
import { CommandPalette } from "./CommandPalette";

interface DockItem {
  id: string;
  label: string;
  shortLabel: string;
  href: string;
  active: boolean;
  icon: typeof HomeIcon;
}

/**
 * Floating kinetic navigation dock inspired by React Bits' Dock & Pill Nav.
 * Keeps Host, Monitor, Phone, Models and Home one click away across the whole app,
 * automatically preserving the active session code as you switch roles.
 */
export function NavigationDock() {
  const pathname = usePathname();
  const lastSession = useLastSession();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mouseX, setMouseX] = useState<number | null>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  // Remember session code whenever user visits /s/[code]
  useEffect(() => {
    const match = pathname.match(/^\/s\/([A-Za-z0-9]+)/);
    if (match?.[1]) rememberSession(match[1].toUpperCase());
  }, [pathname]);

  // Global Cmd/Ctrl+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const routeCodeMatch = pathname.match(/^\/s\/([A-Za-z0-9]+)/);
  const activeCode = routeCodeMatch?.[1]?.toUpperCase() ?? lastSession ?? "DEMO42";

  const items: DockItem[] = [
    {
      id: "home",
      label: "Inicio",
      shortLabel: "Inicio",
      href: "/",
      active: pathname === "/",
      icon: HomeIcon,
    },
    {
      id: "industrial",
      label: "Planta Segura · Industrial",
      shortLabel: "Planta",
      href: activeCode === "DEMO42" ? "/industrial" : `/industrial?code=${activeCode}`,
      active: pathname.startsWith("/industrial"),
      icon: FactoryIcon,
    },
    {
      id: "dino",
      label: "Dino Tamagotchi",
      shortLabel: "Dino",
      href: activeCode === "DEMO42" ? "/dino" : `/dino?code=${activeCode}`,
      active: pathname.startsWith("/dino"),
      icon: DinoIcon,
    },
    {
      id: "radar",
      label: "Radar Líquido",
      shortLabel: "Radar",
      href: activeCode === "DEMO42" ? "/radar" : `/radar?code=${activeCode}`,
      active: pathname.startsWith("/radar"),
      icon: LiquidOrbsIcon,
    },
    {
      id: "host",
      label: `Host · ${activeCode}`,
      shortLabel: "Host",
      href: `/s/${activeCode}`,
      active: pathname.startsWith("/s/"),
      icon: HostRadarIcon,
    },
    {
      id: "monitor",
      label: "Monitoreo",
      shortLabel: "Monitor",
      href: `/monitor?code=${activeCode}`,
      active: pathname.startsWith("/monitor"),
      icon: MonitorIcon,
    },
    {
      id: "phone",
      label: "Celular",
      shortLabel: "Celular",
      href: activeCode === "DEMO42" ? "/phone" : `/phone?code=${activeCode}`,
      active: pathname.startsWith("/phone"),
      icon: PhoneSensorIcon,
    },
    {
      id: "models",
      label: "Modelos 3D",
      shortLabel: "3D",
      href: "/models",
      active: pathname.startsWith("/models"),
      icon: Cube3DIcon,
    },
  ];

  // In phone mode (/phone), the phone's own Dino | Proximidad | Horizonte switcher owns the bottom edge.
  if (pathname.startsWith("/phone")) return null;

  const hideOnMobile = pathname.startsWith("/dino") || pathname.startsWith("/radar");

  return (
    <>
      <nav
        aria-label="Navegación entre modos"
        className={`pointer-events-none fixed inset-x-0 bottom-3 z-[70] justify-center px-3 ${
          hideOnMobile ? "hidden md:flex" : "flex"
        }`}
      >
        <div
          ref={dockRef}
          onMouseMove={(e) => setMouseX(e.clientX)}
          onMouseLeave={() => setMouseX(null)}
          className="pointer-events-auto flex items-end gap-1 rounded-[14px] border border-line-strong bg-ink-1/95 p-1.5 shadow-[0_14px_44px_rgba(0,0,0,0.65)]"
        >
          {items.map((item) => (
            <DockButton key={item.id} item={item} mouseX={mouseX} />
          ))}

          <span className="mx-1 mb-2.5 hidden h-5 w-px bg-line sm:block" aria-hidden />

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Abrir navegación rápida (Ctrl+K)"
            className="group relative flex h-11 items-center gap-2 rounded-[10px] border border-line bg-ink-2 px-3 text-[12px] text-text-dim transition-colors duration-150 hover:border-signal/60 hover:text-text"
          >
            <CommandIcon size={15} className="text-signal" />
            <span className="hidden sm:inline">Cambiar</span>
            <kbd className="num hidden rounded-[4px] border border-line bg-ink-0 px-1.5 py-0.5 text-[10px] text-text-faint md:inline">
              ⌘K
            </kbd>
          </button>
        </div>
      </nav>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </>
  );
}

function DockButton({ item, mouseX }: { item: DockItem; mouseX: number | null }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const Icon = item.icon;
  const [scale, setScale] = useState(1);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (mouseX === null || !ref.current) {
      setScale(1);
      return;
    }
    const rect = ref.current.getBoundingClientRect();
    const center = rect.left + rect.width / 2;
    const dist = Math.abs(mouseX - center);
    const maxDist = 115;
    if (dist > maxDist) {
      setScale(1);
    } else {
      const t = 1 - dist / maxDist;
      setScale(1 + t * t * 0.22);
    }
  }, [mouseX]);

  const lift = (scale - 1) * 18;

  return (
    <Link
      ref={ref}
      href={item.href}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-current={item.active ? "page" : undefined}
      style={{
        transform: `translateY(${-lift.toFixed(1)}px) scale(${scale.toFixed(3)})`,
      }}
      className={`group relative flex h-11 min-w-[48px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-2.5 transition-[background-color,color,border-color] duration-150 will-change-transform sm:min-w-[68px] sm:flex-row sm:gap-2 sm:px-3 ${
        item.active
          ? "border border-signal/50 bg-signal/15 text-signal"
          : "border border-transparent text-text-dim hover:bg-ink-2 hover:text-text"
      }`}
    >
      <Icon size={17} />
      <span className="text-[10px] font-medium leading-none sm:text-[12px]">{item.shortLabel}</span>

      {/* Active precision dot */}
      {item.active && (
        <span
          aria-hidden
          className="absolute -bottom-0.5 left-1/2 h-[3px] w-4 -translate-x-1/2 rounded-full bg-signal"
        />
      )}

      {/* Floating hover tooltip on desktop */}
      {hovered && (
        <span
          role="tooltip"
          className="pointer-events-none absolute -top-9 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-[6px] border border-line-strong bg-ink-0 px-2.5 py-1 text-[11px] font-medium text-text shadow-lg sm:block"
        >
          {item.label}
        </span>
      )}
    </Link>
  );
}
