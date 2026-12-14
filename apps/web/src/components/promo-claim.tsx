"use client";

import { useEffect, useState } from "react";
import { Gift, Loader2, Truck } from "lucide-react";
import { INDIAN_STATES, PROMO_STICKER_INCHES, customerSchema, formatINR, promoRewardLabel, promoValue, type PromoReward } from "@stickypie/shared";
import { SelectField, TextField } from "./field";
import { PlayPuzzle } from "./photo-puzzle-maker";
import PageLink from "./page-link";
import { lookupPincode } from "@/lib/pincode";
import { journey } from "@/lib/journey";

type Promo = { slug: string; partner: string; image: string; reward: PromoReward };
const EMPTY = { name: "", phone: "", email: "", address1: "", address2: "", city: "", state: "", pincode: "" };
type Form = typeof EMPTY;

/**
 * /photo-puzzle?promo=<slug>: a partner's winner sees the partner's poster as a
 * puzzle and claims it free (12×18, shipping free) with just their address.
 * Only this poster is free, once per phone and email (checked on the server).
 */
export default function PromoClaim({ slug, img }: { slug: string; img: string | null }) {
  const [promo, setPromo] = useState<Promo | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/promo?slug=${encodeURIComponent(slug)}${img ? `&img=${encodeURIComponent(img)}` : ""}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok) setPromo(data);
        else setEnded(typeof data.error === "string" ? data.error : "This offer has ended.");
      })
      .catch(() => setEnded("Couldn't open the offer. Check your connection and try again."));
    journey("promo_open", { promo: slug });
  }, [slug, img]);

  const set = (key: keyof Form) => (e: { target: { value: string } }) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((all) => ({ ...all, [key]: undefined }));
    if (key === "pincode" && /^[1-9]\d{5}$/.test(value)) {
      void lookupPincode(value).then((pin) => {
        if (pin.status === "ok") setForm((f) => ({ ...f, city: f.city || pin.city, state: pin.state ?? f.state }));
      });
    }
  };

  async function claim(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !promo) return;
    const parsed = customerSchema.safeParse(form);
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) next[issue.path[0] as keyof Form] ??= issue.message;
      setErrors(next);
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch("/api/promo/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: promo.slug, ...(img ? { img } : {}), customer: parsed.data }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok || !data.orderId) {
      setBusy(false);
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

  return (
    <>
    <span className="inline-flex items-center gap-1.5 rounded-full bg-mint/10 px-2.5 py-1 text-[11px] font-bold tracking-wide text-mint uppercase">
      Free · from {promo.partner}
    </span>
    <h1 className="mt-2 font-display text-[26px] leading-[1.1] font-bold sm:text-[40px]">
      You won a free {promo.reward === "sticker" ? "poster sticker" : "puzzle poster"}!
    </h1>
    <p className="mt-1.5 max-w-2xl text-sm text-fog sm:text-base">Enter your address and we&apos;ll send it. Nothing to pay.</p>
    <div className="mt-4 grid gap-5 sm:mt-6 lg:grid-cols-[minmax(0,420px)_1fr] lg:gap-10">
      <div className="rounded-2xl border border-line bg-panel/40 p-3 sm:p-4">
        <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
          <Gift className="size-4 text-brand" /> Your free poster from {promo.partner}
        </p>
        {promo.reward === "sticker" ? <StickerPreview src={promo.image} /> : <PlayPuzzle src={promo.image} />}
      </div>

      <form onSubmit={claim} noValidate>
        <div className="rounded-xl border-2 border-brand bg-brand/5 p-3">
          <p className="font-display text-base font-bold">{promoRewardLabel(promo.reward)}</p>
          <p className="text-[11px] text-fog">
            {promo.reward === "sticker"
              ? `Your whole poster, about ${PROMO_STICKER_INCHES} in tall · die-cut vinyl`
              : "9 cards of 4×6 in · premium poster paper"}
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

/** The poster as its sticker: the whole picture, its own shape, never cropped. */
function StickerPreview({ src }: { src: string }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const tall = size ? (PROMO_STICKER_INCHES * Math.min(size.w, size.h)) / Math.max(size.w, size.h) : null;
  return (
    <div className="flex flex-col items-center">
      <div className="grid w-full place-items-center rounded-xl bg-[repeating-conic-gradient(#f1f2f5_0_25%,#fff_0_50%)] bg-[length:20px_20px] p-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt="Your poster sticker"
          onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          className="max-h-[52dvh] w-auto max-w-full rounded-lg object-contain shadow-[0_10px_24px_-10px_rgba(16,24,40,0.5)] ring-4 ring-white"
        />
      </div>
      <p className="mt-2 text-center text-xs font-semibold text-fog">
        {size && tall
          ? `Printed as a sticker about ${(size.w < size.h ? tall : PROMO_STICKER_INCHES).toFixed(2).replace(/\.?0+$/, "")} × ${(size.w < size.h ? PROMO_STICKER_INCHES : tall).toFixed(2).replace(/\.?0+$/, "")} in, whole poster, no crop`
          : "Your whole poster, no crop"}
      </p>
    </div>
  );
}
