// Server-only: a payment reminder's "pay late" pass. Checkout closes an unpaid
// order after its payment window (30 minutes); a reminder we send from admin
// carries ?pay=<expiry>.<signature>, which lets "Pay now" reopen that SAME
// order for a few days. Nothing is stored: the pass is worked out from the
// order id. It never opens an order by itself (that still needs the shopper's
// sign-in or the guest key).
import { createHmac } from "node:crypto";
import { sameToken, type Order } from "@stickypie/shared";
import { razorpayConfigured } from "./mode";

/** How long a reminder link can still be paid from. */
export const LATE_PAY_DAYS = 7;
/** Seconds the Razorpay window stays open for a late payment. */
export const LATE_PAY_WINDOW_SECONDS = 20 * 60;

function sign(orderId: string, expires: number): string {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "")
    .update(`late-pay:${orderId}:${expires}`)
    .digest("hex")
    .slice(0, 24);
}

export function latePayToken(orderId: string): string {
  const expires = Math.floor(Date.now() / 1000) + LATE_PAY_DAYS * 86400;
  return `${expires}.${sign(orderId, expires)}`;
}

function tokenValid(orderId: string, token: string | null | undefined): boolean {
  const [exp, sig] = (token ?? "").split(".");
  const expires = Number(exp);
  if (!sig || !Number.isInteger(expires) || expires * 1000 < Date.now()) return false;
  return sameToken(sig, sign(orderId, expires));
}

/**
 * Only Razorpay orders can be paid late: a Razorpay order never expires and
 * takes one payment only, so reopening it can't charge twice. (A Cashfree
 * session is gone for good after its 30 minutes.)
 */
export function canPayLate(order: Pick<Order, "status" | "paymentProvider" | "cfOrderId">): boolean {
  return (
    (order.status === "pending" || order.status === "failed") &&
    order.paymentProvider === "razorpay" &&
    Boolean(order.cfOrderId) &&
    razorpayConfigured()
  );
}

/** True when this unpaid order came with a reminder's valid pass. */
export function latePayAllowed(
  order: Pick<Order, "id" | "status" | "paymentProvider" | "cfOrderId">,
  token: string | null | undefined
): boolean {
  return canPayLate(order) && tokenValid(order.id, token);
}
