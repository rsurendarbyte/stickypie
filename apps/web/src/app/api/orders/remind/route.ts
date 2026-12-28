// Payment reminder for an order that was never paid. The admin console calls
// this (it has no email or service keys of its own) and gets back the order's
// private pay link plus a ready message for WhatsApp; with email: true the
// shopper is also emailed. Only for an admin's access token.
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  SHOP_THEME,
  SUPPORT_EMAIL,
  formatDateTime,
  formatINR,
  orderCode,
  paymentReminderEmail,
  paymentReminderText,
} from "@stickypie/shared";
import { getDriver } from "@/lib/data";
import { sendEmail } from "@/lib/email";
import { guestOrderKey } from "@/lib/guest-order";
import { LATE_PAY_DAYS, canPayLate, latePayToken } from "@/lib/late-pay";
import { siteUrl } from "@/lib/mode";
import { reconcileOrderPayment } from "@/lib/payments";
import { getRzpOrder } from "@/lib/razorpay";
import { accountsEnabled, isAdminToken } from "@/lib/shopper";

const schema = z.object({ orderId: z.string().uuid(), email: z.boolean().default(false) });

export async function POST(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || !(await isAdminToken(token))) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const driver = getDriver();
  let order = await driver.getOrder(parsed.data.orderId);
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  // The money may have arrived since the admin page was drawn: ask Razorpay
  // first. (Only a paid order is settled here; an unpaid one keeps its status.)
  try {
    if (order.cfOrderId && canPayLate(order) && (await getRzpOrder(order.cfOrderId)).status === "paid") {
      order = await reconcileOrderPayment(order);
    }
  } catch {
    // Keep the status we have.
  }
  if (order.status !== "pending" && order.status !== "failed") {
    return NextResponse.json({ error: "This order is not waiting for payment any more." }, { status: 409 });
  }
  if (!canPayLate(order)) {
    return NextResponse.json(
      { error: "Only a Razorpay order can be paid from a reminder link. Ask the customer to order again." },
      { status: 409 }
    );
  }

  // Guest orders open with their key; an account's order asks them to sign in.
  const query = new URLSearchParams();
  if (accountsEnabled() && !order.userId) query.set("k", guestOrderKey(order.id));
  query.set("pay", latePayToken(order.id));
  const link = `${siteUrl()}/order/${order.id}?${query}`;

  const details = {
    name: order.customerName,
    code: orderCode(order.id),
    total: formatINR(order.total),
    items: order.items.map((i) => `${i.name} × ${i.quantity}`),
    payUrl: link,
    days: LATE_PAY_DAYS,
  };

  let emailed = false;
  if (parsed.data.email) {
    emailed = await sendEmail(
      order.email,
      paymentReminderEmail({ siteUrl: siteUrl(), supportEmail: SUPPORT_EMAIL, colors: SHOP_THEME }, details)
    );
    if (emailed) {
      // Shown under Payment on the admin order page.
      await driver
        .setPaymentNote(order.id, `Payment reminder emailed ${formatDateTime(new Date().toISOString())}`)
        .catch(() => {});
    }
  }
  return NextResponse.json({ ok: true, emailed, link, message: paymentReminderText(details), days: LATE_PAY_DAYS });
}
