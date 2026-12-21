import Link from "next/link";
import type { Order } from "@stickypie/shared";
import { formatDateTime, formatINR, hasPhotoPuzzle, orderCode, orderPromo } from "@stickypie/shared";
import AddressTools from "./address-tools";
import LabelPicker from "./label-picker";
import { displayPhone, shipToOf } from "@/lib/address";
import StatusBadge from "./status-badge";

/** `partners`: promotion slug → partner name, for the free-claim badge. */
export default function OrdersTable({ orders, partners = {} }: { orders: Order[]; partners?: Record<string, string> }) {
  if (orders.length === 0) {
    return (
      <p className="rounded-2xl border border-line bg-ink2 py-12 text-center text-sm text-fog">
        No orders here yet.
      </p>
    );
  }

  return (
    <LabelPicker key={orders.map((o) => o.id).join()} total={orders.length} paidIds={orders.filter((o) => o.status === "paid").map((o) => o.id)}>
    <div className="overflow-x-auto rounded-2xl border border-line bg-ink2">
      <table className="w-full min-w-[900px] text-left text-sm">
        <thead>
          <tr className="border-b border-line text-[11px] tracking-wide text-fog uppercase">
            <th className="w-10 py-3 pl-4">
              <span className="sr-only">Pick</span>
            </th>
            <th className="px-4 py-3 font-semibold">Order</th>
            <th className="px-4 py-3 font-semibold">Placed</th>
            <th className="px-4 py-3 font-semibold">Customer</th>
            <th className="px-4 py-3 font-semibold">Address</th>
            <th className="px-4 py-3 font-semibold">Items</th>
            <th className="px-4 py-3 text-right font-semibold">Total</th>
            <th className="px-4 py-3 font-semibold">Payment</th>
            <th className="px-4 py-3 font-semibold">Status</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr
              key={order.id}
              className="border-b border-line/50 transition-colors last:border-0 hover:bg-white/[0.03]"
            >
              <td className="pl-2">
                <label className="grid size-10 cursor-pointer place-items-center">
                  <input type="checkbox" name="id" value={order.id} aria-label={`Pick ${orderCode(order.id)}`} className="size-4 accent-brand" />
                </label>
              </td>
              <td className="px-4 py-3">
                <Link
                  href={`/orders/${order.id}`}
                  className="font-semibold text-snow hover:text-brand"
                >
                  {orderCode(order.id)}
                </Link>
                <OrderTags order={order} partners={partners} />
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-fog">
                {formatDateTime(order.createdAt)}
              </td>
              <td className="max-w-[180px] px-4 py-3">
                <p className="truncate">{order.customerName}</p>
                <p className="truncate text-xs text-fog">{order.city}</p>
                <p className="text-xs whitespace-nowrap text-fog tabular-nums">{displayPhone(order.phone)}</p>
              </td>
              <td className="px-4 py-3">
                <AddressTools shipTo={shipToOf(order)} compact />
              </td>
              <td className="px-4 py-3 tabular-nums">
                {order.items.reduce((sum, item) => sum + item.quantity, 0)}
              </td>
              <td className="px-4 py-3 text-right font-semibold tabular-nums">
                {formatINR(order.total)}
              </td>
              <td className="px-4 py-3 text-xs text-fog">
                {orderPromo(order) ? "Free" : order.paymentProvider === "cashfree" ? "Cashfree" : order.paymentProvider === "razorpay" ? "Razorpay" : "Simulator"}
              </td>
              <td className="px-4 py-3">
                <StatusBadge status={order.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </LabelPicker>
  );
}

/** Free partner claims and own-photo puzzles stand out in the list. */
function OrderTags({ order, partners }: { order: Order; partners: Record<string, string> }) {
  const promo = orderPromo(order);
  const photo = hasPhotoPuzzle(order);
  if (!promo && !photo) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {promo && (
        <span className="rounded-full bg-mint/15 px-2 py-0.5 text-[10px] font-bold text-mint">FREE · {partners[promo] ?? promo}</span>
      )}
      {photo && <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-bold text-gold">Photo puzzle</span>}
    </span>
  );
}
