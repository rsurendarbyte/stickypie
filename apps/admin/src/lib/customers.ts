// Shop logins for the admin's Customers pages, from the admin_customers() /
// admin_customer() database functions (admin-only; they read Supabase's auth tables).
import { createServerSupabase } from "./supabase";

export type Customer = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  created_at: string;
  email_confirmed_at: string | null;
  last_sign_in_at: string | null;
  banned_until: string | null;
  is_admin: boolean;
  sessions: number;
  seen_at: string | null;
  last_active_at: string | null;
  orders: number;
  paid_orders: number;
  spent: number;
  last_order_at: string | null;
  addresses: number;
  reviews: number;
  /** Bought without a shop login (guest checkout). Their id is their first order's id. */
  guest?: boolean;
  /** Guests: their latest delivery address, one line. */
  address?: string | null;
};

export type CustomerSession = {
  created_at: string;
  seen_at: string;
  user_agent: string | null;
  ip: string | null;
};

export type CustomerEvent = {
  at: string;
  kind: "signup" | "login" | "logout" | "order" | "paid" | "delivered" | "review" | "message" | "address";
  title: string;
  detail: string | null;
  ref: string | null;
};

export type LoginStatus = "online" | "signed-in" | "signed-out" | "blocked" | "guest";

// The shop refreshes a live session about once an hour while a tab is open.
const ONLINE_MS = 70 * 60_000;

export function loginStatus(c: Pick<Customer, "banned_until" | "sessions" | "seen_at" | "guest">): LoginStatus {
  if (c.guest) return "guest";
  const now = Date.now();
  if (c.banned_until && new Date(c.banned_until).getTime() > now) return "blocked";
  if (c.sessions > 0 && c.seen_at && now - new Date(c.seen_at).getTime() < ONLINE_MS) return "online";
  return c.sessions > 0 ? "signed-in" : "signed-out";
}

export const STATUS_TEXT: Record<LoginStatus, string> = {
  online: "Online now",
  "signed-in": "Signed in",
  "signed-out": "Signed out",
  blocked: "Blocked",
  guest: "Guest (no login)",
};

export async function listCustomers(): Promise<Customer[]> {
  const supabase = await createServerSupabase();
  const [{ data, error }, guests] = await Promise.all([supabase.rpc("admin_customers"), listGuests()]);
  if (error) throw new Error(error.message);
  const all = [...mergeGuests((data ?? []) as Customer[], guests), ...guests.filter((g) => !g.merged).map((g) => g.customer)];
  return all.sort((a, b) => (b.last_active_at ?? "").localeCompare(a.last_active_at ?? ""));
}

/** Guest orders typed with a login's own email count on that login, not as a second person. */
function mergeGuests(logins: Customer[], guests: Guest[]): Customer[] {
  const byEmail = new Map(guests.map((g) => [g.customer.email.trim().toLowerCase(), g]));
  return logins.map((c) => {
    const g = byEmail.get(c.email.trim().toLowerCase());
    if (!g) return c;
    g.merged = true;
    const latest = [c.last_order_at, g.customer.last_order_at].filter(Boolean).sort().pop() ?? null;
    return {
      ...c,
      orders: c.orders + g.customer.orders,
      paid_orders: c.paid_orders + g.customer.paid_orders,
      spent: c.spent + g.customer.spent,
      last_order_at: latest,
      last_active_at: [c.last_active_at, g.customer.last_active_at].filter(Boolean).sort().pop() ?? null,
      phone: c.phone ?? g.customer.phone,
    };
  });
}

/* ── guests: bought with guest checkout, no shop login ─────────────────────── */

const PAID = ["paid", "packed", "shipped", "delivered"];

type GuestOrder = {
  id: string;
  status: string;
  customer_name: string;
  email: string;
  phone: string;
  address1: string;
  address2: string | null;
  city: string;
  state: string;
  pincode: string;
  total: number;
  created_at: string;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  order_items: { quantity: number }[];
};

const code = (id: string) => `SP-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
const guestKey = (o: GuestOrder) => o.email.trim().toLowerCase() || o.phone.replace(/\D/g, "").slice(-10);

type Guest = { customer: Customer; orders: GuestOrder[]; merged?: boolean };

/** Guest orders grouped by email (else phone), oldest order first in each. */
async function listGuests(): Promise<Guest[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id,status,customer_name,email,phone,address1,address2,city,state,pincode,total,created_at,paid_at,shipped_at,delivered_at,order_items(quantity)",
    )
    .is("user_id", null)
    .order("created_at", { ascending: true })
    .limit(5000);
  if (error) throw new Error(error.message);

  const groups = new Map<string, GuestOrder[]>();
  for (const o of (data ?? []) as GuestOrder[]) {
    if (!o.order_items?.length) continue; // same rule as logins: an order with no lines doesn't count
    const k = guestKey(o);
    if (!k) continue;
    groups.set(k, [...(groups.get(k) ?? []), o]);
  }

  return [...groups.values()].map((orders) => {
    const first = orders[0];
    const last = orders[orders.length - 1];
    const paid = orders.filter((o) => PAID.includes(o.status));
    const addresses = new Set(orders.map((o) => `${o.address1}|${o.pincode}`.toLowerCase()));
    const customer: Customer = {
      id: first.id,
      guest: true,
      email: last.email,
      name: last.customer_name || null,
      phone: last.phone || null,
      address: [last.address1, last.address2, last.city, `${last.state} ${last.pincode}`].filter(Boolean).join(", "),
      created_at: first.created_at,
      email_confirmed_at: null,
      last_sign_in_at: null,
      banned_until: null,
      is_admin: false,
      sessions: 0,
      seen_at: null,
      last_active_at: last.paid_at && last.paid_at > last.created_at ? last.paid_at : last.created_at,
      orders: orders.length,
      paid_orders: paid.length,
      spent: paid.reduce((t, o) => t + o.total, 0),
      last_order_at: last.created_at,
      addresses: addresses.size,
      reviews: 0,
    };
    return { customer, orders };
  });
}

function guestEvents(orders: GuestOrder[]): CustomerEvent[] {
  const ev: CustomerEvent[] = [];
  for (const o of orders) {
    const n = o.order_items.reduce((t, i) => t + i.quantity, 0);
    const title =
      o.status === "pending" || o.status === "failed"
        ? "Started checkout (not paid)"
        : o.status === "cancelled"
          ? "Placed order (cancelled)"
          : "Placed order";
    ev.push({ at: o.created_at, kind: "order", title, detail: `${code(o.id)} · ₹${o.total} · ${n} ${n === 1 ? "item" : "items"} · to ${o.city}`, ref: o.id });
    if (o.paid_at) ev.push({ at: o.paid_at, kind: "paid", title: "Paid", detail: `${code(o.id)} · ₹${o.total}`, ref: o.id });
    if (o.shipped_at) ev.push({ at: o.shipped_at, kind: "delivered", title: "Shipped", detail: code(o.id), ref: o.id });
    if (o.delivered_at) ev.push({ at: o.delivered_at, kind: "delivered", title: "Order delivered", detail: code(o.id), ref: o.id });
  }
  return ev.sort((a, b) => b.at.localeCompare(a.at));
}

export async function getCustomer(
  id: string,
): Promise<{ customer: Customer; sessions: CustomerSession[]; events: CustomerEvent[] } | null> {
  const supabase = await createServerSupabase();
  const [all, detail, guests] = await Promise.all([
    supabase.rpc("admin_customers"),
    supabase.rpc("admin_customer", { p_user: id }),
    listGuests(),
  ]);
  if (all.error) throw new Error(all.error.message);
  const logins = mergeGuests((all.data ?? []) as Customer[], guests);
  const guest = guests.find((g) => g.customer.id === id && !g.merged);
  if (guest) return { customer: guest.customer, sessions: [], events: guestEvents(guest.orders) };
  if (detail.error) throw new Error(detail.error.message);
  const customer = logins.find((c) => c.id === id);
  if (!customer || !detail.data) return null;
  const { sessions, events } = detail.data as { sessions: CustomerSession[]; events: CustomerEvent[] };
  const asGuest = guests.find((g) => g.merged && g.customer.email.trim().toLowerCase() === customer.email.trim().toLowerCase());
  const withGuest = asGuest
    ? [...events, ...guestEvents(asGuest.orders).map((e) => ({ ...e, title: `${e.title} (as guest)` }))].sort((a, b) => b.at.localeCompare(a.at))
    : events;
  return { customer, sessions, events: withGuest };
}

/** "5 min ago", "3 h ago", "2 days ago", else a date — always Indian time. */
export function timeAgo(iso: string | null): string {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.round(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? "yesterday" : `${d} days ago`;
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: d > 300 ? "numeric" : undefined,
    timeZone: "Asia/Kolkata",
  });
}

/** "iPhone · Instagram" from a browser's user-agent string. */
export function deviceName(ua: string | null): string {
  if (!ua) return "Unknown device";
  const device = /iPad/.test(ua)
    ? "iPad"
    : /iPhone/.test(ua)
      ? "iPhone"
      : /Android/.test(ua)
        ? "Android phone"
        : /Windows/.test(ua)
          ? "Windows PC"
          : /Macintosh|Mac OS X/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux PC"
              : "Unknown device";
  const app = /Instagram/.test(ua)
    ? "Instagram"
    : /FBAN|FBAV/.test(ua)
      ? "Facebook"
      : /EdgA?\//.test(ua)
        ? "Edge"
        : /SamsungBrowser/.test(ua)
          ? "Samsung Internet"
          : /Firefox|FxiOS/.test(ua)
            ? "Firefox"
            : /Chrome|CriOS/.test(ua)
              ? "Chrome"
              : /Safari/.test(ua)
                ? "Safari"
                : null;
  return app ? `${device} · ${app}` : device;
}
