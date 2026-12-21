"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Printer } from "lucide-react";

type Paper = "small" | "a4";
const PAPERS: { id: Paper; label: string }[] = [
  { id: "small", label: "Small label, 100 × 75 mm" },
  { id: "a4", label: "A4 sheet, cut out" },
];
const PAPER_KEY = "sp-label-paper";
const FROM_KEY = "sp-label-from";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

type Props = { orderId: string; code: string; name: string; lines: string[]; phone: string; senderPhone: string };

/** Small address label (To and From), the paper picker, and the print window opening by itself. */
export default function LabelSheet({ orderId, code, name, lines, phone, senderPhone }: Props) {
  const [paper, setPaper] = useState<Paper>("small");
  const [from, setFrom] = useState(`StickyPie\nBengaluru, Karnataka\nPhone: ${senderPhone}`);
  // false until the shop's own address was typed once in this browser
  const [fromSaved, setFromSaved] = useState(true);

  useEffect(() => {
    if (read(PAPER_KEY) === "a4") setPaper("a4");
    const saved = read(FROM_KEY);
    if (!saved) {
      setFromSaved(false); // ask for it before the first print
      return;
    }
    setFrom(saved);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    // after the fonts and the page size are in place
    void document.fonts.ready.then(() => {
      if (!gone) timer = setTimeout(() => window.print(), 300);
    });
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);

  const a4 = paper === "a4";
  // long addresses step down in size so nothing is cut off
  const length = name.length + lines.join("").length;
  const text = length > 220 ? "2.8mm" : length > 130 ? "3.1mm" : "3.5mm";

  return (
    <>
      <style>{`
        @page { size: ${a4 ? "A4 portrait" : "100mm 75mm"}; margin: 0; }
        html, body { background: #e5e5e5 !important; color: #000 !important; }
        .label { width: 100mm; height: 74.5mm; background: #fff; color: #000; overflow: hidden; }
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
              onClick={() => {
                setPaper(p.id);
                write(PAPER_KEY, p.id);
              }}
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
        <div className="label flex shrink-0 flex-col p-[4mm]">
          <div className="min-h-0 flex-1 overflow-hidden break-words">
            <div className="flex justify-between text-[2.8mm] font-bold">
              <span>TO</span>
              <span>{code}</span>
            </div>
            <p className="mt-[.8mm] text-[4.4mm] leading-tight font-bold">{name}</p>
            <div className="mt-[1mm] leading-[1.3]" style={{ fontSize: text }}>
              {lines.map((line, i) => (
                <p key={i} className={i === lines.length - 1 ? "font-bold" : ""}>
                  {line}
                </p>
              ))}
            </div>
            <p className="mt-[1mm] text-[4mm] leading-tight font-bold tabular-nums">Phone: {phone}</p>
          </div>
          <div className="mt-[2mm] shrink-0 border-t-[.4mm] border-black pt-[1.6mm] break-words">
            <p className="text-[2.8mm] font-bold">FROM</p>
            <p className="from mt-[.4mm] line-clamp-5 text-[2.8mm] leading-[1.3] whitespace-pre-line">{from}</p>
          </div>
        </div>
      </div>

      <label className="no-print mx-auto block w-[100mm] max-w-full px-2 pb-8 text-sm font-semibold text-neutral-800">
        {fromSaved ? "From address (remembered on this computer)" : "Type your full From address, then press Print label"}
        <textarea
          value={from}
          rows={5}
          onChange={(e) => {
            setFrom(e.target.value);
            write(FROM_KEY, e.target.value);
          }}
          className={`mt-1.5 block w-full rounded-xl border bg-white p-3 text-sm font-normal text-neutral-900 ${fromSaved ? "border-neutral-300" : "border-brand"}`}
        />
      </label>
    </>
  );
}
