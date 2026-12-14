import { NextResponse } from "next/server";
import { promoPoster } from "@stickypie/shared";
import { getDriver } from "@/lib/data";

/**
 * A partner promotion for /photo-puzzle?promo=<slug>&img=<poster> (only while
 * it's on): the poster, if the link's poster is on the partner's site.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const slug = (q.get("slug") ?? "").toLowerCase();
  const promo = (await getDriver().getPromos()).find((p) => p.slug === slug && p.active);
  if (!promo) return NextResponse.json({ error: "This offer has ended." }, { status: 404 });
  const image = promoPoster(promo, q.get("img"));
  if (!image) {
    return NextResponse.json({ error: `This poster isn't from ${promo.partner}. Please open the link from ${promo.partner} again.` }, { status: 400 });
  }
  return NextResponse.json({ slug: promo.slug, partner: promo.partner, image, reward: promo.reward }, { headers: { "Cache-Control": "no-store" } });
}
