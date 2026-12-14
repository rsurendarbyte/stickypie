"use client";

import { useEffect, useRef, useState } from "react";
import { Gift, Loader2, MapPin, Maximize2, Truck, X } from "lucide-react";
import { INDIAN_STATES, PROMO_STICKER_INCHES, customerSchema, formatINR, promoRewardLabel, promoValue, type PromoReward } from "@stickypie/shared";
import { SelectField, TextField } from "./field";
import { PlayPuzzle } from "./photo-puzzle-maker";
import PageLink from "./page-link";
import { lookupPincode } from "@/lib/pincode";
import { journey } from "@/lib/journey";
import { openPayment } from "@/lib/open-payment";

/** The sticker isn't free (already claimed, or the number isn't on the crew): what another one costs. */
type PaidOffer = { code: string; message: string; price: number; shipping: number; gst: number; total: number };

type Promo = { slug: string; partner: string; image: string; reward: PromoReward };
const EMPTY = { name: "", phone: "", email: "", address1: "", address2: "", city: "", state: "", pincode: "" };
type Form = typeof EMPTY;
const NOT_INDIA = "We deliver only within India. Please enter a valid Indian PIN code.";

/**
 * /photo-puzzle?promo=<slug>: a partner's winner sees the partner's poster as a
 * puzzle and claims it free (12×18, shipping free) with just their address.
 * Only this poster is free, once per phone and email (checked on the server).
 */
export default function PromoClaim({
  slug,
  img,
  poster: uploaded = null,
  crew = null,
}: {
  slug: string;
  img: string | null;
  poster?: string | null;
  crew?: string | null;
}) {
  const [promo, setPromo] = useState<Promo | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [offer, setOffer] = useState<PaidOffer | null>(null);

  useEffect(() => {
    const which = uploaded ? `&poster=${encodeURIComponent(uploaded)}` : img ? `&img=${encodeURIComponent(img)}` : "";
    fetch(`/api/promo?slug=${encodeURIComponent(slug)}${which}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok) setPromo(data);
        else setEnded(typeof data.error === "string" ? data.error : "This offer has ended.");
      })
      .catch(() => setEnded("Couldn't open the offer. Check your connection and try again."));
    journey("promo_open", { promo: slug });
  }, [slug, img, uploaded]);

  const set = (key: keyof Form) => (e: { target: { value: string } }) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((all) => ({ ...all, [key]: undefined }));
    // a different number or email may be the crew's: ask again for free
    if (key === "phone" || key === "email" || key === "pincode") setOffer(null);
    if (key === "pincode" && /^[1-9]\d{5}$/.test(value)) {
      void lookupPincode(value).then((pin) => {
        if (pin.status === "ok") {
          setForm((f) => ({ ...f, city: pin.city, state: pin.state ?? f.state }));
          setErrors((all) => ({ ...all, pincode: undefined, city: undefined, state: undefined }));
        } else if (pin.status === "notfound") {
          setErrors((all) => ({ ...all, pincode: NOT_INDIA }));
        }
      });
    }
  };

  async function claim(e: React.FormEvent | null, pay = false) {
    e?.preventDefault();
    if (busy || !promo) return;
    const parsed = customerSchema.safeParse(form);
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) next[issue.path[0] as keyof Form] ??= issue.message;
      setErrors(next);
      return;
    }
    // Same as checkout: only a PIN India Post doesn't know blocks the claim;
    // if the lookup service is down the server still checks the address.
    if ((await lookupPincode(parsed.data.pincode)).status === "notfound") {
      setErrors((all) => ({ ...all, pincode: NOT_INDIA }));
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch("/api/promo/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug: promo.slug,
        ...(uploaded ? { poster: uploaded } : img ? { img } : {}),
        ...(crew ? { crew } : {}),
        ...(pay ? { pay: true } : {}),
        customer: parsed.data,
      }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (res?.status === 402 && typeof data.total === "number") {
      // not free: say why and offer one at the paid price
      setBusy(false);
      setOffer({ code: data.code, message: data.error, price: data.price, shipping: data.shipping, gst: data.gst, total: data.total });
      journey("promo_paid_offer", { promo: promo.slug, why: data.code });
      return;
    }
    if (res?.ok && pay && data.mode) {
      journey("promo_paid_start", { promo: promo.slug }, { now: true });
      try {
        await openPayment(
          data,
          (url) => window.location.assign(url),
          (orderId) => window.location.assign(`/order/${orderId}`),
        );
      } catch (err) {
        setBusy(false);
        setError(err instanceof Error ? err.message : "Couldn't open the payment. Please try again.");
      }
      return;
    }
    if (!res?.ok || !data.orderId) {
      setBusy(false);
      if (data.code === "outside_india" && typeof data.error === "string") {
        setErrors((all) => ({ ...all, pincode: data.error }));
        return;
      }
      setError(typeof data.error === "string" ? data.error : "Couldn't send your claim. Check your connection and try again.");
      return;
    }
    journey("promo_claimed", { promo: promo.slug }, { now: true });
    window.location.assign(`/order/${data.orderId}`);
  }

  if (ended) {
    return (
      <div className="mt-6 rounded-2xl border border-line bg-panel/40 p-6 text-center">
        <p className="font-display text-lg font-bold">{ended}</p>
        <p className="mt-1 text-sm text-fog">You can still turn any photo of yours into a puzzle poster.</p>
        <PageLink href="/photo-puzzle" className="peel-btn peel-btn--brand mt-4 inline-flex h-11 items-center rounded-full px-5 text-sm font-bold">
          Make a photo puzzle
        </PageLink>
      </div>
    );
  }
  if (!promo) {
    return (
      <div className="mt-10 flex justify-center">
        <Loader2 className="size-7 animate-spin text-brand" />
      </div>
    );
  }

  const fields = (
        <>
        <p className="mt-1 flex items-center gap-2 rounded-xl bg-mint/[0.08] px-3 py-2 text-xs font-semibold text-snow">
          <MapPin className="size-3.5 shrink-0 text-mint" />
          We deliver only within India. Enter an Indian address and PIN code.
        </p>
        <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
          <TextField label="Full name" autoComplete="name" value={form.name} onChange={set("name")} error={errors.name} className="sm:col-span-2" />
          <TextField label="Mobile number" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={form.phone} onChange={set("phone")} error={errors.phone} />
          <TextField label="Email" type="email" autoComplete="email" value={form.email} onChange={set("email")} error={errors.email} />
          <TextField label="House, street" autoComplete="address-line1" value={form.address1} onChange={set("address1")} error={errors.address1} className="sm:col-span-2" />
          <TextField label="Area, landmark (optional)" autoComplete="address-line2" value={form.address2} onChange={set("address2")} className="sm:col-span-2" />
          <TextField label="PIN code" inputMode="numeric" autoComplete="postal-code" maxLength={6} value={form.pincode} onChange={set("pincode")} error={errors.pincode} />
          <TextField label="City" autoComplete="address-level2" value={form.city} onChange={set("city")} error={errors.city} />
          <SelectField label="State" value={form.state} onChange={set("state")} error={errors.state} name="state" autoComplete="address-level1" className="sm:col-span-2">
            <option value="" disabled>
              Choose your state
            </option>
            {INDIAN_STATES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectField>
        </div>
        </>
  );

  if (promo.reward === "sticker") {
    return (
      <StickerReel
        src={promo.image}
        partner={promo.partner}
        onSubmit={(e) => claim(e)}
        busy={busy}
        error={error}
        offer={offer}
        onPay={() => claim(null, true)}
        perCrew={!!crew}
      >
        {fields}
      </StickerReel>
    );
  }

  return (
    <>
    <span className="inline-flex items-center gap-1.5 rounded-full bg-mint/10 px-2.5 py-1 text-[11px] font-bold tracking-wide text-mint uppercase">
      Free · from {promo.partner}
    </span>
    <h1 className="mt-2 font-display text-[26px] leading-[1.1] font-bold sm:text-[40px]">
      You won a free puzzle poster!
    </h1>
    <p className="mt-1.5 max-w-2xl text-sm text-fog sm:text-base">Enter your address and we&apos;ll send it. Nothing to pay.</p>
    <div className="mt-4 grid gap-5 sm:mt-6 lg:grid-cols-[minmax(0,420px)_1fr] lg:gap-10">
      <div className="rounded-2xl border border-line bg-panel/40 p-3 sm:p-4">
        <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
          <Gift className="size-4 text-brand" /> Your free poster from {promo.partner}
        </p>
        <PlayPuzzle src={promo.image} />
      </div>

      <form onSubmit={claim} noValidate>
        <div className="rounded-xl border-2 border-brand bg-brand/5 p-3">
          <p className="font-display text-base font-bold">{promoRewardLabel(promo.reward)}</p>
          <p className="text-[11px] text-fog">
            9 cards of 4×6 in · premium poster paper
          </p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold text-mint">FREE</span>
            <span className="text-sm text-fog line-through">{formatINR(promoValue(promo.reward))}</span>
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-mint">
            <Truck className="size-3.5" /> Shipping free too. Nothing to pay.
          </p>
        </div>

        <h2 className="mt-5 font-display text-lg font-bold">Where should we send it?</h2>
        {fields}
        {error && <p className="mt-3 rounded-lg bg-brand/10 px-3 py-2 text-sm font-semibold text-brand">{error}</p>}
        <p className="mt-3 text-[11px] text-fog">One free poster per person. Only the {promo.partner} poster is free.</p>
        {/* phones: the claim button stays on screen */}
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-ink/95 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:static sm:mt-4 sm:border-0 sm:bg-transparent sm:p-0">
          <button type="submit" disabled={busy} className="peel-btn peel-btn--brand flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-bold">
            {busy && <Loader2 className="size-4 animate-spin" />} Get my free poster
          </button>
        </div>
        <p className="mt-4 text-xs text-fog">
          Want your own photo as a puzzle instead?{" "}
          <PageLink href="/photo-puzzle" className="font-semibold text-snow underline">
            Make a photo puzzle
          </PageLink>{" "}
          (paid).
        </p>
      </form>
    </div>
    </>
  );
}

/** Share of the sticker's width taken by its white die-cut border, on every side (the print gets the same). */
const BORDER = 0.04;
/** The peeled corner's size, as a share of the sticker's width. */
const PEEL = 0.13;

/**
 * The poster as its sticker: the whole picture in its own shape (never
 * cropped) inside a white die-cut border with rounded corners, lying a little
 * tilted with a soft shadow and the bottom corner peeling up.
 */
function StickerPreview({ src, dark = false, tall = 48 }: { src: string; /** on the reel's dark backdrop: no grey box, light caption */ dark?: boolean; /** how tall it may be, in % of the screen */ tall?: number }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [broken, setBroken] = useState(false);
  // the poster's shape first, so the sticker is drawn at its real proportion
  useEffect(() => {
    const img = new Image();
    img.onload = () => setSize({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => setBroken(true);
    img.src = src;
  }, [src]);
  const long = size ? Math.max(size.w, size.h) : 1;
  const across = size ? (PROMO_STICKER_INCHES * size.w) / long : null;
  const down = size ? (PROMO_STICKER_INCHES * size.h) / long : null;
  const inches = (n: number) => n.toFixed(2).replace(/\.?0+$/, "");
  const cut = `${PEEL * 100}cqw`;
  const [open, setOpen] = useState(false);
  // full view: Esc closes, the page under it doesn't scroll
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div className="flex w-full flex-col items-center">
      <div className={`grid w-full place-items-center ${dark ? "px-4 py-2" : "overflow-hidden rounded-xl bg-[linear-gradient(135deg,#eef0f4,#dfe3ea)] px-6 py-8"}`}>
        {/* the container: cqw below = a share of the sticker's width */}
        {broken ? (
          <p className={`my-16 max-w-xs text-center text-sm font-semibold ${dark ? "text-white/80" : "text-fog"}`}>
            Your poster isn&apos;t available right now. Open the offer again from your result page.
          </p>
        ) : !size ? (
          <Loader2 className="my-24 size-7 animate-spin text-brand" />
        ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="See your sticker full size"
          className="relative block max-w-full -rotate-3 cursor-zoom-in [container-type:inline-size]"
          style={{
            // as tall as fits (48% of the screen), its own shape, border included
            width: `min(100%, calc(${tall}dvh * ${(size.w / size.h).toFixed(4)} * ${1 + BORDER * 2}))`,
            filter: "drop-shadow(0 14px 18px rgba(16,24,40,0.28)) drop-shadow(0 2px 3px rgba(16,24,40,0.18))",
          }}
        >
          <div
            className="rounded-[5cqw] bg-white"
            style={{
              padding: `${BORDER * 100}cqw`,
              clipPath: `polygon(0 0, 100% 0, 100% calc(100% - ${cut}), calc(100% - ${cut}) 100%, 0 100%)`,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt="Your poster sticker"
              draggable={false}
              className="block h-auto w-full rounded-[2.5cqw] select-none"
            />
          </div>
          {/* the corner lifting off its backing: the flap shows the sticker's white back */}
          <span
            aria-hidden
            className="absolute right-0 bottom-0 aspect-square"
            style={{
              width: cut,
              background: "linear-gradient(135deg, #ffffff 0%, #f3f4f7 45%, #cfd5de 100%)",
              clipPath: "polygon(0 0, 100% 0, 0 100%)",
              borderTopLeftRadius: "1.5cqw",
            }}
          />
          <span aria-hidden className="absolute bottom-[7cqw] left-[7cqw] grid size-8 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm">
            <Maximize2 className="size-4" />
          </span>
        </button>
        )}
      </div>
      <p className={`mt-2 text-center text-xs font-semibold ${dark ? "hidden" : "text-fog"}`}>
        {across && down
          ? `Die-cut vinyl sticker, about ${inches(across)} × ${inches(down)} in, white border, whole poster`
          : "Die-cut vinyl sticker of your whole poster"}
      </p>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Your sticker, full size"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[95] flex flex-col items-center justify-center bg-black/85 p-4"
        >
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 grid size-11 place-items-center rounded-full bg-white/15 text-white"
          >
            <X className="size-6" />
          </button>
          {/* straight and as big as the screen allows, in its white sticker border */}
          <div className="rounded-[14px] bg-white p-[min(2.5vw,1.6dvh)] shadow-2xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="Your poster sticker, full size" className="block max-h-[84dvh] w-auto max-w-[88vw] rounded-[8px] object-contain" />
          </div>
          <p className="mt-3 text-center text-xs font-semibold text-white/80">Tap anywhere to close</p>
        </div>
      )}
    </div>
  );
}

/**
 * The free sticker, reel style: the poster fills a dark screen (a blurred copy
 * of itself behind), few words, one big button. The address form slides up
 * in a sheet only when they tap it.
 */
function StickerReel({
  src,
  partner,
  onSubmit,
  busy,
  error,
  offer,
  onPay,
  perCrew,
  children,
}: {
  src: string;
  partner: string;
  onSubmit: (e: React.FormEvent) => void;
  busy: boolean;
  error: string | null;
  offer: PaidOffer | null;
  onPay: () => void;
  perCrew: boolean;
  children: React.ReactNode;
}) {
  const [sheet, setSheet] = useState(false);
  // an error or a paid offer from the claim shows in the sheet, so it opens again
  useEffect(() => {
    if (error || offer) setSheet(true);
  }, [error, offer]);
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);
  // desktop (wide screens): sticker left, the address form right away beside it;
  // phones: the reel, with the form in a sheet behind "Get it free"
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 900px)");
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // the offer to buy, scrolled into view when it appears (the Buy button itself stays pinned below)
  const offerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (offer) offerRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [offer]);

  // phones: the sheet's title stays at the top and its button at the bottom, the fields scroll between them
  const form = (
    <form onSubmit={onSubmit} noValidate onClick={(e) => e.stopPropagation()} className={wide ? "" : "flex max-h-[90dvh] flex-col overflow-hidden rounded-t-3xl bg-ink text-snow shadow-2xl"}>
      <div className={wide ? "" : "shrink-0 px-4 pt-2"}>
        {!wide && <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-snow/20" />}
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Where do we send it?</h2>
          {!wide && (
            <button type="button" onClick={() => setSheet(false)} aria-label="Close" className="grid size-9 place-items-center rounded-full text-fog hover:bg-snow/5">
              <X className="size-5" />
            </button>
          )}
        </div>
      </div>
      <div className={wide ? "" : "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4"}>
        {children}
        {error && <p className="mt-3 rounded-lg bg-brand/10 px-3 py-2 text-sm font-semibold text-brand">{error}</p>}
        {offer && (
          <div ref={offerRef} className="mt-4 scroll-mb-4 rounded-2xl border-2 border-brand bg-brand/5 p-3">
            <p className="font-display text-base font-bold">{offer.code === "already_claimed" ? "Already claimed" : offer.code === "no_crew" ? "Open it from your result page" : "Not this crew's number"}</p>
            <p className="mt-0.5 text-xs text-fog">{offer.message}</p>
            <p className="mt-2 text-sm font-semibold">Want {offer.code === "already_claimed" ? "another one" : "it anyway"}? You can buy it.</p>
            <dl className="mt-1.5 space-y-0.5 text-xs text-fog">
              <div className="flex justify-between"><dt>{PROMO_STICKER_INCHES}″ poster sticker</dt><dd>{formatINR(offer.price)}</dd></div>
              <div className="flex justify-between"><dt>Shipping</dt><dd>{formatINR(offer.shipping)}</dd></div>
              {offer.gst > 0 && <div className="flex justify-between"><dt>GST</dt><dd>{formatINR(offer.gst)}</dd></div>}
              <div className="flex justify-between border-t border-line pt-1 text-sm font-bold text-snow"><dt>Total</dt><dd>{formatINR(offer.total)}</dd></div>
            </dl>
          </div>
        )}
      </div>
      <div className={wide ? "mt-4" : "shrink-0 border-t border-line bg-ink px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-8px_20px_rgba(0,0,0,0.25)]"}>
        {offer ? (
          <button type="button" disabled={busy} onClick={onPay} className="peel-btn peel-btn--brand flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-bold">
            {busy && <Loader2 className="size-4 animate-spin" />} Buy it for {formatINR(offer.total)}
          </button>
        ) : (
          <>
            <button type="submit" disabled={busy} className="peel-btn peel-btn--brand flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-bold">
              {busy && <Loader2 className="size-4 animate-spin" />} Send my free sticker
            </button>
            <p className="mt-2 text-center text-[11px] text-fog">{perCrew ? "One per crew" : "One per person"} · nothing to pay</p>
          </>
        )}
      </div>
    </form>
  );

  return (
    <div className={`fixed inset-0 z-[70] bg-[#0d0e13] text-white ${wide ? "overflow-y-auto" : "overflow-hidden"}`}>
      {/* the poster itself, blurred, as the backdrop */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" aria-hidden className="pointer-events-none fixed inset-0 size-full scale-125 object-cover opacity-50 blur-2xl" />
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-black/50 via-black/10 to-black/80" />

      {wide ? (
        <div className="relative mx-auto flex min-h-full max-w-6xl flex-col px-8 py-6">
          <div className="flex items-center justify-between">
            <PageLink href="/" className="font-display text-lg font-bold tracking-tight">
              StickyPie<span className="text-brand">.in</span>
            </PageLink>
            <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold tracking-wide uppercase backdrop-blur-md">🎁 From {partner}</span>
          </div>
          <div className="grid flex-1 grid-cols-[minmax(0,1fr)_minmax(0,440px)] items-center gap-12 py-6">
            <StickerPreview src={src} dark tall={72} />
            <div>
              <p className="font-display text-[44px] leading-none font-bold">
                FREE <span className="text-white/60">sticker</span>
              </p>
              <p className="mt-2 mb-5 text-sm font-semibold text-white/70">4″ die-cut vinyl of your {partner} poster · free delivery</p>
              <div className="rounded-3xl bg-ink/95 p-5 text-snow shadow-2xl">{form}</div>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="relative flex h-full flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between">
              <PageLink href="/" className="font-display text-base font-bold tracking-tight">
                StickyPie<span className="text-brand">.in</span>
              </PageLink>
              <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold tracking-wide uppercase backdrop-blur-md">🎁 From {partner}</span>
            </div>

            <div className="flex min-h-0 w-full flex-1 items-center">
              <StickerPreview src={src} dark tall={62} />
            </div>

            <div className="text-center">
              <p className="font-display text-[28px] leading-none font-bold">
                FREE <span className="text-white/60">sticker</span>
              </p>
              <p className="mt-1.5 text-xs font-semibold text-white/70">4″ die-cut vinyl · free delivery</p>
              <button
                type="button"
                onClick={() => setSheet(true)}
                className="peel-btn peel-btn--brand mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-full text-base font-bold"
              >
                Get it free <Gift className="size-5" />
              </button>
            </div>
          </div>

          {sheet && (
            <div className="absolute inset-0 z-10 flex flex-col justify-end bg-black/50" onClick={() => !busy && setSheet(false)}>
              {form}
            </div>
          )}
        </>
      )}
    </div>
  );
}
