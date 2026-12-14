import { NextResponse } from "next/server";
import {
  AVATAR_STICKER_NAME,
  CUSTOM_STICKER_NAME,
  QR_STICKER_NAME,
  TEXT_STICKER_NAME,
  formatInches,
  belowMinimum,
  checkoutSchema,
  avatarBook,
  avatarBookLabel,
  avatarMaxSheets,
  avatarSheetsPrice,
  customSizeLabel,
  customSizes,
  isCustomProductId,
  gstOnTop,
  formatINR,
  bestOffer,
  couponDiscount,
  PUZZLE_CODE,
  shippingFor,
  priceForSize,
  sizeLabel,
  packPosterSizes,
  packSizeSummary,
  finishLabel,
  formatDimensions,
  puzzleBuildInches,
  withFinish,
  PUZZLE_CARDS,
  isMiniPosterProduct,
  isLockedWall,
  isWallSetOnly,
  isOwnPoster,
  OWN_POSTER_NAME,
  PHOTO_PUZZLE_NAME,
  PHOTO_PUZZLE_PRICES,
  wallLayout,
  type NewOrderInput,
  type Order,
  type PosterFinish,
} from "@stickypie/shared";
import { isOwnPosterFile } from "@/lib/custom-files";
import { GUEST_ORDERS_COOKIE, guestCookieOptions, withGuestOrder } from "@/lib/guest-order";
import { getDriver } from "@/lib/data";
import { checkIndianAddress } from "@/lib/india-address";
import { cashfreeConfigured, checkoutGateway, paymentSimulatorAllowed, razorpayConfigured } from "@/lib/mode";
import { puzzlePrizeFromRequest } from "@/lib/puzzle-offer";
import { openNewPayment, reopenPayment, reuseWindowStart } from "@/lib/pay-session";
import { accountsEnabled, shopperFromRequest } from "@/lib/shopper";

export async function POST(req: Request) {
  if (!cashfreeConfigured() && !razorpayConfigured() && !paymentSimulatorAllowed()) {
    console.error("[checkout] No payment gateway keys are configured on the production site.");
    return NextResponse.json(
      { error: "Payments are temporarily unavailable. Please try again soon." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json({ error: first?.message ?? "Invalid input" }, { status: 400 });
  }
  // A signed-in shopper orders on their account; anyone else orders as a guest
  // (the order then opens from this browser's cookie or its order link).
  let userId: string | null = null;
  let customer = parsed.data.customer;
  const { items } = parsed.data;
  if (accountsEnabled() && req.headers.get("authorization")) {
    const shopper = await shopperFromRequest(req);
    if (!shopper) {
      return NextResponse.json(
        { error: "Please sign in to place your order.", code: "auth_required" },
        { status: 401 }
      );
    }
    userId = shopper.id;
    customer = { ...customer, email: shopper.email };
  }

  // Emails match accounts in lower case (a guest's orders join their account later).
  customer = { ...customer, email: customer.email.toLowerCase() };

  // India only: the PIN must be a real Indian PIN in the chosen state.
  const where = await checkIndianAddress(customer.pincode, customer.state);
  if (!where.ok) {
    return NextResponse.json({ error: where.error, code: "outside_india" }, { status: 400 });
  }

  const driver = getDriver();
  const settings = await driver.getSettings();

  // Custom stickers (artwork uploaded after payment) are priced per size from
  // admin → Settings. One order line per design, so each keeps its own artwork.
  const wallItems = items.filter((item) => item.customKind === "wall");
  const photoPuzzles = items.filter((item) => item.customKind === "puzzle");
  const customItems = items.filter(
    (item) => isCustomProductId(item.productId) && item.customKind !== "wall" && item.customKind !== "puzzle"
  );
  // Custom and regular stickers can share one order: regular lines are priced
  // from the catalogue below, custom lines from these per-size prices, and the
  // order page asks for the custom artwork once it's paid.
  const customPrice = new Map(customSizes(settings.customPrices).map((s) => [s.inches, s.price]));
  const qrPrice = new Map(customSizes(settings.qrPrices).map((s) => [s.inches, s.price]));
  const textPrice = new Map(customSizes(settings.textPrices).map((s) => [s.inches, s.price]));
  // Avatar sticker sheets: one sheet per style (from the admin's list), at least
  // the minimum, priced per sheet.
  const book = avatarBook(settings);
  const styleNames = new Set(settings.avatarStyles.map((s) => s.label));
  const priceFor = (item: (typeof customItems)[number]) => {
    if (item.customKind === "avatar") {
      const spec = item.customSpec?.kind === "avatar" ? item.customSpec : null;
      const sheets = spec?.styles.length ?? 0;
      const fits =
        book &&
        spec?.pages === sheets &&
        sheets >= book.pages &&
        sheets <= avatarMaxSheets(styleNames.size) &&
        new Set(spec.styles).size === sheets &&
        spec.styles.every((s) => styleNames.has(s));
      return fits ? avatarSheetsPrice(book, sheets) : undefined;
    }
    return (item.customKind === "qr" ? qrPrice : item.customKind === "text" ? textPrice : customPrice).get(item.size ?? -1);
  };
  for (const item of customItems) {
    // QR / name stickers carry what to draw instead of an uploaded image;
    // avatar books carry the page styles (the photo follows after paying).
    const drawn = item.customKind === "qr" || item.customKind === "text" || item.customKind === "avatar";
    if (drawn && item.customSpec?.kind !== item.customKind) {
      return NextResponse.json(
        { error: "Please make your custom sticker again — its details are missing.", code: "spec_missing" },
        { status: 409 }
      );
    }
    if ((item.size == null && item.customKind !== "avatar") || priceFor(item) === undefined) {
      return NextResponse.json(
        {
          error:
            item.customKind === "avatar"
              ? "The avatar sticker packs have changed. Please pick your styles again."
              : "A custom sticker size in your cart is no longer offered. Please choose a size again.",
          code: "size_unavailable",
        },
        { status: 409 }
      );
    }
  }

  // Merge duplicate lines (same product + size), then re-price everything server-side.
  const lines = new Map<string, { productId: string; size: number | null; finish: PosterFinish; quantity: number }>();
  for (const item of items) {
    if (isCustomProductId(item.productId)) continue;
    const size = item.size ?? null;
    const finish = item.finish ?? "poster";
    const key = `${item.productId}:${size ?? ""}:${finish}`;
    const line = lines.get(key) ?? { productId: item.productId, size, finish, quantity: 0 };
    line.quantity += item.quantity;
    lines.set(key, line);
  }
  // Stock is shared by every size of a sticker.
  const qtyById = new Map<string, number>();
  for (const line of lines.values()) {
    qtyById.set(line.productId, (qtyById.get(line.productId) ?? 0) + line.quantity);
  }

  const products = qtyById.size ? await driver.getProductsByIds([...qtyById.keys()]) : [];
  const byId = new Map(products.map((p) => [p.id, p]));

  for (const [productId, quantity] of qtyById) {
    const product = byId.get(productId);
    if (!product || !product.isActive) {
      return NextResponse.json(
        { error: "Some items in your cart are no longer available. Please review your cart." },
        { status: 409 }
      );
    }
    // A calendar month (or any wall-set-only poster) is sold only inside its wall set.
    if (isWallSetOnly(product) && product.packItems.length === 0) {
      return NextResponse.json(
        { error: `"${product.name}" is sold only as part of its full wall set. Please remove it and add the wall set instead.` },
        { status: 409 }
      );
    }
    if (product.stock !== null && product.stock < quantity) {
      return NextResponse.json(
        {
          error:
            product.stock === 0
              ? `"${product.name}" just sold out. Please remove it from your cart.`
              : `Only ${product.stock} × "${product.name}" left. Please update your cart.`,
        },
        { status: 409 }
      );
    }
  }

  // Poster packs print as their posters: freeze each pack's posters on its order line.
  const packIds = [...new Set(products.flatMap((p) => p.packItems))];
  const packPosters = new Map(
    (packIds.length ? await driver.getProductsByIds(packIds) : []).map((p) => [p.id, p])
  );

  const orderItems: NewOrderInput["items"] = [];
  for (const line of lines.values()) {
    const product = byId.get(line.productId)!;
    // A puzzle poster has its own prices (shared PUZZLE_POSTER_PRICES), never the cart's.
    const priced = priceForSize(withFinish(product, line.finish), line.size);
    if (!priced) {
      return NextResponse.json(
        {
          error: `The size you picked for "${product.name}" is no longer available. Please choose a size again.`,
          code: "size_unavailable",
        },
        { status: 409 }
      );
    }
    const sizesOf = packPosterSizes(product);
    const posters = product.packItems.flatMap((id, i) => {
      const p = packPosters.get(id);
      return p ? [{ name: p.name, imageUrl: p.imageUrl, inches: sizesOf[i], productId: p.id }] : [];
    });
    if (product.packItems.length > 0 && posters.length === 0) {
      return NextResponse.json(
        { error: `"${product.name}" can't be ordered right now. Please remove it from your cart.` },
        { status: 409 }
      );
    }
    const mini = isMiniPosterProduct(product) && product.packItems.length === 0;
    const label =
      line.size == null
        ? null
        : mini && line.finish === "puzzle"
          ? // printing: 9 cards of this size, cut from the picture blown up 3 × 3
            `${PUZZLE_CARDS} cards × ${sizeLabel(line.size, product.aspectRatio)} · builds ${formatDimensions(puzzleBuildInches(line.size), product.aspectRatio)} · ${finishLabel(line.finish)}`
          : `${sizeLabel(line.size, product.aspectRatio)}${mini ? ` · ${finishLabel(line.finish)}` : ""}`;
    orderItems.push({
      productId: line.productId,
      name: product.name,
      unitPrice: priced.price,
      quantity: line.quantity,
      imageUrl: product.imageUrl,
      // A pack has one price; its posters keep their own sizes.
      sizeInches: posters.length ? null : line.size,
      sizeLabel: posters.length ? packSizeSummary(posters.map((p) => p.inches)) : label,
      packPosters: posters.length ? posters : null,
    });
  }

  for (const item of customItems) {
    orderItems.push({
      productId: null,
      name:
        item.customKind === "qr"
          ? QR_STICKER_NAME
          : item.customKind === "text"
            ? TEXT_STICKER_NAME
            : item.customKind === "avatar"
              ? AVATAR_STICKER_NAME
              : CUSTOM_STICKER_NAME,
      unitPrice: priceFor(item)!,
      quantity: item.quantity,
      imageUrl: "",
      sizeInches: item.customKind === "avatar" ? null : item.size!,
      sizeLabel:
        item.customKind === "qr"
          ? `${formatInches(item.size!)}″ QR code sticker — longest side ${formatInches(item.size!)} in`
          : item.customKind === "text"
            ? `${formatInches(item.size!)}″ name sticker — longest side ${formatInches(item.size!)} in`
            : item.customKind === "avatar" && item.customSpec?.kind === "avatar"
              ? avatarBookLabel(item.customSpec.pages, !!item.customSpec.couple)
              : customSizeLabel(item.size!),
      isCustom: true,
      customRef: item.customRef ?? null,
      customSpec:
        item.customSpec && item.customSpec.kind !== "wall" && item.customSpec.kind !== "puzzle" && item.customKind === item.customSpec.kind
          ? item.customSpec
          : null,
    });
  }

  // A photo puzzle: the shopper's own picture (already stored when they pressed Pay)
  // as a puzzle poster. Its size label says "Puzzle poster", so the admin's
  // download, print sheets and the puzzle prize treat it like any puzzle poster.
  for (const item of photoPuzzles) {
    const spec = item.customSpec?.kind === "puzzle" ? item.customSpec : null;
    const price = PHOTO_PUZZLE_PRICES[item.size ?? -1];
    if (!spec?.own || !isOwnPosterFile(spec.own)) {
      return NextResponse.json({ error: "Your photo didn't reach us. Please try again.", code: "puzzle_photo" }, { status: 409 });
    }
    if (!price) {
      return NextResponse.json(
        { error: "That photo puzzle size isn't offered any more. Please pick a size again.", code: "size_unavailable" },
        { status: 409 }
      );
    }
    orderItems.push({
      productId: null,
      name: PHOTO_PUZZLE_NAME,
      unitPrice: price,
      quantity: item.quantity,
      imageUrl: spec.own,
      sizeInches: item.size!,
      sizeLabel: `${PUZZLE_CARDS} cards × ${sizeLabel(item.size!, 2 / 3)} · builds ${formatDimensions(puzzleBuildInches(item.size!), 2 / 3)} · ${finishLabel("puzzle")}`,
    });
  }

  // A wall the shopper built: one line that prints as its posters, priced poster
  // by poster from the catalogue. Always on poster paper.
  for (const item of wallItems) {
    const spec = item.customSpec?.kind === "wall" ? item.customSpec : null;
    const set = spec?.set ? ((await driver.getProductsByIds([spec.set]))[0] ?? null) : null;
    const layout = spec && !spec.set ? wallLayout(spec.layout) : null;
    const spots = set ? packPosterSizes(set) : layout?.tiles.map((tile) => tile.inches);
    if (!spec || !spots || spec.posters.length !== spots.length || (spec.set && (!set?.isActive || set.stock === 0))) {
      return NextResponse.json(
        { error: "This wall has changed. Please remove it from your cart and pick it again.", code: "wall_changed" },
        { status: 409 }
      );
    }
    // A locked wall (a calendar…) is sold exactly as made: every spot must hold its own poster.
    if (set && isLockedWall(set) && spec.posters.some((id, i) => id !== set.packItems[i])) {
      return NextResponse.json(
        { error: `"${set.name}" is sold only as the full set. Please remove it from your cart and add it again.`, code: "wall_changed" },
        { status: 409 }
      );
    }
    const found = new Map((await driver.getProductsByIds(spec.posters.filter((id) => !isOwnPoster(id)))).map((p) => [p.id, p]));
    const posters: { name: string; imageUrl: string; inches: number; own?: boolean; productId?: string }[] = [];
    let price = 0;
    for (const [i, id] of spec.posters.entries()) {
      const inches = spots[i];
      // The shopper's own picture: already stored, so only its address is checked here.
      if (isOwnPoster(id)) {
        const imageUrl = spec.own?.[id];
        if (!set || !imageUrl || !isOwnPosterFile(imageUrl)) {
          return NextResponse.json({ error: "Your own poster didn't reach us. Please try again.", code: "wall_changed" }, { status: 409 });
        }
        posters.push({ name: OWN_POSTER_NAME, imageUrl, inches, own: true });
        continue;
      }
      const poster = found.get(id);
      // wall-set-only posters can't be swapped onto another wall
      const allowed = poster && (!isWallSetOnly(poster) || set?.packItems.includes(id));
      const priced = allowed && poster.isActive && poster.stock !== 0 && isMiniPosterProduct(poster) ? priceForSize(poster, inches) : null;
      if (!poster || !priced) {
        return NextResponse.json(
          {
            error: `${poster ? `"${poster.name}"` : "A poster on your wall"} isn't available any more. Please swap it on your wall.`,
            code: "wall_changed",
          },
          { status: 409 }
        );
      }
      // the id lets the admin and print jobs find this poster's private print file
      posters.push({ name: poster.name, imageUrl: poster.imageUrl, inches, productId: poster.id });
      price += priced.price;
    }
    orderItems.push({
      productId: set?.id ?? null,
      name: set ? `${set.name} · Your picks` : `Your wall · ${layout!.name}`,
      // A wall set keeps its one price, whichever posters are on it.
      unitPrice: set ? set.price : price,
      quantity: set ? item.quantity : 1,
      imageUrl: posters[0].imageUrl,
      sizeInches: null,
      sizeLabel: packSizeSummary(posters.map((p) => p.inches)),
      packPosters: posters,
    });
  }

  const subtotal = orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const shortBy = belowMinimum(settings, subtotal, orderItems);
  if (shortBy > 0) {
    return NextResponse.json(
      {
        error: `Minimum order is ${formatINR(settings.minOrder)} — add ${formatINR(shortBy)} more to check out.`,
        code: "min_order",
      },
      { status: 400 }
    );
  }
  // An earlier order with exactly these lines (double click, back from the gateway…).
  const posterFiles = (posters?: { imageUrl: string }[] | null) => (posters ?? []).map((p) => p.imageUrl.split("/").pop()).join();
  const sameItems = (o: Order) =>
    o.items.length === orderItems.length &&
    orderItems.every((i) =>
      o.items.some(
        (x) =>
          x.productId === i.productId &&
          (x.sizeInches ?? null) === i.sizeInches &&
          (x.sizeLabel ?? null) === (i.sizeLabel ?? null) &&
          x.quantity === i.quantity &&
          x.unitPrice === i.unitPrice &&
          // A wall with other posters on it is another order, at the same price.
          posterFiles(x.packPosters) === posterFiles(i.packPosters)
      )
    );
  // Thank-you offer the admin approved for this customer (their account email):
  // applied by itself, once. Skipped while a different unpaid order of theirs
  // is still holding it, so one offer can't be paid for twice.
  // Guests type any email, so offers wait for the account they were made for.
  let offer = userId ? bestOffer(await driver.listOpenCouponsFor(customer.email)) : null;
  if (offer && userId) {
    const since = new Date(Date.now() - 60 * 60_000).toISOString();
    const holding = (await driver.listPendingOrdersForUser(userId, since)).some(
      (o) => o.discountCode === offer!.code && !sameItems(o)
    );
    if (holding) offer = null;
  }
  // Poster puzzle prize (signed cookie): its percent comes off the puzzle posters
  // in the order only, never the rest. Used when that saves more than the
  // thank-you offer (which is on the whole order), once per phone and email (a
  // paid order with this code ends it); an order without a puzzle poster leaves
  // it unused. The percent is admin's (Features), read now.
  const puzzlePercent = await driver.getPuzzlePercent();
  const puzzleSubtotal = orderItems.filter((item) => /puzzle poster/i.test(item.sizeLabel ?? "")).reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const offerAmount = offer ? couponDiscount(subtotal, offer.percent) : 0;
  const puzzle =
    puzzleSubtotal > 0 &&
    couponDiscount(puzzleSubtotal, puzzlePercent) > offerAmount &&
    (await puzzlePrizeFromRequest()) !== null &&
    (await driver.getFeatures()).posterPuzzle &&
    !(await driver.discountCodeUsed(PUZZLE_CODE, customer));
  const discount = puzzle ? { code: PUZZLE_CODE, percent: puzzlePercent } : offer;
  const discountCode = discount?.code ?? null;
  const discountAmount = puzzle ? couponDiscount(puzzleSubtotal, puzzlePercent) : offerAmount;
  // Always charged, by distance from the dispatch PIN code (zones set in the admin).
  const shippingFee = shippingFor(settings, customer.pincode, customer.state).fee;
  // GST is added on top of sticker prices (after the discount) + shipping (rate from admin → Settings).
  const gst = gstOnTop(settings, subtotal - discountAmount, shippingFee);
  const total = subtotal - discountAmount + shippingFee + gst.amount;
  // Gateway picked in admin → Settings (falls back to whichever has keys).
  const provider = checkoutGateway(settings.paymentGateway) ?? "simulator";
  // For the admin's Carts page: a failed link must never stop a checkout.
  const linkCart = async (orderId: string) => {
    if (!parsed.data.cartToken) return;
    await driver
      .linkCartToOrder(parsed.data.cartToken, orderId, userId)
      .catch((err) => console.error("[checkout] could not link cart", err));
  };

  // Same cart submitted again while an earlier attempt is still payable
  // (double click, back from the gateway, second tab): reuse that order and
  // its gateway payment instead of creating a second one that could also be paid.
  if (provider !== "simulator" && userId) {
    const sameCart = (o: Order) => o.paymentProvider === provider && o.total === total && sameItems(o);
    const earlier = (await driver.listPendingOrdersForUser(userId, reuseWindowStart(provider))).filter(sameCart);
    for (const existing of earlier) {
      try {
        const session = await reopenPayment(existing);
        if (session) {
          await linkCart(existing.id);
          return NextResponse.json(session);
        }
      } catch (err) {
        console.error("[checkout] could not reuse order", existing.id, err);
      }
    }
  }

  const order = await driver.createOrder({
    customer,
    items: orderItems,
    subtotal,
    shippingFee,
    gstAmount: gst.amount,
    gstRate: gst.rate,
    discountAmount,
    discountCode,
    total,
    paymentProvider: provider,
    userId,
  });
  await linkCart(order.id);

  // A guest's browser keeps the order's key, so its order page opens after paying.
  const placed = async (body: unknown) => {
    const res = NextResponse.json(body);
    if (!userId) {
      const { cookies } = await import("next/headers");
      const current = (await cookies()).get(GUEST_ORDERS_COOKIE)?.value;
      res.cookies.set(GUEST_ORDERS_COOKIE, withGuestOrder(current, order.id), guestCookieOptions);
    }
    return res;
  };

  if (provider === "simulator") {
    return placed({ mode: "simulator", url: `/pay/simulator?order=${order.id}` });
  }

  try {
    return placed(await openNewPayment(order));
  } catch (err) {
    console.error(`[checkout] ${provider} order creation failed:`, err);
    await driver
      .markOrderFailed(order.id, err instanceof Error ? err.message : "Gateway error")
      .catch(() => {});
    return NextResponse.json(
      { error: "Payment gateway error. Please try again in a moment." },
      { status: 502 }
    );
  }
}
