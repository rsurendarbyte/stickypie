// Partner promotions (admin → Features → Partner promotions): a partner app
// (e.g. a game) sends its winners to /poster-sticker?promo=<slug>&img=<poster>
// (/photo-puzzle?promo=… works too), the poster address coming from the
// partner's own site. They get that poster free, shipping included, once per
// phone and email: as a 4-inch-tall poster sticker (the whole poster, never
// cropped), or as a 12×18 puzzle poster. Only posters on the partner's sites
// are free. Kept in store_settings.features.promos, so no migration. Browser-safe.
import { z } from "zod";

export type Promo = {
  /** In the link: /photo-puzzle?promo=<slug>. */
  slug: string;
  /** Who it's from, shown to the winner: "OffroadHunter". */
  partner: string;
  /** The partner's websites: the poster in the link must be on one of these (or a subdomain). */
  hosts: string[];
  /** A poster for links that don't carry one (optional). */
  image: string;
  /** What the winner gets: a 4″ poster sticker of the whole poster, or a 12×18 puzzle poster. */
  reward: PromoReward;
  active: boolean;
};

export const PROMO_REWARDS = ["sticker", "puzzle"] as const;
export type PromoReward = (typeof PROMO_REWARDS)[number];

/** The free puzzle's card size: 9 cards of 4×6 build 12×18 in. */
export const PROMO_CARD_INCHES = 6;
/** Its list price, shown crossed out and taken off as the discount. */
export const PROMO_VALUE = 350;
/** The free poster sticker: about this tall (longest side, in), the poster's own shape. */
export const PROMO_STICKER_INCHES = 4;
/** Its list price, shown crossed out and taken off as the discount. */
export const PROMO_STICKER_VALUE = 49;
/**
 * A poster sticker that isn't free: the free one is already claimed (one per phone and email), or the
 * partner says the mobile number isn't on that crew's booking. This price + shipping (+ GST, as every order).
 */
export const PROMO_STICKER_PAID_PRICE = 150;
/** List price of a promotion's reward. */
export const promoValue = (reward: PromoReward) => (reward === "sticker" ? PROMO_STICKER_VALUE : PROMO_VALUE);
/** How the reward reads to the winner. */
export const promoRewardLabel = (reward: PromoReward) => (reward === "sticker" ? `${PROMO_STICKER_INCHES}″ poster sticker` : "12×18 in puzzle poster");
export const PROMO_MAX = 30;

/** Discount code on the order: one claim per phone and email per promotion. */
export const promoCode = (slug: string) => `FREE-${slug.toUpperCase()}`;
/** A partner crew's free claim (the partner knows the crew): FREE-<SLUG>:<CREW>, one per crew whoever claims it. */
export const promoCrewCode = (slug: string, crew: string) => `${promoCode(slug)}:${crew.toUpperCase()}`;

export const promoSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,39}$/, "Link name: 2-40 letters, numbers or dashes"),
  partner: z.string().trim().min(1, "Partner name is missing").max(40),
  hosts: z
    .array(z.string().trim().toLowerCase().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, "Partner site: just the domain, e.g. offroadhunter.com"))
    .max(10),
  image: z.union([z.literal(""), z.string().trim().url().max(500)]),
  reward: z.enum(PROMO_REWARDS),
  active: z.boolean(),
});

export const promosSchema = z
  .array(promoSchema.refine((p) => p.hosts.length > 0 || p.image, "Add the partner's website, or a poster"))
  .max(PROMO_MAX)
  .refine((list) => new Set(list.map((p) => p.slug)).size === list.length, "Two promotions have the same link name");

/** The saved promotions (bad entries dropped). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function promosFrom(features: any): Promo[] {
  const list = Array.isArray(features?.promos) ? features.promos : [];
  return list.flatMap((p: any) => {
    // promotions saved before rewards existed were puzzle posters
    const ok = promoSchema.safeParse({ hosts: [], image: "", reward: "puzzle", ...p });
    return ok.success ? [ok.data] : [];
  });
}

/** The poster the winner gets: the one in the link when it's on the partner's site, else the promo's own (or null). */
export function promoPoster(promo: Promo, link: string | null | undefined): string | null {
  if (link) {
    try {
      const url = new URL(link);
      const host = url.hostname.toLowerCase();
      const ok = url.protocol === "https:" && promo.hosts.some((h) => host === h || host.endsWith(`.${h}`));
      return ok ? url.toString() : null;
    } catch {
      return null;
    }
  }
  return promo.image || null;
}

/** The promotion an order was a free claim of (its slug, lower case), or null. */
export function orderPromo(order: { discountCode?: string | null }): string | null {
  const m = order.discountCode?.match(/^FREE-([A-Z0-9-]+)(?::[A-Z0-9-]+)?$/);
  return m ? m[1].toLowerCase() : null;
}
