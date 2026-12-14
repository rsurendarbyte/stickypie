import { NextResponse } from "next/server";
import { z } from "zod";
import {
  PROMO_CARD_INCHES,
  PROMO_STICKER_INCHES,
  PUZZLE_CARDS,
  customerSchema,
  finishLabel,
  formatDimensions,
  gstOnTop,
  promoCode,
  promoPoster,
  promoValue,
  puzzleBuildInches,
  sizeLabel,
} from "@stickypie/shared";
import { getDriver } from "@/lib/data";
import { GUEST_ORDERS_COOKIE, guestCookieOptions, withGuestOrder } from "@/lib/guest-order";
import { checkIndianAddress } from "@/lib/india-address";
import { UploadError, storeCustomFile } from "@/lib/custom-files";
import { LinkError, pictureFromLink, pictureSize } from "@/lib/link-picture";

const claimSchema = z.object({
  slug: z.string().trim().toLowerCase().max(40),
  /** The poster address from the partner's link. */
  img: z.string().trim().max(2000).optional(),
  customer: customerSchema,
});
/** Partner posters are kept up to this size (12×18 print). */
const POSTER_MAX_BYTES = 12 * 1024 * 1024;
/** A poster the partner's page handed over (postMessage), sent with the claim. */
const SENT_MAX_BYTES = 8 * 1024 * 1024;

/**
 * A partner's winner claims the free poster: the partner's poster as a 4″
 * poster sticker (its own shape, uncropped) or a 12×18 puzzle poster, shipping
 * free, nothing to pay. One claim per phone and email
 * per promotion (the order carries code FREE-<SLUG>). The order is paid at
 * once (₹0) and opens like a guest order.
 */
export async function POST(req: Request) {
  // JSON, or multipart (data = the same JSON, poster = the picture the partner's page sent)
  let body: unknown = null;
  let sent: File | null = null;
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const data = form?.get("data");
    const file = form?.get("poster");
    try {
      body = typeof data === "string" ? JSON.parse(data) : null;
    } catch {}
    sent = file instanceof File && file.size > 0 ? file : null;
    if (!sent) return NextResponse.json({ error: "Your poster didn't reach us. Please open the offer again." }, { status: 400 });
    if (sent.size > SENT_MAX_BYTES) return NextResponse.json({ error: "That poster is too big." }, { status: 400 });
  } else {
    body = await req.json().catch(() => null);
  }
  const parsed = claimSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check your details" }, { status: 400 });
  }
  const driver = getDriver();
  const promo = (await driver.getPromos()).find((p) => p.slug === parsed.data.slug && p.active);
  if (!promo) return NextResponse.json({ error: "This offer has ended." }, { status: 404 });

  const poster = sent ? "sent" : promoPoster(promo, parsed.data.img);
  if (!poster) {
    return NextResponse.json({ error: `This poster isn't from ${promo.partner}. Please open the link from ${promo.partner} again.` }, { status: 400 });
  }

  const customer = { ...parsed.data.customer, email: parsed.data.customer.email.toLowerCase() };
  const where = await checkIndianAddress(customer.pincode, customer.state);
  if (!where.ok) return NextResponse.json({ error: where.error }, { status: 400 });

  const code = promoCode(promo.slug);
  if (await driver.discountCodeUsed(code, customer)) {
    return NextResponse.json(
      { error: "You've already claimed this free poster. It's one per person.", code: "already_claimed" },
      { status: 409 }
    );
  }

  // The partner's poster is copied to our storage now, so it's there to print
  // even if the partner's site changes later.
  // A sticker keeps the poster's own shape, read from the file (tall 9:16 if unknown).
  let imageUrl = poster;
  let aspect = 9 / 16;
  if (sent) {
    // handed over by the partner's page: kept here, since nothing else holds it
    try {
      const bytes = new Uint8Array(await sent.arrayBuffer());
      const size = pictureSize(bytes);
      if (size && size.width > 0 && size.height > 0) aspect = size.width / size.height;
      imageUrl = (await storeCustomFile(sent, "promo-posters", SENT_MAX_BYTES)).url;
    } catch (err) {
      if (err instanceof UploadError) return NextResponse.json({ error: err.message }, { status: 400 });
      console.error("[promo claim] sent poster", err);
      return NextResponse.json({ error: "Couldn't save your poster. Please try again in a moment." }, { status: 502 });
    }
  } else if (parsed.data.img || promo.reward === "sticker") {
    try {
      const { bytes, type } = await pictureFromLink(poster);
      const size = pictureSize(bytes);
      if (size && size.width > 0 && size.height > 0) aspect = size.width / size.height;
      if (parsed.data.img) {
        const stored = await storeCustomFile(new File([bytes as BlobPart], "poster", { type }), "promo-posters", POSTER_MAX_BYTES);
        imageUrl = stored.url;
      }
    } catch (err) {
      console.error("[promo claim] poster", err);
      const message = err instanceof LinkError || err instanceof UploadError ? err.message : "";
      return NextResponse.json(
        { error: `Couldn't get the poster from ${promo.partner}. ${message} Please try again in a moment.`.replace(/\s+/g, " ") },
        { status: 502 }
      );
    }
  }

  const settings = await driver.getSettings();
  const gst = gstOnTop(settings, 0, 0);
  const value = promoValue(promo.reward);
  const line =
    promo.reward === "sticker"
      ? {
          name: `${promo.partner} poster · Free poster sticker`,
          sizeInches: PROMO_STICKER_INCHES,
          // the whole poster, its own shape: "4″ — 2.25 × 4 in · Poster sticker"
          // printed as the shopper saw it: a white die-cut border (4% of the width) round the uncropped poster
          sizeLabel: `${sizeLabel(PROMO_STICKER_INCHES, aspect)} · Poster sticker, white die-cut border (whole poster, no crop)`,
        }
      : {
          name: `${promo.partner} poster · Free puzzle poster`,
          sizeInches: PROMO_CARD_INCHES,
          // "Puzzle poster" in the label: the admin prints it as the 9 cards
          sizeLabel: `${PUZZLE_CARDS} cards × ${sizeLabel(PROMO_CARD_INCHES, 2 / 3)} · builds ${formatDimensions(puzzleBuildInches(PROMO_CARD_INCHES), 2 / 3)} · ${finishLabel("puzzle")}`,
        };
  const order = await driver.createOrder({
    customer,
    items: [{ productId: null, unitPrice: value, quantity: 1, imageUrl, ...line }],
    subtotal: value,
    shippingFee: 0,
    gstAmount: gst.amount,
    gstRate: gst.rate,
    discountAmount: value,
    discountCode: code,
    total: 0,
    paymentProvider: "simulator",
    userId: null,
  });
  await driver.markOrderPaid(order.id, { note: `Free poster from ${promo.partner} (${code}), nothing to pay` });

  const res = NextResponse.json({ orderId: order.id });
  const { cookies } = await import("next/headers");
  const current = (await cookies()).get(GUEST_ORDERS_COOKIE)?.value;
  res.cookies.set(GUEST_ORDERS_COOKIE, withGuestOrder(current, order.id), guestCookieOptions);
  return res;
}
