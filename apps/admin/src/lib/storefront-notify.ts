// Contact conversations: the storefront holds the email and service keys, so
// after a reply or status change the admin asks it (with the admin's own
// access token) to signal the shopper's open pages live and, for a reply,
// email it. Never fatal: returns whether an email went out.
import { supabaseConfigured, webUrl } from "./auth";
import { createServerSupabase } from "./supabase";

export async function notifyStorefront(messageId: string, email: boolean): Promise<boolean> {
  if (!supabaseConfigured()) return false;
  const supabase = await createServerSupabase();
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) return false;
  try {
    const res = await fetch(`${webUrl()}/api/contact/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messageId, email }),
      signal: AbortSignal.timeout(12000),
    });
    const data = (await res.json().catch(() => ({}))) as { emailed?: boolean };
    return res.ok && data.emailed === true;
  } catch (err) {
    console.error("[messages] storefront notify failed:", err);
    return false;
  }
}

export type PaymentReminder = { emailed: boolean; link: string; message: string; days: number };

/**
 * Payment reminder for an unpaid order: the storefront makes the order's
 * private pay link and message (it holds the keys), and emails the shopper
 * when `email` is true. Throws with a plain reason when it can't.
 */
export async function remindStorefront(orderId: string, email: boolean): Promise<PaymentReminder> {
  if (!supabaseConfigured()) throw new Error("Reminders need the live database (not demo mode).");
  const supabase = await createServerSupabase();
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) throw new Error("Please sign in again.");
  const res = await fetch(`${webUrl()}/api/orders/remind`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ orderId, email }),
    signal: AbortSignal.timeout(15000),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<PaymentReminder> & { error?: string };
  if (!res.ok || !data.link || !data.message) {
    throw new Error(data.error ?? "The shop site didn't answer. Try again in a minute.");
  }
  return { emailed: data.emailed === true, link: data.link, message: data.message, days: data.days ?? 7 };
}
