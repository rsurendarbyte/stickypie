import { NextResponse } from "next/server";
import { z } from "zod";
import { getDriver } from "@/lib/data";
import { cashfreeConfigured, razorpayConfigured } from "@/lib/mode";
import { reopenPayment } from "@/lib/pay-session";
import { holdsGuestOrder } from "@/lib/guest-order";
import { latePayAllowed } from "@/lib/late-pay";
import { accountsEnabled, shopperFromRequest } from "@/lib/shopper";

const bodySchema = z.object({
  orderId: z.string().uuid(),
  k: z.string().max(64).optional(),
  /** A payment reminder's pass (?pay=…): reopens the order after its payment window. */
  late: z.string().max(64).optional(),
});

/**
 * "Pay now" on an unpaid order: reopens the SAME gateway payment (Cashfree
 * session or Razorpay order) — never a new one, so the shopper can't end up
 * paying twice. Once the payment window has closed the order is marked
 * failed and they check out again, unless they came from a payment reminder
 * we sent (its link reopens the same order for a few days).
 */
export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const driver = getDriver();
  const order = await driver.getOrder(parsed.data.orderId);
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  if (accountsEnabled() && order.userId) {
    const shopper = await shopperFromRequest(req);
    if (!shopper || shopper.id !== order.userId) {
      return NextResponse.json(
        { error: "Please sign in to pay for this order.", code: "auth_required" },
        { status: 401 }
      );
    }
  } else if (accountsEnabled() && !(await holdsGuestOrder(order, parsed.data.k))) {
    // A guest order reopens only with its key (this browser's cookie or the
    // order link), since the payment session carries the shopper's details.
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const gatewayReady =
    (order.paymentProvider === "cashfree" && cashfreeConfigured()) ||
    (order.paymentProvider === "razorpay" && razorpayConfigured());
  if (!gatewayReady) {
    return NextResponse.json({ mode: "simulator", url: `/pay/simulator?order=${order.id}` });
  }
  const late = latePayAllowed(order, parsed.data.late);
  if (order.status !== "pending" && !(late && order.status === "failed")) {
    return NextResponse.json({ mode: "paid", url: `/order/${order.id}` });
  }

  try {
    const session = await reopenPayment(order, { late });
    if (session) return NextResponse.json(session);
    return NextResponse.json(
      { error: "This payment link has expired — please check out again.", code: "expired" },
      { status: 410 }
    );
  } catch (err) {
    console.error("[pay/retry]", order.id, err);
    return NextResponse.json({ error: "Couldn't reach the payment service. Please try again." }, { status: 502 });
  }
}
