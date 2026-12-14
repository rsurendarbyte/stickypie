import Link from "next/link";
import type { OrderStatus } from "@stickypie/shared";
import { ORDER_STATUSES, STATUS_LABELS, hasPhotoPuzzle, orderPromo } from "@stickypie/shared";
import OrdersTable from "@/components/orders-table";
import { pendingCartCount } from "@/lib/carts";
import { getAdminDriver } from "@/lib/data";

export const dynamic = "force-dynamic";

export const metadata = { title: "Orders" };

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; kind?: string; promo?: string }>;
}) {
  const { status, kind, promo } = await searchParams;
  const driver = await getAdminDriver();
  const [all, carts, promos] = await Promise.all([driver.listOrders(), pendingCartCount(), driver.getPromos()]);
  const partnerOf = new Map(promos.map((p) => [p.slug, p.partner]));
  // free partner claims, by promotion (paid or later; a claim is paid at once)
  const claims = all.filter((o) => orderPromo(o) && o.status !== "cancelled");
  const bySlug = new Map<string, number>();
  for (const o of claims) bySlug.set(orderPromo(o)!, (bySlug.get(orderPromo(o)!) ?? 0) + 1);
  const photo = all.filter(hasPhotoPuzzle);

  const counts: Partial<Record<OrderStatus, number>> = {};
  for (const order of all) {
    counts[order.status] = (counts[order.status] ?? 0) + 1;
  }

  const active = ORDER_STATUSES.includes(status as OrderStatus) ? (status as OrderStatus) : null;
  const shown = kind === "promo" ? claims.filter((o) => !promo || orderPromo(o) === promo) : kind === "photo" ? photo : all;
  const orders = active ? shown.filter((o) => o.status === active) : shown;
  const base = kind ? `/orders?kind=${kind}${promo ? `&promo=${encodeURIComponent(promo)}` : ""}&` : "/orders?";

  const chip = (isActive: boolean) =>
    `shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
      isActive
        ? "pie-gradient border-transparent text-white shadow-md shadow-brand/20"
        : "border-line bg-ink2 text-fog hover:border-fog/40 hover:text-snow"
    }`;

  return (
    <div className="w-full">
      <h1 className="font-display text-2xl font-bold sm:text-3xl">Orders</h1>
      <p className="mt-1 text-sm text-fog">
        Payments confirm automatically (Razorpay / Cashfree webhook and return flow). Move paid orders through
        packing and shipping here.
      </p>

      <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
        <Link href="/orders" prefetch={false} className={chip(!active && !kind)}>
          All ({all.length})
        </Link>
        <Link href="/orders?kind=promo" prefetch={false} className={chip(kind === "promo" && !promo && !active)}>
          🎁 Free promo ({claims.length})
        </Link>
        <Link href="/orders?kind=photo" prefetch={false} className={chip(kind === "photo" && !active)}>
          🧩 Photo puzzle ({photo.length})
        </Link>
        {ORDER_STATUSES.map((s) => (
          <Link key={s} href={`${base}status=${s}`} prefetch={false} className={chip(active === s)}>
            {STATUS_LABELS[s]} ({counts[s] ?? 0})
          </Link>
        ))}
        <Link href="/carts" prefetch={false} className={chip(false)}>
          Carts, pending ({carts})
        </Link>
      </div>

      {kind === "promo" && bySlug.size > 0 && (
        <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
          {[...bySlug].map(([slug, n]) => (
            <Link key={slug} href={`/orders?kind=promo&promo=${encodeURIComponent(slug)}`} prefetch={false} className={chip(promo === slug && !active)}>
              {partnerOf.get(slug) ?? slug} ({n})
            </Link>
          ))}
        </div>
      )}

      <div className="mt-4">
        <OrdersTable orders={orders} partners={Object.fromEntries(partnerOf)} />
      </div>
    </div>
  );
}
