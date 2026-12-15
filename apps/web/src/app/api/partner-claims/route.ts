import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { promoCode } from "@stickypie/shared";
import { getDriver } from "@/lib/data";

// A partner's admin asks which of its people claimed the free poster sticker, server-to-server:
//
//   GET /api/partner-claims?promo=<slug>
//   x-partner-key: <the partner's key, the same one its crew check uses>
//   → 200 { claims: [{ order, crew, name, status, at, paid_at, shipped_at, delivered_at }] }, newest first
//
// One row per order with the promotion's free code (FREE-<SLUG> or FREE-<SLUG>:<CREW>), cancelled and
// failed tries included so the partner sees them. crew: the partner's crew id from the code (null for
// claims from before crew codes). Never an address, phone or email: only the name on the order.
const KEYS: Record<string, string | undefined> = {
  offroadhunters: process.env.OFFROADHUNTERS_PARTNER_KEY,
};

function sameKey(given: string, expected: string) {
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const slug = (new URL(req.url).searchParams.get("promo") ?? "").trim().toLowerCase();
  const expected = KEYS[slug] ?? "";
  if (expected.length < 24 || !sameKey(req.headers.get("x-partner-key") ?? "", expected)) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const code = promoCode(slug);
  try {
    const orders = await getDriver().listOrdersByCode(code);
    const claims = orders.map((o) => {
      const crew = (o.discountCode ?? "").slice(code.length + 1).toLowerCase();
      return {
        order: o.id.slice(0, 8),
        crew: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(crew) ? crew : null,
        name: o.customerName.trim().slice(0, 60),
        status: o.status,
        at: o.createdAt,
        paid_at: o.paidAt,
        shipped_at: o.shippedAt,
        delivered_at: o.deliveredAt,
      };
    });
    return NextResponse.json({ claims }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    console.error("[partner-claims]", err);
    return NextResponse.json({ error: "Could not read the claims" }, { status: 502 });
  }
}
