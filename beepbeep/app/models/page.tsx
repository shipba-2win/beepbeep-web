"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { Mark } from "@/components/ui/Mark";
import { copy } from "@/lib/copy";
import { MODELS } from "@/lib/devices";

const Showcase = dynamic(() => import("@/components/models/Showcase").then((m) => m.Showcase), { ssr: false });

const MODEL_LIST = Object.values(MODELS);

export default function ModelsPage() {
  const [spin, setSpin] = useState(true);

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-ink-0">
      <Showcase spin={spin} />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-3 p-4">
        <header className="pointer-events-auto flex items-center gap-3 rounded-[12px] border border-line-strong bg-ink-1/95 px-4 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.5)]">
          <Link href="/" className="flex items-center gap-2 text-[14px] font-semibold">
            <Mark />
            {copy.appName}
          </Link>
          <span className="h-4 w-px bg-line" aria-hidden />
          <div>
            <h1 className="text-[13px] font-medium leading-tight">Modelos 3D a escala real</h1>
            <p className="text-[11px] text-text-faint">Proporciones físicas en milímetros · arrastrá para orbitar</p>
          </div>
          <span className="h-4 w-px bg-line" aria-hidden />
          <button
            type="button"
            aria-pressed={spin}
            onClick={() => setSpin((s) => !s)}
            className={`h-8 rounded-[7px] border px-3 text-[12px] font-medium transition-colors ${
              spin
                ? "border-signal/60 bg-signal/15 text-signal"
                : "border-line bg-ink-2 text-text-dim hover:border-line-strong hover:text-text"
            }`}
          >
            {spin ? "Girando" : "Girar"}
          </button>
        </header>

        {/* Physical specs pill strip */}
        <div className="pointer-events-auto hidden flex-wrap gap-1.5 rounded-[12px] border border-line bg-ink-1/90 p-2 lg:flex">
          {MODEL_LIST.map((m) => (
            <div key={m.kind} className="rounded-[7px] border border-line bg-ink-2/80 px-2.5 py-1.5 text-[11px]">
              <span className="font-medium text-text">{m.name}</span>
              <span className="num ml-2 text-text-faint">
                {m.sizeMm.w}×{m.sizeMm.h} mm
              </span>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
