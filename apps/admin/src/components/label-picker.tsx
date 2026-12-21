"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Loader2, PackageOpen, Printer } from "lucide-react";
import { useToast } from "./toast";

/**
 * Wraps the orders table: ticked orders ("id" checkboxes inside) open together
 * on the label page, or are marked packed together. `paidIds` are the listed
 * orders that can be packed; other ticked orders are left as they are.
 */
export default function LabelPicker({ total, paidIds, children }: { total: number; paidIds: string[]; children: React.ReactNode }) {
  const router = useRouter();
  const { toast } = useToast();
  const form = useRef<HTMLFormElement>(null);
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [packing, setPacking] = useState<{ done: number; of: number } | null>(null);
  const picked = pickedIds.length;
  const toPack = pickedIds.filter((id) => paidIds.includes(id));
  const boxes = () => [...(form.current?.querySelectorAll<HTMLInputElement>('input[name="id"]') ?? [])];
  const count = () => setPickedIds(boxes().filter((b) => b.checked).map((b) => b.value));

  function setAll(checked: boolean) {
    for (const box of boxes()) box.checked = checked;
    count();
  }

  async function markPacked() {
    const skipped = picked - toPack.length;
    const ask = [
      `Mark ${toPack.length} paid order${toPack.length === 1 ? "" : "s"} as packed?`,
      ...(skipped > 0 ? [`${skipped} other ticked order${skipped === 1 ? " is" : "s are"} not waiting to be packed and will not change.`] : []),
      "This can't be undone, and their print job links stop working.",
    ];
    if (!confirm(ask.join("\n\n"))) return;

    let failed = 0;
    let reason = "";
    setPacking({ done: 0, of: toPack.length });
    // One at a time: the hosted admin is on a small plan.
    for (const [i, id] of toPack.entries()) {
      try {
        const res = await fetch(`/api/orders/${id}/status`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "packed" }),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Please try again");
      } catch (err) {
        failed++;
        reason = err instanceof Error ? err.message : "Please try again";
      }
      setPacking({ done: i + 1, of: toPack.length });
    }
    const ok = toPack.length - failed;
    if (ok > 0) toast(`${ok} order${ok === 1 ? "" : "s"} marked as packed`);
    if (failed > 0) toast(`${failed} order${failed === 1 ? "" : "s"} not marked: ${reason}`, "error");
    setPacking(null);
    router.refresh();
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
          onClick={markPacked}
          disabled={toPack.length === 0 || packing !== null}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line px-3.5 text-xs font-bold text-snow hover:border-brand disabled:opacity-40"
        >
          {packing ? <Loader2 className="size-4 animate-spin" /> : <PackageOpen className="size-4" />}
          {packing ? `Packing ${packing.done} of ${packing.of}` : toPack.length > 0 ? `Mark ${toPack.length} as packed` : "Mark as packed"}
        </button>
        <button
          type="button"
          onClick={() => setAll(picked < total)}
          className="h-9 rounded-xl border border-line px-3 text-xs font-semibold text-fog hover:text-snow"
        >
          {picked < total ? "Select all" : "Clear"}
        </button>
        {picked === 0 && <span className="text-xs text-fog">Tick orders to print their labels or mark them packed together.</span>}
      </div>
      {children}
    </form>
  );
}
