"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

const Showcase = dynamic(() => import("@/components/models/Showcase").then((m) => m.Showcase), { ssr: false });

export default function ModelsPage() {
  const [spin, setSpin] = useState(false);
  return (
    <main className="relative h-dvh w-screen">
      <Showcase spin={spin} />
      <button
        type="button"
        aria-pressed={spin}
        onClick={() => setSpin((s) => !s)}
        className="absolute left-4 top-4 h-9 rounded-[6px] border border-line bg-ink-1 px-3 text-[13px] transition-colors duration-150 hover:border-line-strong"
      >
        Girar
      </button>
    </main>
  );
}
