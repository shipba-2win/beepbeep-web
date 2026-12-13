"use client";

import { QRCodeSVG } from "qrcode.react";
import { useState, useSyncExternalStore } from "react";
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
      className="pointer-events-auto w-[340px] rounded-[10px] border border-line bg-ink-1"
    >
      <header className="flex h-11 items-center justify-between border-b border-line pl-4 pr-2">
        <h2 className="text-[14px] font-medium">{copy.inviteTitle}</h2>
        <button
          type="button"
          onClick={onClose}
          className="h-8 rounded-[6px] px-2 text-[12px] text-text-dim transition-colors duration-150 hover:text-text"
        >
          {copy.close}
        </button>
      </header>
      <div className="flex gap-4 p-4">
        {/* Dark modules on a light field: inverted codes fail on many phone cameras. */}
        <div className="shrink-0 rounded-[6px] bg-text p-2">
          {link && <QRCodeSVG value={link} size={112} bgColor="#e8edf3" fgColor="#080a0d" marginSize={0} />}
        </div>
        <div className="flex min-w-0 flex-col justify-between gap-3">
          <p className="text-[12px] text-text-dim">{copy.inviteBody}</p>
          <div>
            <span className="text-[12px] text-text-dim">{copy.session}</span>
            <p className="num text-[28px] leading-none tracking-[0.12em]">{code}</p>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 border-t border-line p-3">
        <span className="num min-w-0 flex-1 truncate rounded-[6px] bg-ink-2 px-2 py-2 text-[11px] text-text-dim">{link}</span>
        <button
          type="button"
          className="h-9 shrink-0 rounded-[6px] border border-line bg-ink-2 px-3 text-[13px] transition-colors duration-150 hover:border-line-strong"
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
          {copied ? copy.copied : copy.copyLink}
        </button>
      </div>
    </section>
  );
}
