"use client";

// Every single poster on sale, for choosing replacements and puzzle picks. Its own
// small file: the puzzle launcher and puzzle mixing (on every page) need only this,
// not the whole wall size map and poster chooser it used to live in.
import { useMemo } from "react";
import { useLiveCatalog } from "@/lib/live-catalog";
import { isSinglePoster } from "@/lib/poster";
import { rememberPosters } from "@/lib/poster-images";

const NO_CATALOG = { categories: [], products: [] };

/** Every poster on sale on its own, for choosing replacements (never wall-set-only ones). */
export function usePosterCatalog() {
  const { products } = useLiveCatalog(NO_CATALOG);
  rememberPosters(products);
  return useMemo(() => products.filter((p) => isSinglePoster(p) && p.stock !== 0), [products]);
}
