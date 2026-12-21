"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Printer } from "lucide-react";

type Paper = "4x6" | "a4";
const PAPERS: { id: Paper; label: string }[] = [
  { id: "4x6", label: "4 × 6 in label" },
  { id: "a4", label: "A4 sheet, cut out" },
];
const KEY = "sp-label-paper";

type Props = { orderId: string; code: string; name: string; lines: string[]; pincode: string; phone: string; senderPhone: string };

/** The label itself, the paper picker, and the print window opening by itself. */
export default function LabelSheet({ orderId, code, name, lines, pincode, phone, senderPhone }: Props) {
  // null until this browser's last choice is read, so the first print uses it
  const [paper, setPaper] = useState<Paper | null>(null);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    setPaper(saved === "a4" ? "a4" : "4x6");
    // after the fonts and the page size are in place
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    void document.fonts.ready.then(() => {
      if (!gone) timer = setTimeout(() => window.print(), 300);
    });
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);

  function pick(next: Paper) {
    setPaper(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {}
  }

  const a4 = paper === "a4";
  // long addresses step down in size so nothing is cut off
  const length = name.length + lines.join("").length;
  const text = length > 260 ? "3.7mm" : length > 170 ? "4.4mm" : "5.2mm";

  return (
    <>
      <style>{`
        @page { size: ${a4 ? "A4 portrait" : "4in 6in"}; margin: 0; }
        html, body { background: #e5e5e5 !important; color: #000 !important; }
        .label { width: 4in; height: 5.98in; background: #fff; color: #000; overflow: hidden; }
        @media print {
          .no-print { display: none !important; }
          html, body { background: #fff !important; }
          .sheet { padding: ${a4 ? "10mm" : "0"} !important; justify-content: flex-start !important; }
          .label { ${a4 ? "outline: .3mm dashed #888;" : ""} }
        }
      `}</style>

      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 bg-white px-4 py-3 text-sm text-neutral-700 shadow">
        <Link href={`/orders/${orderId}`} className="font-semibold text-neutral-500 hover:text-neutral-900">
          ← {code}
        </Link>
        <span className="flex gap-1.5" role="group" aria-label="Paper">
          {PAPERS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={paper === p.id}
              onClick={() => pick(p.id)}
              className={`h-10 rounded-xl border px-3 text-xs font-bold ${paper === p.id ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white"}`}
            >
              {p.label}
            </button>
          ))}
        </span>
        <button
          type="button"
          onClick={() => window.print()}
          className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-white"
        >
          <Printer className="size-4" /> Print label
        </button>
      </div>

      <div className="sheet flex justify-center p-6">
        <div className="label flex shrink-0 flex-col p-[6mm]">
          <div className="flex items-center justify-between border-b-[.6mm] border-black pb-[3mm]">
            <span className="font-display text-[6mm] leading-none font-bold">StickyPie</span>
            <span className="text-[3.6mm] font-bold">{code}</span>
          </div>

          <div className="min-h-0 flex-1 pt-[5mm] break-words">
            <p className="text-[3.6mm] font-bold tracking-wide uppercase">Deliver to</p>
            <p className="mt-[2mm] text-[6.4mm] leading-tight font-bold">{name}</p>
            <div className="mt-[2.5mm] leading-snug" style={{ fontSize: text }}>
              {lines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          </div>

          <div className="mt-[3mm] grid grid-cols-[auto_1fr] border-[.6mm] border-black">
            <div className="border-r-[.6mm] border-black px-[3mm] py-[2mm]">
              <p className="text-[3mm] font-semibold">PIN code</p>
              <p className="text-[6.6mm] leading-[1.32] font-bold tabular-nums">{pincode}</p>
            </div>
            <div className="px-[3mm] py-[2mm]">
              <p className="text-[3mm] font-semibold">Phone</p>
              <p className="text-[5.2mm] leading-[1.68] font-bold whitespace-nowrap tabular-nums">{phone}</p>
            </div>
          </div>

          <p className="mt-[4mm] text-[3.2mm] leading-snug">
            <b>From:</b> StickyPie, Bengaluru, Karnataka
            <br />
            Phone: {senderPhone} · stickypie.in
          </p>
        </div>
      </div>
    </>
  );
}
