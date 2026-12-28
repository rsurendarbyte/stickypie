"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Copy, Loader2, Mail, MessageCircle } from "lucide-react";
import type { Order } from "@stickypie/shared";
import { useToast } from "./toast";

type Reminder = { emailed: boolean; link: string; message: string; days: number };

/**
 * Unpaid order: remind the customer to pay. Their message carries the order's
 * private link, where "Pay now" still works days later (the storefront makes
 * the link). Email goes out from the shop; WhatsApp opens with the message
 * ready to send from this device.
 */
export default function PaymentReminder({ order }: { order: Pick<Order, "id" | "email" | "phone" | "customerName"> }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState<"email" | "whatsapp" | "copy" | null>(null);
  const [copied, setCopied] = useState(false);
  const first = order.customerName.trim().split(/\s+/)[0] || "the customer";
  const digits = order.phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");

  async function reminder(email: boolean): Promise<Reminder | null> {
    try {
      const res = await fetch(`/api/orders/${order.id}/remind`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Couldn't make the reminder");
      return data as Reminder;
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't make the reminder", "error");
      return null;
    }
  }

  async function sendEmail() {
    if (!confirm(`Email a payment reminder to ${order.email}?`)) return;
    setBusy("email");
    const r = await reminder(true);
    setBusy(null);
    if (!r) return;
    if (r.emailed) {
      toast(`Reminder emailed to ${order.email}`);
      router.refresh();
    } else toast("The email didn't go out. Send it on WhatsApp instead.", "error");
  }

  async function sendWhatsApp() {
    // Open the WhatsApp tab now (inside the click), or the browser blocks it.
    const win = window.open("about:blank", "_blank");
    setBusy("whatsapp");
    const r = await reminder(false);
    setBusy(null);
    if (r && win) win.location.href = `https://wa.me/91${digits}?text=${encodeURIComponent(r.message)}`;
    else win?.close();
  }

  async function copyMessage() {
    setBusy("copy");
    const r = await reminder(false);
    setBusy(null);
    if (!r) return;
    try {
      await navigator.clipboard.writeText(r.message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked: show the message so it can be copied by hand.
      prompt("Copy this message", r.message);
    }
  }

  const button =
    "inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-panel px-3 text-xs font-semibold text-snow transition-colors hover:border-brand/50 hover:text-brand disabled:opacity-60";

  return (
    <div className="mt-3 flex max-w-2xl flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl border border-gold/30 bg-gold/5 p-4">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-semibold">Not paid yet: remind {first}</p>
        <p className="mt-0.5 text-xs text-fog">
          Sends a short message with their order link. Pay now works from that link for 7 days.
        </p>
      </div>
      <span className="flex flex-wrap gap-2">
        <button type="button" onClick={sendEmail} disabled={busy !== null} className={button}>
          {busy === "email" ? <Loader2 className="size-3.5 animate-spin" /> : <Mail className="size-3.5" />} Email reminder
        </button>
        {digits.length === 10 && (
          <button type="button" onClick={sendWhatsApp} disabled={busy !== null} className={button}>
            {busy === "whatsapp" ? <Loader2 className="size-3.5 animate-spin" /> : <MessageCircle className="size-3.5" />} WhatsApp
          </button>
        )}
        <button type="button" onClick={copyMessage} disabled={busy !== null} className={button}>
          {busy === "copy" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : copied ? (
            <Check className="size-3.5 text-mint" />
          ) : (
            <Copy className="size-3.5" />
          )}{" "}
          {copied ? "Copied" : "Copy message"}
        </button>
      </span>
    </div>
  );
}
