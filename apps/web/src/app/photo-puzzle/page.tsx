import type { Metadata } from "next";
import BackButton from "@/components/back-button";
import FaqItem from "@/components/faq-item";
import JsonLd from "@/components/json-ld";
import PhotoPuzzleMaker from "@/components/photo-puzzle-maker";
import { faqStructuredData, type Faq } from "@/lib/seo";
import { siteUrl } from "@/lib/mode";
import { SITE_NAME, absoluteUrl, pageMetadata } from "@/lib/site";
import { PHOTO_PUZZLE_PRICES, formatINR } from "@stickypie/shared";

// A static page like the other makers. The picture can come with the link:
// /photo-puzzle?url=<photo or post link> opens straight on that picture, and
// the installed app takes photos shared to it (manifest share_target).

const small = PHOTO_PUZZLE_PRICES[6];
const big = PHOTO_PUZZLE_PRICES[9];

export const metadata: Metadata = {
  ...pageMetadata({
    title: "Photo Puzzle Poster – Turn Your Photo Into a 9-Card Puzzle",
    description: `Upload any photo and see it as a puzzle poster at once: 9 cards that build a 12×18 in (${formatINR(small)}) or 18×27 in (${formatINR(big)}) poster, printed on premium poster paper.`,
    path: "/photo-puzzle",
  }),
  keywords: [
    "photo puzzle",
    "custom photo puzzle India",
    "photo to puzzle",
    "puzzle poster from photo",
    "personalised puzzle gift",
    "couple photo puzzle",
    "StickyPie",
  ],
};

const FAQ: Faq[] = [
  {
    q: "How does the photo puzzle work?",
    a: `Add a photo, fit it in the frame and you see it as 9 puzzle cards right away. We print the 9 cards on premium poster paper; put them together and they build one big poster of your photo.`,
  },
  {
    q: "What sizes and prices are there?",
    a: `Two sizes: 9 cards of 4×6 in that build a 12×18 in poster for ${formatINR(small)}, or 9 cards of 6×9 in that build an 18×27 in poster for ${formatINR(big)}. GST and shipping are added at checkout.`,
  },
  {
    q: "Can I use a photo from Instagram, Pinterest or Facebook?",
    a: "Yes. Paste the post or picture link and we pull the picture in. Instagram hides most posts behind a login, so for Instagram save the photo to your phone and upload it. With the StickyPie app installed on Android you can also share a photo straight to StickyPie.",
  },
  {
    q: "Is my photo safe?",
    a: "Your photo stays on your phone until you pay. Then it's sent to us only to print your order.",
  },
];

export default function PhotoPuzzlePage() {
  const page = absoluteUrl("/photo-puzzle");
  const product = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: "Photo Puzzle Poster",
    description: "Your own photo printed as 9 puzzle cards that build one big poster.",
    brand: { "@type": "Brand", name: SITE_NAME },
    category: "Custom posters",
    url: page,
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "INR",
      lowPrice: small,
      highPrice: big,
      offerCount: 2,
      availability: "https://schema.org/InStock",
      url: page,
      seller: { "@id": `${siteUrl()}/#store` },
    },
  };
  return (
    <div className="mx-auto min-h-screen w-full max-w-6xl px-4 pt-20 pb-44 sm:px-8 sm:pt-24 sm:pb-24">
      <JsonLd data={[product, faqStructuredData(FAQ)]} />
      <div className="mb-3 hidden sm:block">
        <BackButton fallback="/puzzle-posters" />
      </div>
      <div id="photo-puzzle-head">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/10 px-2.5 py-1 text-[11px] font-bold tracking-wide text-brand uppercase">
        New · Photo puzzle
      </span>
      <h1 className="mt-2 font-display text-[26px] leading-[1.1] font-bold sm:text-[40px]">Turn your photo into a puzzle poster</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-fog sm:text-base">
        9 cards that build one big poster of your photo. See it as a puzzle right now, play it, then order.
      </p>
      </div>
      <PhotoPuzzleMaker />
      <section className="mt-12 max-w-3xl">
        <h2 className="font-display text-xl font-bold">Questions</h2>
        <div className="mt-3">
          {FAQ.map((f) => (
            <FaqItem key={f.q} q={f.q} a={f.a} />
          ))}
        </div>
      </section>
    </div>
  );
}
