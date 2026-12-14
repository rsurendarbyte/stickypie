import type { Metadata } from "next";
import BackButton from "@/components/back-button";
import PromoPage from "@/components/promo-page";
import { pageMetadata } from "@/lib/site";

// Partner winners' free poster sticker: /poster-sticker?promo=<slug>&img=<poster>.
// Only reached from a partner's link, so it's kept out of search.
export const metadata: Metadata = pageMetadata({
  title: "Your Free Poster Sticker",
  description: "Claim your free poster sticker: enter your address and we send it, shipping free.",
  path: "/poster-sticker",
  noindex: true,
});

export default function PosterStickerPage() {
  return (
    <div className="mx-auto min-h-screen w-full max-w-6xl px-4 pt-20 pb-44 sm:px-8 sm:pt-24 sm:pb-24">
      <div className="mb-3 hidden sm:block">
        <BackButton fallback="/" />
      </div>
      <PromoPage />
    </div>
  );
}
