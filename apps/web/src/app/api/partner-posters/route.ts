import { NextResponse } from "next/server";
import { getDriver } from "@/lib/data";
import { pictureSize, sniff } from "@/lib/link-picture";
import { PARTNER_POSTER_MAX_BYTES, storePartnerPoster, sweepPartnerPosters } from "@/lib/partner-posters";
import { isProductionSite } from "@/lib/site";

// A partner's page uploads a winner's poster here, then sends the winner (same tab)
// to /poster-sticker?promo=<slug>&poster=<id>. One tab, no pop-ups, so it works in
// every phone browser, WhatsApp's and Instagram's included.
//
//   POST /api/partner-posters?promo=<slug>   body: the image (image/jpeg, png or webp), ≤ 8 MB
//   → 200 { id }
//
// Only from the promotion's partner sites (the Origin header, https), or localhost
// off the live shop for testing. Stored privately, deleted after a day unless claimed.

/** Uploads per address per hour (per server instance: a speed bump, not a wall). Partners upload once per result-page visit. */
const RATE = 30;
const WINDOW_MS = 60 * 60 * 1000;
const seen = new Map<string, number[]>();

function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (seen.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  seen.set(ip, recent);
  if (seen.size > 5000) seen.clear();
  return recent.length > RATE;
}

/** The partner's promotion when the request comes from one of its sites. */
async function partnerFor(req: Request) {
  const slug = (new URL(req.url).searchParams.get("promo") ?? "").toLowerCase();
  const origin = req.headers.get("origin") ?? "";
  const promo = (await getDriver().getPromos()).find((p) => p.slug === slug && p.active);
  if (!promo || !origin) return { promo, origin: null };
  try {
    const url = new URL(origin);
    const host = url.hostname.toLowerCase();
    const partner = url.protocol === "https:" && promo.hosts.some((h) => host === h || host.endsWith(`.${h}`));
    const local = !isProductionSite() && url.protocol === "http:" && (host === "localhost" || host === "127.0.0.1");
    return { promo, origin: partner || local ? url.origin : null };
  } catch {
    return { promo, origin: null };
  }
}

const cors = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
});

export async function OPTIONS(req: Request) {
  const { origin } = await partnerFor(req);
  return origin ? new Response(null, { status: 204, headers: cors(origin) }) : new Response(null, { status: 403 });
}

export async function POST(req: Request) {
  const { promo, origin } = await partnerFor(req);
  if (!promo) return NextResponse.json({ error: "No such offer, or it has ended." }, { status: 404 });
  if (!origin) return NextResponse.json({ error: "Not allowed from this site." }, { status: 403 });
  const headers = cors(origin);
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (limited(ip)) return fail("Too many posters from this address, try again later.", 429);

  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > PARTNER_POSTER_MAX_BYTES) return fail("The poster is over 8 MB.", 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length === 0) return fail("No poster in the request.", 400);
  if (bytes.length > PARTNER_POSTER_MAX_BYTES) return fail("The poster is over 8 MB.", 413);
  const type = sniff(bytes);
  const size = pictureSize(bytes);
  if (!type || !["image/jpeg", "image/png", "image/webp"].includes(type) || !size) return fail("Send a JPEG, PNG or WebP picture.", 415);
  if (size.width < 300 || size.height < 300 || size.width > 6000 || size.height > 6000) {
    return fail("The poster must be between 300 and 6000 pixels on each side.", 422);
  }

  try {
    const id = await storePartnerPoster(promo.slug, bytes, type);
    // the site has no timer: old unclaimed posters go as new ones come
    void sweepPartnerPosters(promo.slug).catch(() => {});
    return NextResponse.json({ id }, { headers });
  } catch (err) {
    console.error("[partner-posters]", err);
    return fail("Couldn't keep the poster, please try again.", 502);
  }
}
