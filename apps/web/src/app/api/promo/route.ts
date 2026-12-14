import { NextResponse } from "next/server";
import { promoPoster } from "@stickypie/shared";
import { getDriver } from "@/lib/data";

/**
 * A partner promotion (only while it's on), for /poster-sticker?promo=<slug>:
 * - &img=<poster>: the poster, if it's on the partner's site;
 * - &via=message: the partner's page sends the poster itself (postMessage), so
 *   the page gets the partner's sites to check where it came from.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const slug = (q.get("slug") ?? "").toLowerCase();
  const promo = (await getDriver().getPromos()).find((p) => p.slug === slug && p.active);
  if (!promo) return NextResponse.json({ error: "This offer has ended." }, { status: 404 });
  const base = { slug: promo.slug, partner: promo.partner, reward: promo.reward, hosts: promo.hosts };
  const headers = { "Cache-Control": "no-store" };
  if (q.get("via") === "message") return NextResponse.json({ ...base, image: "" }, { headers });
  const image = promoPoster(promo, q.get("img"));
  if (!image) {
    return NextResponse.json({ error: `This poster isn't from ${promo.partner}. Please open the link from ${promo.partner} again.` }, { status: 400 });
  }
  return NextResponse.json({ ...base, image }, { headers });
}
