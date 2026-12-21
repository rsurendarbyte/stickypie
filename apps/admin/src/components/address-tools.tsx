"use client";

import { useRef, useState } from "react";
import { Check, Copy, Phone, Printer, X } from "lucide-react";
import { addressText, displayPhone, type ShipTo } from "@/lib/address";

const button =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-panel font-semibold text-snow transition-colors hover:border-brand/50 hover:text-brand";

/** For browsers that block the clipboard (not https, or no permission). The box sits in the open popup: nothing outside it can be selected. */
function copyTheOldWay(value: string, within: HTMLElement | null): boolean {
  const box = document.createElement("textarea");
  box.value = value;
  box.style.cssText = "position:fixed;opacity:0";
  (within ?? document.body).appendChild(box);
  box.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    box.remove();
  }
}

/** Copy address (then asks whether to print its label), and a direct Print label. */
export default function AddressTools({ shipTo, compact = false }: { shipTo: ShipTo; compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<"address" | "phone" | "failed" | null>(null);
  const text = addressText(shipTo);
  const labelHref = `/print/label/${shipTo.id}`;
  const size = compact ? "h-7 px-2 text-[11px]" : "h-9 px-3 text-xs";

  async function copy(what: "address" | "phone") {
    const value = what === "address" ? text : displayPhone(shipTo.phone);
    let ok = true;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      ok = copyTheOldWay(value, dialog.current);
    }
    setResult(ok ? what : "failed");
  }

  return (
    <>
      <span className="flex gap-1.5">
        <button
          type="button"
          className={`${button} ${size}`}
          title="Copy name, address and phone"
          onClick={() => {
            dialog.current?.showModal();
            void copy("address");
          }}
        >
          <Copy className="size-3.5" /> {compact ? "Copy" : "Copy address"}
        </button>
        <a href={labelHref} target="_blank" rel="noopener" className={`${button} ${size}`} title="Print address label">
          <Printer className="size-3.5" /> {compact ? "Label" : "Print label"}
        </a>
      </span>

      <dialog
        ref={dialog}
        aria-label="Delivery address"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-line bg-ink2 p-0 text-left text-snow backdrop:bg-black/70"
      >
        <div className="p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold" aria-live="polite">
              {result === "address" ? "Address copied" : result === "phone" ? "Phone copied" : result === "failed" ? "Could not copy, select the text" : "Delivery address"}
            </h2>
            <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="grid size-8 place-items-center rounded-lg text-fog hover:text-snow">
              <X className="size-4" />
            </button>
          </div>
          <p className="mt-3 rounded-xl bg-panel p-3 text-sm leading-relaxed break-words whitespace-pre-line select-text">{text}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => copy("address")} className={`${button} h-9 text-xs`}>
              {result === "address" ? <Check className="size-3.5 text-mint" /> : <Copy className="size-3.5" />} Copy address
            </button>
            <button type="button" onClick={() => copy("phone")} className={`${button} h-9 text-xs`}>
              {result === "phone" ? <Check className="size-3.5 text-mint" /> : <Phone className="size-3.5" />} Copy phone
            </button>
          </div>
          <p className="mt-5 text-sm font-semibold">Print a label for this address?</p>
          <div className="mt-2 flex gap-2">
            <a
              href={labelHref}
              target="_blank"
              rel="noopener"
              onClick={() => dialog.current?.close()}
              className="pie-gradient inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-bold text-white"
            >
              <Printer className="size-4" /> Print label
            </a>
            <button type="button" onClick={() => dialog.current?.close()} className="h-10 rounded-xl border border-line px-4 text-sm font-semibold text-fog hover:text-snow">
              Not now
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
