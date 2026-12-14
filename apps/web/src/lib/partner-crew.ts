// Server-only. A partner that can tell us whether the mobile number typed in for a
// free poster sticker belongs to the crew in the link (&crew=<their crew id>).
// OffroadHunters: its partner API (partner-crew-check), called server-to-server
// with the partner key it gave us; it answers one word, never a phone or a name.
//   match     the number is the driver's, a co-driver's or the booking person's: free
//   no_match  the crew has numbers there and this isn't one: not free (₹150 + shipping)
//   no_phone  the crew has no number there (walk-ins): free once per phone and email, as before
//   unknown   no crew in the link, no such crew, the partner can't be asked or is down: as before
export type CrewPhone = "match" | "no_match" | "no_phone" | "unknown";

const PARTNERS: Record<string, { url?: string; key?: string }> = {
  offroadhunters: {
    url: process.env.OFFROADHUNTERS_CREW_CHECK_URL,
    key: process.env.OFFROADHUNTERS_PARTNER_KEY,
  },
};

export async function crewPhone(slug: string, crew: string | undefined, phone: string): Promise<CrewPhone> {
  const partner = PARTNERS[slug];
  if (!crew || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(crew)) return "unknown";
  if (!partner?.url || !partner.key) return "unknown";
  try {
    const res = await fetch(partner.url, {
      method: "POST",
      headers: { "x-partner-key": partner.key, "content-type": "application/json" },
      body: JSON.stringify({ crew, phone }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("[promo claim] crew phone check", res.status);
      return "unknown";
    }
    const { result } = (await res.json()) as { result?: unknown };
    return result === "match" || result === "no_match" || result === "no_phone" ? result : "unknown";
  } catch (err) {
    console.error("[promo claim] crew phone check", err);
    return "unknown";
  }
}
