import { NextResponse } from "next/server";
import { z } from "zod";
import {
  PROMO_CARD_INCHES,
  PROMO_STICKER_INCHES,
  PROMO_STICKER_PAID_PRICE,
  PUZZLE_CARDS,
  customerSchema,
  finishLabel,
  formatDimensions,
  gstOnTop,
  promoCode,
  promoCrewCode,
  promoPoster,
  promoValue,
  puzzleBuildInches,
  shippingFor,
  sizeLabel,
} from "@stickypie/shared";
import { getDriver } from "@/lib/data";
import { GUEST_ORDERS_COOKIE, guestCookieOptions, withGuestOrder } from "@/lib/guest-order";
import { checkIndianAddress } from "@/lib/india-address";
import { UploadError, storeCustomFile } from "@/lib/custom-files";
import { LinkError, pictureFromLink, pictureSize } from "@/lib/link-picture";
import { deletePartnerPosters, readPartnerPoster } from "@/lib/partner-posters";
import { crewFromPoster, crewPhone } from "@/lib/partner-crew";
import { checkoutGateway, paymentSimulatorAllowed } from "@/lib/mode";
import { openNewPayment } from "@/lib/pay-session";

const claimSchema = z.object({
  slug: z.string().trim().toLowerCase().max(40),
  /** The poster address from the partner's link. */
  img: z.string().trim().max(2000).optional(),
  /** Or the id of a poster the partner uploaded (/api/partner-posters). */
  poster: z.string().trim().max(64).optional(),
  /** The partner's crew in the link: the sticker is free only for a mobile number on its booking (partner-crew). */
  crew: z.string().trim().max(64).optional(),
  /** Pay for it (PROMO_STICKER_PAID_PRICE + shipping) when it isn't free: sent after the shopper agrees. */
  pay: z.boolean().optional(),
  customer: customerSchema,
});
/** Partner posters are kept up to this size (12×18 print). */
const POSTER_MAX_BYTES = 12 * 1024 * 1024;

/**
 * A partner's winner claims the free poster: the partner's poster as a 4″
 * poster sticker (its own shape, uncropped) or a 12×18 puzzle poster, shipping
 * free, nothing to pay. One claim per phone and email
 * per promotion (the order carries code FREE-<SLUG>); a partner crew's
 * claim is one per crew instead (FREE-<SLUG>:<CREW>). The order is paid at
 * once (₹0) and opens like a guest order.
 *
 * A poster sticker that isn't free (this phone or email already claimed one,
 * the partner says the number isn't on the crew's booking, or a partner that
 * checks crews gets a link with no crew it knows) answers 402 with the
 * price; sent again with pay: true it's an ordinary paid order of
 * PROMO_STICKER_PAID_PRICE + shipping (+ GST) and answers the payment to open.
 */
export async function POST(req: Request) {
  const parsed = claimSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check your details" }, { status: 400 });
  }
  const driver = getDriver();
  const promo = (await driver.getPromos()).find((p) => p.slug === parsed.data.slug && p.active);
  if (!promo) return NextResponse.json({ error: "This offer has ended." }, { status: 404 });

  const uploadedId = parsed.data.poster;
  const uploaded = uploadedId ? await readPartnerPoster(promo.slug, uploadedId) : null;
  if (uploadedId && !uploaded) {
    return NextResponse.json(
      { error: `This sticker link has expired. Open the offer again from your ${promo.partner} result page.` },
      { status: 410 }
    );
  }
  const poster = uploaded ? "uploaded" : promoPoster(promo, parsed.data.img);
  if (!poster) {
    return NextResponse.json({ error: `This poster isn't from ${promo.partner}. Please open the link from ${promo.partner} again.` }, { status: 400 });
  }

  const customer = { ...parsed.data.customer, email: parsed.data.customer.email.toLowerCase() };
  const where = await checkIndianAddress(customer.pincode, customer.state);
  if (!where.ok) return NextResponse.json({ error: where.error, code: "outside_india" }, { status: 400 });

  // the crew from the link, else from the partner's poster address (older links carry no crew=)
  const crewParam = parsed.data.crew || crewFromPoster(promo.slug, parsed.data.img);
  const { name, email, address1, address2, city, state, pincode } = customer;
  const crew =
    promo.reward === "sticker"
      ? await crewPhone(promo.slug, crewParam, customer.phone, {
          customer: { name, email, address1, address2: address2 ?? null, city, state, pincode },
          poster: poster === "uploaded" ? undefined : poster,
        })
      : "unknown";
  // A crew the partner knows: one free sticker per crew, whoever on it claims (its own code).
  // A partner that does not check crews, or one that cannot be asked right now: one per phone and email.
  const crewId = (crew === "match" || crew === "no_phone") && crewParam ? crewParam : null;
  const code = crewId ? promoCrewCode(promo.slug, crewId) : promoCode(promo.slug);
  // Not on the crew, or no crew the partner knows (an old link, a made-up id): never free.
  const refused = crew === "no_match" || crew === "no_crew";
  const claimed = refused
    ? false
    : crewId ? await driver.discountCodeTaken(code) : await driver.discountCodeUsed(code, customer);
  const free = !claimed && !refused;
  if (!free && promo.reward !== "sticker") {
    return NextResponse.json(
      { error: "You've already claimed this free poster. It's one per person.", code: "already_claimed" },
      { status: 409 }
    );
  }
  const settings = await driver.getSettings();
  const shippingFee = free ? 0 : shippingFor(settings, customer.pincode, customer.state).fee;
  if (!free && !parsed.data.pay) {
    const gst = gstOnTop(settings, PROMO_STICKER_PAID_PRICE, shippingFee);
    return NextResponse.json(
      {
        code: claimed ? "already_claimed" : crew === "no_crew" ? "no_crew" : "not_on_crew",
        error: claimed
          ? crewId
            ? "Your crew's free sticker has already been claimed. It's one per crew."
            : "You've already claimed your free sticker. It's one per person."
          : crew === "no_crew"
            ? `This link doesn't say which crew you are. Open "Get this poster as a sticker" again from your crew's result page on ${promo.partner} to get it free.`
            : `This mobile number isn't on this crew's booking with ${promo.partner}. The free sticker is for the driver, co-driver or the person who booked: use that number.`,
        price: PROMO_STICKER_PAID_PRICE,
        shipping: shippingFee,
        gst: gst.amount,
        total: PROMO_STICKER_PAID_PRICE + shippingFee + gst.amount,
      },
      { status: 402 }
    );
  }
  const provider = free ? "simulator" : checkoutGateway(settings.paymentGateway) ?? (paymentSimulatorAllowed() ? "simulator" : null);
  if (!provider) {
    console.error("[promo claim] No payment gateway keys are configured on the production site.");
    return NextResponse.json({ error: "Payments are temporarily unavailable. Please try again soon." }, { status: 503 });
  }

  // The partner's poster is copied to our storage now, so it's there to print
  // even if the partner's site changes later.
  // A sticker keeps the poster's own shape, read from the file (tall 9:16 if unknown).
  let imageUrl = poster;
  let aspect = 9 / 16;
  if (uploaded) {
    // the partner's upload becomes this order's print file; the private copy goes
    try {
      const size = pictureSize(uploaded.bytes);
      if (size && size.width > 0 && size.height > 0) aspect = size.width / size.height;
      imageUrl = (await storeCustomFile(new File([uploaded.bytes as BlobPart], "poster", { type: uploaded.type }), "promo-posters", POSTER_MAX_BYTES)).url;
    } catch (err) {
      console.error("[promo claim] uploaded poster", err);
      return NextResponse.json({ error: "Couldn't keep your poster. Please try again in a moment." }, { status: 502 });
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

  const value = promoValue(promo.reward);
  const line =
    promo.reward === "sticker"
      ? {
          name: `${promo.partner} poster · ${free ? "Free poster sticker" : "Poster sticker"}`,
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
  if (!free) {
    // the paid sticker: an ordinary order, paid on the shop's gateway like any checkout
    const gst = gstOnTop(settings, PROMO_STICKER_PAID_PRICE, shippingFee);
    const paid = await driver.createOrder({
      customer,
      items: [{ productId: null, unitPrice: PROMO_STICKER_PAID_PRICE, quantity: 1, imageUrl, ...line }],
      subtotal: PROMO_STICKER_PAID_PRICE,
      shippingFee,
      gstAmount: gst.amount,
      gstRate: gst.rate,
      discountAmount: 0,
      discountCode: null,
      total: PROMO_STICKER_PAID_PRICE + shippingFee + gst.amount,
      paymentProvider: provider,
      userId: null,
    });
    if (uploaded) await deletePartnerPosters([`${promo.slug}/${uploadedId}`]);
    let session: unknown;
    if (provider === "simulator") session = { mode: "simulator", url: `/pay/simulator?order=${paid.id}` };
    else {
      try {
        session = await openNewPayment(paid);
      } catch (err) {
        console.error(`[promo claim] ${provider} order creation failed:`, err);
        await driver.markOrderFailed(paid.id, err instanceof Error ? err.message : "Gateway error").catch(() => {});
        return NextResponse.json({ error: "Payment gateway error. Please try again in a moment." }, { status: 502 });
      }
    }
    const res = NextResponse.json(session);
    const { cookies } = await import("next/headers");
    const current = (await cookies()).get(GUEST_ORDERS_COOKIE)?.value;
    res.cookies.set(GUEST_ORDERS_COOKIE, withGuestOrder(current, paid.id), guestCookieOptions);
    return res;
  }

  const gst = gstOnTop(settings, 0, 0);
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
  if (uploaded) await deletePartnerPosters([`${promo.slug}/${uploadedId}`]);
  await driver.markOrderPaid(order.id, { note: `Free poster from ${promo.partner} (${code}), nothing to pay` });

  const res = NextResponse.json({ orderId: order.id });
  const { cookies } = await import("next/headers");
  const current = (await cookies()).get(GUEST_ORDERS_COOKIE)?.value;
  res.cookies.set(GUEST_ORDERS_COOKIE, withGuestOrder(current, order.id), guestCookieOptions);
  return res;
}
