// Which products a landing page (/car-stickers, /wall-posters, …) lists, from
// its rules alone. Kept apart from surfaces.ts, whose page text (intros, FAQs)
// is large: the header's menus and the phone tab bar need only these rules and
// the names, which the layout hands them, so that text never ships to the browser.
import type { Category, Product } from "@stickypie/shared";
import { isListed, isPoster, isPosterPack, isSinglePoster } from "./poster";

/** The parts of a landing page that decide what it lists (and its name). */
export type SurfaceRules = {
  slug: string;
  name: string;
  tags: string[];
  categories: string[];
  when?: string;
  posters?: boolean;
  puzzle?: boolean;
  stickers?: string;
  alsoPosters?: string;
};

/** A poster page's name mid-sentence: "car posters", "Tamil cinema posters". */
export function posterLabel(surface: SurfaceRules): string {
  // festival names stay capitalised: "Christmas posters"
  if (surface.when) return surface.name.replace(/ Posters$/, " posters");
  return surface.name.toLowerCase().replace(/^tamil/, "Tamil").replace(/^ramayana/, "Ramayana");
}

/**
 * Stickers for a surface: tagged or categorised for it first (newest first),
 * then — so a page is never thin — every other sticker, since vinyl works on
 * all of these surfaces.
 */
export function stickersForSurface(
  surface: SurfaceRules,
  products: Product[],
  categories: Category[]
): { matched: Product[]; others: Product[] } {
  const catIds = new Set(categories.filter((c) => surface.categories.includes(c.slug)).map((c) => c.id));
  const tags = new Set(surface.tags);
  const fits = (p: Product) =>
    p.tags.some((t) => tags.has(t.toLowerCase())) || (p.categoryIds ?? []).some((id) => catIds.has(id));
  if (surface.puzzle) return { matched: products.filter(isSinglePoster), others: [] };
  if (surface.posters) return { matched: postersForSurface(products, fits), others: [] };
  // Sticker pages (car, bike, laptop, festivals…) list stickers only: mini
  // posters are paper and share tags like "car", but don't go on a car.
  const stickers = products.filter((p) => !isPoster(p));
  const matched = stickers.filter(fits);
  // a subject page (Ramayana stickers) lists only its own stickers
  const others = surface.alsoPosters ? [] : stickers.filter((p) => !fits(p));
  return { matched, others };
}

/** A poster page's own stickers (Surface.stickers): stickers with one of its tags or categories. */
export function surfaceStickers(surface: SurfaceRules, products: Product[], categories: Category[]): Product[] {
  if (!surface.stickers) return [];
  const catIds = new Set(categories.filter((c) => surface.categories.includes(c.slug)).map((c) => c.id));
  const tags = new Set(surface.tags);
  return products.filter(
    (p) => !isPoster(p) && (p.tags.some((t) => tags.has(t.toLowerCase())) || (p.categoryIds ?? []).some((id) => catIds.has(id)))
  );
}

/** A sticker page's matching posters and wall sets (Surface.alsoPosters), wall sets first. */
export function surfacePosters(surface: SurfaceRules, products: Product[], categories: Category[]): Product[] {
  if (!surface.alsoPosters) return [];
  return stickersForSurface({ ...surface, posters: true }, products, categories).matched;
}

/** Wall sets first, then single posters. A set counts when at least half its posters fit (Legends walls have no subject of their own). */
function postersForSurface(products: Product[], fits: (p: Product) => boolean): Product[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const inSet = (set: Product) => {
    const posters = set.packItems.flatMap((id) => byId.get(id) ?? []);
    return posters.filter(fits).length * 2 >= posters.length && posters.length > 0;
  };
  const listed = products.filter((p) => isPoster(p) && isListed(p) && (fits(p) || (isPosterPack(p) && inSet(p))));
  return [...listed.filter(isPosterPack), ...listed.filter((p) => !isPosterPack(p))];
}
