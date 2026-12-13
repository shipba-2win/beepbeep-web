"use client";

import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useState, useSyncExternalStore } from "react";
import { CheckIcon, CopyIcon, PhoneSensorIcon } from "@/components/bits/Icons";
import { copy } from "@/lib/copy";

const noSubscribe = () => () => {};

/** How a phone joins: QR, the link, and the code, in one place. */
export function InvitePanel({ code, onClose }: { code: string; onClose: () => void }) {
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const link = origin ? `${origin}/phone?code=${code}` : "";
  const [copied, setCopied] = useState(false);

  return (
    <section
      aria-label={copy.inviteTitle}
      className="pointer-events-auto w-[348px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[12px] border border-line-strong bg-ink-1/95 shadow-[0_20px_60px_rgba(0,0,0,0.65)]"
    >
      <header className="flex h-11 items-center justify-between border-b border-line pl-4 pr-2">
        <h2 className="text-[13px] font-semibold">{copy.inviteTitle}</h2>
        <button
          type="button"
          onClick={onClose}
          className="h-7 rounded-[6px] px-2 text-[12px] text-text-dim transition-colors duration-150 hover:bg-ink-2 hover:text-text"
        >
          {copy.close}
        </button>
      </header>
      <div className="flex gap-4 p-4">
        {/* Dark modules on a light field: inverted codes fail on many phone cameras. */}
        <div className="shrink-0 rounded-[8px] bg-text p-2">
          {link && <QRCodeSVG value={link} size={112} bgColor="#e8edf3" fgColor="#080a0d" marginSize={0} />}
        </div>
        <div className="flex min-w-0 flex-col justify-between gap-3">
          <p className="text-[12px] leading-relaxed text-text-dim">{copy.inviteBody}</p>
          <div>
            <span className="text-[11px] text-text-faint">{copy.session}</span>
            <p className="num text-[26px] font-semibold leading-none tracking-[0.14em] text-signal">{code}</p>
          </div>
        </div>
      </div>
      <div className="space-y-2 border-t border-line bg-ink-0/60 p-3">
        <div className="flex items-center gap-2">
          <span className="num min-w-0 flex-1 truncate rounded-[6px] border border-line bg-ink-2 px-2.5 py-2 text-[11px] text-text-dim">
            {link}
          </span>
          <button
            type="button"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[7px] border border-line-strong bg-ink-2 px-3 text-[12px] font-medium text-text transition-colors duration-150 hover:border-signal/60 hover:text-signal"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              } catch {
                /* clipboard is unavailable on insecure origins */
              }
            }}
          >
            {copied ? <CheckIcon size={13} className="text-signal" /> : <CopyIcon size={13} />}
            {copied ? copy.copied : copy.copyLink}
          </button>
        </div>
        <Link
          href={`/phone?code=${code}`}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-[6px] border border-line bg-ink-1 text-[12px] text-text-dim transition-colors hover:border-line-strong hover:text-text"
        >
          <PhoneSensorIcon size={13} className="text-signal" />
          Abrir vista celular en este dispositivo
        </Link>
      </div>
    </section>
  );
}
