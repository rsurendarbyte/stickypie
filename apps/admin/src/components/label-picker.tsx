"use client";

import { useRef, useState } from "react";
import { Printer } from "lucide-react";

/** Wraps the orders table: ticked orders ("id" checkboxes inside) open together on the label page. */
export default function LabelPicker({ total, children }: { total: number; children: React.ReactNode }) {
  const form = useRef<HTMLFormElement>(null);
  const [picked, setPicked] = useState(0);
  const boxes = () => [...(form.current?.querySelectorAll<HTMLInputElement>('input[name="id"]') ?? [])];
  const count = () => setPicked(boxes().filter((b) => b.checked).length);

  function setAll(checked: boolean) {
    for (const box of boxes()) box.checked = checked;
    count();
  }

  return (
    <form ref={form} action="/print/label" target="_blank" onChange={count}>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 bg-ink py-2">
        <button
          type="submit"
          disabled={picked === 0}
          className="pie-gradient inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-white disabled:opacity-40"
        >
          <Printer className="size-4" /> {picked > 0 ? `Labels for ${picked} order${picked === 1 ? "" : "s"}` : "Labels"}
        </button>
        <button
          type="button"
          onClick={() => setAll(picked < total)}
          className="h-9 rounded-xl border border-line px-3 text-xs font-semibold text-fog hover:text-snow"
        >
          {picked < total ? "Select all" : "Clear"}
        </button>
        {picked === 0 && <span className="text-xs text-fog">Tick orders to print or save their labels together.</span>}
      </div>
      {children}
    </form>
  );
}
