import { NextResponse } from "next/server";
import { promoPoster } from "@stickypie/shared";
import { getDriver } from "@/lib/data";
import { partnerPosterLink } from "@/lib/partner-posters";

/**
 * A partner promotion for /poster-sticker?promo=<slug> (only while it's on), with
 * its poster: &poster=<id> (uploaded by the partner, see /api/partner-posters; a
 * short-lived private link), or &img=<address> on the partner's site.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const slug = (q.get("slug") ?? "").toLowerCase();
  const promo = (await getDriver().getPromos()).find((p) => p.slug === slug && p.active);
  if (!promo) return NextResponse.json({ error: "This offer has ended." }, { status: 404 });
  const uploaded = q.get("poster");
  if (uploaded) {
    const link = await partnerPosterLink(promo.slug, uploaded);
    if (!link) {
      return NextResponse.json(
        { error: `This sticker link has expired. Open the offer again from your ${promo.partner} result page.` },
        { status: 410 }
      );
    }
    return NextResponse.json({ slug: promo.slug, partner: promo.partner, image: link, reward: promo.reward }, { headers: { "Cache-Control": "no-store" } });
  }
  const image = promoPoster(promo, q.get("img"));
  if (!image) {
    return NextResponse.json({ error: `This poster isn't from ${promo.partner}. Please open the link from ${promo.partner} again.` }, { status: 400 });
  }
  return NextResponse.json({ slug: promo.slug, partner: promo.partner, image, reward: promo.reward }, { headers: { "Cache-Control": "no-store" } });
}
