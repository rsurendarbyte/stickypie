"use client";

import { useEffect, useState } from "react";
import { Gift, Loader2, Truck } from "lucide-react";
import { INDIAN_STATES, PROMO_STICKER_INCHES, customerSchema, formatINR, promoRewardLabel, promoValue, type PromoReward } from "@stickypie/shared";
import { SelectField, TextField } from "./field";
import { PlayPuzzle } from "./photo-puzzle-maker";
import PageLink from "./page-link";
import { lookupPincode } from "@/lib/pincode";
import { journey } from "@/lib/journey";

type Promo = { slug: string; partner: string; image: string; reward: PromoReward; hosts: string[] };

/** Most bytes a poster sent by the partner's page may have (the server checks too). */
const SENT_MAX = 8 * 1024 * 1024;
/** How long to wait for the partner's page to send the poster. */
const SENT_WAIT_MS = 15_000;

/** True when a message came from one of the partner's sites (https), or a local test page off the live shop. */
function fromPartner(origin: string, hosts: string[]): boolean {
  try {
    const url = new URL(origin);
    const host = url.hostname.toLowerCase();
    if (url.protocol === "https:" && hosts.some((h) => host === h || host.endsWith(`.${h}`))) return true;
    return url.protocol === "http:" && host === "localhost" && window.location.hostname !== "stickypie.in";
  } catch {
    return false;
  }
}
const EMPTY = { name: "", phone: "", email: "", address1: "", address2: "", city: "", state: "", pincode: "" };
type Form = typeof EMPTY;

/**
 * /photo-puzzle?promo=<slug>: a partner's winner sees the partner's poster as a
 * puzzle and claims it free (12×18, shipping free) with just their address.
 * Only this poster is free, once per phone and email (checked on the server).
 */
export default function PromoClaim({ slug, img, via }: { slug: string; img: string | null; via?: string | null }) {
  const byMessage = via === "message" && !img;
  const [promo, setPromo] = useState<Promo | null>(null);
  /** The poster the partner's page handed over (byMessage), kept in memory only until the claim. */
  const [sent, setSent] = useState<Blob | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/promo?slug=${encodeURIComponent(slug)}${byMessage ? "&via=message" : img ? `&img=${encodeURIComponent(img)}` : ""}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok) setPromo(data);
        else setEnded(typeof data.error === "string" ? data.error : "This offer has ended.");
      })
      .catch(() => setEnded("Couldn't open the offer. Check your connection and try again."));
    journey("promo_open", { promo: slug });
  }, [slug, img, byMessage]);

  // The partner's page (it opened this one) sends the poster: say we're ready,
  // take it only from the partner's own sites, and say we got it.
  const hosts = promo?.hosts.join();
  useEffect(() => {
    if (!byMessage || !hosts) return;
    const allowed = hosts.split(",");
    let got = false;
    const onMessage = (ev: MessageEvent) => {
      const m = ev.data as { type?: unknown; promo?: unknown; image?: unknown } | null;
      if (got || !fromPartner(ev.origin, allowed) || !m || m.type !== `${slug}:poster`) return;
      if (m.promo !== slug || !(m.image instanceof Blob) || !m.image.type.startsWith("image/") || m.image.size > SENT_MAX) return;
      got = true;
      setSent(m.image);
      (ev.source as Window | null)?.postMessage({ type: "stickypie:received" }, ev.origin);
      journey("promo_poster_sent", { promo: slug });
    };
    window.addEventListener("message", onMessage);
    const ready = () => !got && window.opener?.postMessage({ type: "stickypie:ready" }, "*");
    ready();
    const again = window.setInterval(ready, 2000);
    const giveUp = window.setTimeout(() => {
      if (!got) setEnded(`Open the sticker offer again from your ${promo?.partner ?? "partner"} result page.`);
    }, SENT_WAIT_MS);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearInterval(again);
      window.clearTimeout(giveUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byMessage, hosts, slug]);

  // the handed-over poster shows like a linked one
  const [sentUrl, setSentUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!sent) return;
    const url = URL.createObjectURL(sent);
    setSentUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [sent]);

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
    const json = { slug: promo.slug, ...(img ? { img } : {}), customer: parsed.data };
    let body: BodyInit = JSON.stringify(json);
    if (sent) {
      const form = new FormData();
      form.append("data", JSON.stringify(json));
      form.append("poster", new File([sent], "poster", { type: sent.type }));
      body = form;
    }
    const res = await fetch("/api/promo/claim", {
      method: "POST",
      ...(sent ? {} : { headers: { "Content-Type": "application/json" } }),
      body,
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
  if (!promo || (byMessage && !sentUrl)) {
    return (
      <div className="mt-10 flex flex-col items-center gap-3 text-center">
        <Loader2 className="size-7 animate-spin text-brand" />
        {byMessage && <p className="text-sm font-semibold text-fog">Bringing your poster from {promo?.partner ?? "the app"}…</p>}
      </div>
    );
  }
  const poster = sentUrl ?? promo.image;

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
        {promo.reward === "sticker" ? <StickerPreview src={poster} /> : <PlayPuzzle src={poster} />}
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

/** Share of the sticker's width taken by its white die-cut border, on every side (the print gets the same). */
const BORDER = 0.04;
/** The peeled corner's size, as a share of the sticker's width. */
const PEEL = 0.13;

/**
 * The poster as its sticker: the whole picture in its own shape (never
 * cropped) inside a white die-cut border with rounded corners, lying a little
 * tilted with a soft shadow and the bottom corner peeling up.
 */
function StickerPreview({ src }: { src: string }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  // the poster's shape first, so the sticker is drawn at its real proportion
  useEffect(() => {
    const img = new Image();
    img.onload = () => setSize({ w: img.naturalWidth, h: img.naturalHeight });
    img.src = src;
  }, [src]);
  const long = size ? Math.max(size.w, size.h) : 1;
  const across = size ? (PROMO_STICKER_INCHES * size.w) / long : null;
  const down = size ? (PROMO_STICKER_INCHES * size.h) / long : null;
  const inches = (n: number) => n.toFixed(2).replace(/\.?0+$/, "");
  const cut = `${PEEL * 100}cqw`;
  return (
    <div className="flex flex-col items-center">
      <div className="grid w-full place-items-center overflow-hidden rounded-xl bg-[linear-gradient(135deg,#eef0f4,#dfe3ea)] px-6 py-8">
        {/* the container: cqw below = a share of the sticker's width */}
        {!size ? (
          <Loader2 className="my-24 size-7 animate-spin text-brand" />
        ) : (
        <div
          className="relative max-w-full -rotate-3 [container-type:inline-size]"
          style={{
            // as tall as fits (48% of the screen), its own shape, border included
            width: `min(100%, calc(48dvh * ${(size.w / size.h).toFixed(4)} + ${BORDER * 2} * 48dvh * ${(size.w / size.h).toFixed(4)}))`,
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
        </div>
        )}
      </div>
      <p className="mt-2 text-center text-xs font-semibold text-fog">
        {across && down
          ? `Die-cut vinyl sticker, about ${inches(across)} × ${inches(down)} in, white border, whole poster`
          : "Die-cut vinyl sticker of your whole poster"}
      </p>
    </div>
  );
}
