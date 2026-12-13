"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const CODE_LENGTH = 6;

export function JoinForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const valid = code.length === CODE_LENGTH;

  return (
    <form
      className="w-full max-w-[360px] space-y-4 rounded-[10px] border border-line bg-ink-1 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) router.push(`/s/${code}`);
      }}
    >
      <h1 className="text-[20px] font-medium">Unirse a una sesión</h1>
      <label className="block space-y-2">
        <span className="text-[12px] text-text-dim">Código de sesión</span>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, CODE_LENGTH))}
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          placeholder="ABC123"
          className="num h-9 w-full rounded-[6px] border border-line bg-ink-2 px-3 tracking-[0.2em] placeholder:text-text-faint"
        />
      </label>
      <button
        type="submit"
        disabled={!valid}
        className="h-9 w-full rounded-[6px] bg-signal text-[13px] font-medium text-ink-0 transition-opacity duration-150 hover:opacity-90 disabled:opacity-40"
      >
        Unirse a la sesión
      </button>
      <p className="text-[12px] text-text-dim">
        Para ver el mapa con datos simulados, entrá a <Link className="underline underline-offset-2" href="/s/DEMO42">/s/DEMO42</Link>.
      </p>
      <p className="text-[12px] text-text-dim">
        ¿Estás en un celular? <Link className="underline underline-offset-2" href={valid ? `/phone?code=${code}` : "/phone"}>Unite como celular</Link> para mandar el giroscopio.
      </p>
    </form>
  );
}
