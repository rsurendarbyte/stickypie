import type { MetadataRoute } from "next";
import { categoryPath, inCategory } from "@stickypie/shared";
import { getDriver } from "@/lib/data";
import { generateStaticParams as legalSlugs } from "./legal/[slug]/page";
import { absoluteUrl, isProductionSite, MIN_INDEXED_CATEGORY } from "@/lib/site";
import { POSTER_SURFACES, SURFACES, allLandings } from "@/lib/surfaces";
import { isWallSetOnly } from "@stickypie/shared";

// Built once at deploy and served as a free static file; stickers added from
// the admin app appear with the next deploy.
export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!isProductionSite()) return [];

  const pages: MetadataRoute.Sitemap = [
    { url: absoluteUrl("/"), changeFrequency: "daily", priority: 1 },
    { url: absoluteUrl("/stickers"), changeFrequency: "daily", priority: 0.9 },
    { url: absoluteUrl("/custom-stickers"), changeFrequency: "monthly" as const, priority: 0.8 },
    { url: absoluteUrl("/custom-stickers/design"), changeFrequency: "monthly" as const, priority: 0.7 },
    { url: absoluteUrl("/avatar-stickers"), changeFrequency: "monthly" as const, priority: 0.9 },
    { url: absoluteUrl("/qr-code-stickers"), changeFrequency: "monthly" as const, priority: 0.8 },
    { url: absoluteUrl("/name-stickers"), changeFrequency: "monthly" as const, priority: 0.8 },
    { url: absoluteUrl("/photo-puzzle"), changeFrequency: "monthly" as const, priority: 0.9 },
    ...POSTER_SURFACES.map((s, i) => ({ url: absoluteUrl(`/${s.slug}`), changeFrequency: "weekly" as const, priority: i === 0 ? 1 : 0.9 })),
    ...SURFACES.map((s) => ({ url: absoluteUrl(`/${s.slug}`), changeFrequency: "weekly" as const, priority: 0.9 })),
    { url: absoluteUrl("/contact"), changeFrequency: "yearly", priority: 0.3 },
    ...legalSlugs().map(({ slug }) => ({
      url: absoluteUrl(`/legal/${slug}`),
      changeFrequency: "yearly" as const,
      priority: 0.2,
    })),
  ];

  try {
    const driver = getDriver();
    const [products, categories, festivals] = await Promise.all([
      // wall-set-only posters (calendar months…) are sold only inside their wall
    driver.listProducts({ activeOnly: true }).then((all) => all.filter((p) => !isWallSetOnly(p))),
      driver.listCategories(),
      driver.getFestivals(),
    ]);
    // Festival pages (admin → Festivals), kept all year.
    for (const page of allLandings(festivals, categories).filter((s) => s.when)) {
      pages.push({ url: absoluteUrl(`/${page.slug}`), changeFrequency: "weekly", priority: 0.9 });
    }
    // Category pages with enough on sale to be worth a search result (see MIN_INDEXED_CATEGORY).
    for (const category of categories) {
      if (products.filter((p) => inCategory(p, category.id)).length < MIN_INDEXED_CATEGORY) continue;
      pages.push({ url: absoluteUrl(categoryPath(category.slug)), changeFrequency: "weekly", priority: 0.85 });
    }
    for (const product of products) {
      pages.push({
        url: absoluteUrl(`/sticker/${product.slug}`),
        lastModified: product.updatedAt,
        changeFrequency: "weekly",
        priority: 0.8,
        images: [absoluteUrl(product.imageUrl)],
      });
    }
  } catch (err) {
    console.error("[sitemap] product list unavailable, serving static pages only:", err);
  }

  return pages;
}
