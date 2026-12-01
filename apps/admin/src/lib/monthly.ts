// Money by month for the Journeys page (India time): what went into carts, what
// reached checkout (an order made when Pay was tapped, paid or not) and what was
// bought (paid orders). Test orders paid with the simulator are left out.
import { supabaseConfigured } from "./auth";
import { createServerSupabase } from "./supabase";

export type MonthRow = {
  month: string; // "2026-11"
  carts: number;
  cartValue: number;
  checkouts: number;
  checkoutValue: number;
  bought: number;
  boughtValue: number;
};

const PAID = new Set(["paid", "packed", "shipped", "delivered"]);

const monthOf = (t: string) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);

export const monthLabel = (m: string) =>
  new Date(`${m}-15T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });

/** Rows newest month first. `historyMissing`: the cart_history migration isn't applied yet. */
export async function listMonthly(): Promise<{ rows: MonthRow[]; historyMissing: boolean }> {
  if (!supabaseConfigured()) return { rows: [], historyMissing: false };
  const db = await createServerSupabase();

  const [orders, carts, history] = await Promise.all([
    db.from("orders").select("status,total,created_at,paid_at,payment_provider").neq("payment_provider", "simulator").limit(20000),
    db.from("carts").select("id,value,created_at").gt("value", 0).limit(20000),
    db.from("cart_history").select("id,value,created_at").gt("value", 0).limit(50000),
  ]);
  if (orders.error) throw new Error(orders.error.message);
  if (carts.error) throw new Error(carts.error.message);

  const map = new Map<string, MonthRow>();
  const row = (m: string) => {
    let r = map.get(m);
    if (!r) map.set(m, (r = { month: m, carts: 0, cartValue: 0, checkouts: 0, checkoutValue: 0, bought: 0, boughtValue: 0 }));
    return r;
  };

  const seen = new Set<string>();
  for (const c of [...(carts.data ?? []), ...(history.error ? [] : history.data ?? [])]) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const r = row(monthOf(c.created_at));
    r.carts++;
    r.cartValue += c.value ?? 0;
  }
  for (const o of orders.data ?? []) {
    const r = row(monthOf(o.created_at));
    r.checkouts++;
    r.checkoutValue += o.total ?? 0;
    if (PAID.has(o.status)) {
      const b = row(monthOf(o.paid_at ?? o.created_at));
      b.bought++;
      b.boughtValue += o.total ?? 0;
    }
  }

  const rows = [...map.values()].sort((a, b) => b.month.localeCompare(a.month));
  return { rows, historyMissing: Boolean(history.error) };
}
