import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-4xl font-bold">BeepBeep</h1>
      <p className="text-slate-400">Celulares conectados, en vivo y en 3D.</p>
      <Link href="/monitor" className="rounded-xl bg-emerald-500 px-4 py-4 text-center text-lg font-semibold text-black">
        Abrir monitor (nueva sesión)
      </Link>
      <Link href="/phone" className="rounded-xl bg-slate-800 px-4 py-4 text-center text-lg font-semibold">
        Unirme como celular
      </Link>
      <Link href="/monitor?mock=4" className="text-center text-sm text-slate-400 underline">
        Probar el monitor con 4 celulares simulados
      </Link>
    </main>
  );
}
