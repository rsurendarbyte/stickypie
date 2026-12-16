// Server-only. A partner that can tell us whether the mobile number typed in for a
// free poster sticker belongs to the crew in the link (&crew=<their crew id>).
// OffroadHunters: its partner API (partner-crew-check), called server-to-server
// with the partner key it gave us; it answers one word, never a phone or a name.
// We send the claim form's name, email and address and the poster link along: the
// partner keeps them on its log of checks so it can order a refused claim by hand.
//   match     the number is the driver's, a co-driver's or the booking person's: free
//   no_match  the crew has numbers there and this isn't one: not free (₹150 + shipping)
//   no_phone  the crew has no number there (walk-ins): free once per crew
//   no_crew   a partner that checks crews, but no crew in the link or no such crew there: not free
//             (old links from before the check, or a made-up crew id)
//   unknown   not a partner that checks crews, or the partner can't be asked or is down:
//             free once per phone and email, as before (a crew isn't charged for an outage)
export type CrewPhone = "match" | "no_match" | "no_phone" | "no_crew" | "unknown";

const PARTNERS: Record<string, { url?: string; key?: string }> = {
  offroadhunters: {
    url: process.env.OFFROADHUNTERS_CREW_CHECK_URL,
    key: process.env.OFFROADHUNTERS_PARTNER_KEY,
  },
};

/**
 * The crew from the partner's poster address when the link has no crew= (result emails sent before
 * crew= existed, links a browser kept): OffroadHunters names its crew posters
 * …/event-images/<event>/crew-<crew id>[-story].jpg.
 */
export function crewFromPoster(slug: string, img: string | undefined): string | undefined {
  if (slug !== "offroadhunters" || !img) return undefined;
  const m = img.match(/\/crew-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:-story)?\.(?:jpe?g|png|webp)(?:$|\?)/i);
  return m?.[1].toLowerCase();
}

/** What the shopper typed on the claim form, sent along so the partner's admin can check a refused claim and order it by hand. */
export type ClaimDetails = {
  customer: { name: string; email: string; address1: string; address2: string | null; city: string; state: string; pincode: string };
  poster?: string;
};

export async function crewPhone(slug: string, crew: string | undefined, phone: string, details?: ClaimDetails): Promise<CrewPhone> {
  const partner = PARTNERS[slug];
  if (!partner) return "unknown";
  if (!crew || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(crew)) return "no_crew";
  if (!partner.url || !partner.key) {
    console.error("[promo claim] crew phone check not configured", slug);
    return "unknown";
  }
  try {
    const res = await fetch(partner.url, {
      method: "POST",
      headers: { "x-partner-key": partner.key, "content-type": "application/json" },
      body: JSON.stringify({ crew, phone, ...(details ? { customer: details.customer, poster: details.poster } : {}) }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("[promo claim] crew phone check", res.status);
      return "unknown";
    }
    const { result } = (await res.json()) as { result?: unknown };
    // the partner's own "unknown" means it has no such crew
    if (result === "unknown") return "no_crew";
    return result === "match" || result === "no_match" || result === "no_phone" ? result : "unknown";
  } catch (err) {
    console.error("[promo claim] crew phone check", err);
    return "unknown";
  }
}
