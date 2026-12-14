"use client";

import { useEffect, useState } from "react";
import PromoClaim from "./promo-claim";

/** /poster-sticker?promo=<slug>&poster=<uploaded id> (or &src=<address>, also img=): a partner winner's free poster (the reward is the promotion's). */
export default function PromoPage() {
  const [promo, setPromo] = useState<{ slug: string; img: string | null; poster: string | null; crew: string | null } | null | undefined>(undefined);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const slug = q.get("promo");
    setPromo(slug ? { slug, img: q.get("src") ?? q.get("img") ?? q.get("image"), poster: q.get("poster"), crew: q.get("crew") } : null);
  }, []);
  if (promo === undefined) return null;
  if (!promo) {
    return (
      <div className="mt-6 rounded-2xl border border-line bg-panel/40 p-6 text-center">
        <p className="font-display text-lg font-bold">This link is missing its offer</p>
        <p className="mt-1 text-sm text-fog">Please open the link from the app that sent you again.</p>
      </div>
    );
  }
  return <PromoClaim slug={promo.slug} img={promo.img} poster={promo.poster} crew={promo.crew} />;
}
