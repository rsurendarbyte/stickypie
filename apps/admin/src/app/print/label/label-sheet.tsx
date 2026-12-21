"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Download, Printer } from "lucide-react";
import type { LabelData } from "./labels";

type Paper = "small" | "a4";
const PAPERS: { id: Paper; label: string }[] = [
  { id: "a4", label: "A4 sheet, 6 labels" },
  { id: "small", label: "Label printer, 1 per page" },
];
const PER_A4 = 6;
const PAPER_KEY = "sp-label-paper-2";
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

/** A label's To side as editable text: name, address lines, phone. */
function toText({ name, lines, phone }: LabelData): string {
  return [name, ...lines, `Phone: ${phone}`].join("\n");
}

/** Small address labels (To and From): print them, or save them as PNG images. */
export default function LabelSheet({ labels, back, senderPhone }: { labels: LabelData[]; back: string; senderPhone: string }) {
  const pages = useRef<HTMLDivElement>(null);
  const [paper, setPaper] = useState<Paper>("a4");
  const [from, setFrom] = useState(`StickyPie\nBengaluru, Karnataka\nPhone: ${senderPhone}`);
  // false until the shop's own address was typed once in this browser
  const [fromSaved, setFromSaved] = useState(true);
  const [saving, setSaving] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  // To addresses tidied up here, by order id: for these labels only, the order keeps what the shopper typed
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [tooLong, setTooLong] = useState<string[]>([]);

  useEffect(() => {
    if (read(PAPER_KEY) === "small") setPaper("small");
    const saved = read(FROM_KEY);
    if (saved) setFrom(saved);
    else setFromSaved(false);
  }, []);

  useEffect(() => {
    const cut = [...(pages.current?.querySelectorAll<HTMLElement>(".to") ?? [])].filter((el) => el.scrollHeight > el.clientHeight + 1);
    setTooLong(cut.map((el) => el.dataset.id ?? ""));
  }, [edits, from, paper, labels]);

  const a4 = paper === "a4";
  const perPage = a4 ? PER_A4 : 1;
  const sheets: LabelData[][] = [];
  for (let i = 0; i < labels.length; i += perPage) sheets.push(labels.slice(i, i + perPage));

  /** One 300 dpi PNG per label, or per A4 sheet. */
  async function savePng() {
    setFailed(false);
    setSaving(0);
    try {
      const { toPng, getFontEmbedCSS } = await import("html-to-image");
      const all = [...(pages.current?.querySelectorAll<HTMLElement>(".page") ?? [])];
      const fontEmbedCSS = all[0] ? await getFontEmbedCSS(all[0]) : undefined;
      for (const [i, page] of all.entries()) {
        setSaving(i + 1);
        const url = await toPng(page, { pixelRatio: (a4 ? 2480 : 1181) / page.offsetWidth, fontEmbedCSS, backgroundColor: "#fff" });
        const a = document.createElement("a");
        a.href = url;
        a.download = a4 ? `labels-sheet-${i + 1}.png` : `label-${sheets[i][0].code}.png`;
        a.click();
        // browsers drop downloads fired too close together
        await new Promise((r) => setTimeout(r, 250));
      }
    } catch (err) {
      console.error("[labels] png", err);
      setFailed(true);
    } finally {
      setSaving(null);
    }
  }

  return (
    <>
      <style>{`
        @page { size: ${a4 ? "A4 portrait" : "100mm 75mm"}; margin: 0; }
        html, body { background: #e5e5e5 !important; color: #000 !important; }
        .page { background: #fff; color: #000; overflow: hidden; flex-shrink: 0; }
        .page.small { width: 100mm; height: 74.5mm; }
        .page.a4 { width: 210mm; height: 296.5mm; padding: 10mm 5mm; display: grid; grid-template-columns: 100mm 100mm; grid-auto-rows: 75mm; align-content: start; }
        .label { width: 100mm; height: 100%; overflow: hidden; }
        .a4 .label { border: .2mm dashed #888; }
        /* wide screens: each A4 label's edit box sits beside it, left column on the left, right on the right */
        @media screen and (min-width: 1400px) {
          .sheet { position: relative; }
          .beside { display: contents !important; }
          .beside > .edit { position: absolute; width: 72mm; top: calc(12mm + var(--row) * 75mm); }
          .beside > .edit:nth-child(odd) { right: calc(100% + 3mm); }
          .beside > .edit:nth-child(even) { left: calc(100% + 3mm); }
        }
        @media print {
          .no-print { display: none !important; }
          html, body { background: #fff !important; }
          .pages { display: block !important; padding: 0 !important; }
          .sheet { display: block !important; break-after: page; break-inside: avoid; }
          .sheet:last-child { break-after: auto; }
        }
      `}</style>

      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 bg-white px-4 py-3 text-sm text-neutral-700 shadow">
        <Link href={back} className="font-semibold text-neutral-500 hover:text-neutral-900">
          ← {labels.length === 1 ? labels[0].code : `${labels.length} labels`}
        </Link>
        <span className="flex gap-1.5" role="group" aria-label="Paper">
          {PAPERS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={paper === p.id}
              disabled={saving !== null}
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
        <span className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={savePng}
            disabled={saving !== null}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 text-sm font-bold text-neutral-800 disabled:opacity-60"
          >
            <Download className="size-4" />
            {saving !== null ? `Saving ${saving || 1} of ${sheets.length}…` : failed ? "Failed, try again" : `Download PNG${sheets.length > 1 ? ` (${sheets.length})` : ""}`}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-white"
          >
            <Printer className="size-4" /> Print
          </button>
        </span>
      </div>

      <label className="no-print mx-auto mt-5 block w-[100mm] max-w-full px-2 text-sm font-semibold text-neutral-800">
        {fromSaved ? "From address (remembered on this computer)" : "Type your full From address, once"}
        <textarea
          value={from}
          rows={4}
          onChange={(e) => {
            setFrom(e.target.value);
            write(FROM_KEY, e.target.value);
          }}
          className={`mt-1.5 block w-full rounded-xl border bg-white p-3 text-sm font-normal text-neutral-900 ${fromSaved ? "border-neutral-300" : "border-brand"}`}
        />
      </label>

      <div ref={pages} className="pages flex flex-col items-center gap-5 p-5">
        {sheets.map((sheet) => (
          <div key={sheet[0].id} className={`sheet flex max-w-full gap-4 ${a4 ? "flex-col items-center" : "flex-wrap items-start justify-center"}`}>
            <div className={`page ${paper}`}>
              {sheet.map((label) => (
                <Label key={label.id} id={label.id} code={label.code} to={edits[label.id] ?? toText(label)} from={from} />
              ))}
            </div>
            <div className={`no-print ${a4 ? "beside grid w-[200mm] max-w-full gap-3 sm:grid-cols-2" : "w-[80mm] max-w-full"}`}>
              {sheet.map((label, i) => {
                const long = tooLong.includes(label.id);
                return (
                  <div key={label.id} className="edit" style={{ "--row": Math.floor(i / 2) } as React.CSSProperties}>
                    <div className="flex items-center justify-between text-xs font-semibold text-neutral-700">
                      <label htmlFor={`to-${label.id}`}>Edit To address{a4 ? ` · ${label.code}` : ""}</label>
                      {edits[label.id] !== undefined && (
                        <button
                          type="button"
                          className="underline"
                          onClick={() => setEdits(({ [label.id]: _, ...rest }) => rest)}
                        >
                          Undo changes
                        </button>
                      )}
                    </div>
                    <textarea
                      id={`to-${label.id}`}
                      value={edits[label.id] ?? toText(label)}
                      rows={Math.min(9, Math.max(6, label.lines.length + 3))}
                      onChange={(e) => {
                        const value = e.target.value;
                        setEdits((all) => ({ ...all, [label.id]: value }));
                      }}
                      className={`mt-1 block w-full rounded-xl border bg-white p-3 text-sm text-neutral-900 ${long ? "border-red-600" : "border-neutral-300"}`}
                    />
                    {long && <p className="mt-1 text-xs font-semibold text-red-700">Too long for the label, please shorten it.</p>}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/** First line of `to` is the name, a last line starting "Phone" stands out, the rest is the address. */
function Label({ id, code, to, from }: { id: string; code: string; to: string; from: string }) {
  const [name = "", ...lines] = to.split("\n").map((l) => l.trim()).filter(Boolean);
  const phone = /^(phone|ph|mobile|mob)\b/i.test(lines.at(-1) ?? "") ? lines.pop() : null;
  // long addresses step down in size so nothing is cut off
  const length = name.length + lines.join("").length;
  const text = length > 220 ? "2.8mm" : length > 130 ? "3.1mm" : "3.5mm";
  return (
    <div className="label flex flex-col p-[4mm]">
      <div data-id={id} className="to min-h-0 flex-1 overflow-hidden break-words">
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
        {phone && <p className="mt-[1mm] text-[4mm] leading-tight font-bold tabular-nums">{phone}</p>}
      </div>
      <div className="mt-[2mm] shrink-0 border-t-[.4mm] border-black pt-[1.6mm] break-words">
        <p className="text-[2.8mm] font-bold">FROM</p>
        <p className="mt-[.4mm] line-clamp-5 text-[2.8mm] leading-[1.3] whitespace-pre-line">{from}</p>
      </div>
    </div>
  );
}
