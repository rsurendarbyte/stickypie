// Server-only: posters a partner uploads for its winners (POST /api/partner-posters).
// Kept in a PRIVATE Supabase Storage bucket under a random id, shown to the winner
// through short-lived signed links, and deleted after a day unless claimed. A claim
// copies the poster to the order files (see /api/promo/claim) and removes this copy.
import { supabaseUrl } from "./mode";

const BUCKET = "partner-posters";
/** Unclaimed posters are deleted after this long. */
export const PARTNER_POSTER_TTL_MS = 24 * 60 * 60 * 1000;
export const PARTNER_POSTER_MAX_BYTES = 8 * 1024 * 1024;

const ID = /^[0-9a-f]{32}$/;
export const isPartnerPosterId = (id: string) => ID.test(id);

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return { apikey: key, Authorization: `Bearer ${key}`, ...extra };
}

const api = (path: string) => `${supabaseUrl()}/storage/v1/${path}`;

let bucketReady = false;
/** The private bucket, made on first use (409 = it's already there). */
async function ensureBucket() {
  if (bucketReady) return;
  const res = await fetch(api("bucket"), {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false, file_size_limit: PARTNER_POSTER_MAX_BYTES }),
  });
  if (!res.ok && res.status !== 409 && !(await res.text()).includes("already exists")) {
    throw new Error(`partner-posters bucket: ${res.status}`);
  }
  bucketReady = true;
}

/** Stores a poster; its folder is the promotion, its name a random id. Returns the id. */
export async function storePartnerPoster(promo: string, bytes: Uint8Array, type: string): Promise<string> {
  await ensureBucket();
  const id = crypto.randomUUID().replace(/-/g, "");
  const res = await fetch(api(`object/${BUCKET}/${promo}/${id}`), {
    method: "POST",
    headers: headers({ "Content-Type": type, "cache-control": "private, max-age=0" }),
    body: bytes as BodyInit,
  });
  if (!res.ok) throw new Error(`partner poster upload ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return id;
}

/** A short-lived link to the poster for the winner's page, or null when it's gone (expired, claimed, unknown). */
export async function partnerPosterLink(promo: string, id: string): Promise<string | null> {
  if (!isPartnerPosterId(id)) return null;
  if (await expired(promo, id)) return null;
  const res = await fetch(api(`object/sign/${BUCKET}/${promo}/${id}`), {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ expiresIn: 60 * 60 }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { signedURL?: string };
  return data.signedURL ? `${supabaseUrl()}/storage/v1${data.signedURL}` : null;
}

/** The poster's bytes and type, for a claim; null when it's gone. */
export async function readPartnerPoster(promo: string, id: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (!isPartnerPosterId(id) || (await expired(promo, id))) return null;
  const res = await fetch(api(`object/authenticated/${BUCKET}/${promo}/${id}`), { headers: headers() });
  if (!res.ok) return null;
  return { bytes: new Uint8Array(await res.arrayBuffer()), type: res.headers.get("content-type") ?? "image/jpeg" };
}

export async function deletePartnerPosters(paths: string[]) {
  if (!paths.length) return;
  await fetch(api(`object/${BUCKET}`), {
    method: "DELETE",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ prefixes: paths }),
  }).catch(() => {});
}

type Listed = { name: string; created_at?: string };

async function list(promo: string, search = ""): Promise<Listed[]> {
  const res = await fetch(api(`object/list/${BUCKET}`), {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ prefix: `${promo}/`, limit: 1000, search, sortBy: { column: "created_at", order: "asc" } }),
  });
  return res.ok ? ((await res.json()) as Listed[]) : [];
}

/** True when the poster is missing or older than a day (then it's deleted too). */
async function expired(promo: string, id: string): Promise<boolean> {
  const found = (await list(promo, id)).find((o) => o.name === id);
  if (!found) return true;
  const age = Date.now() - new Date(found.created_at ?? 0).getTime();
  if (age <= PARTNER_POSTER_TTL_MS) return false;
  await deletePartnerPosters([`${promo}/${id}`]);
  return true;
}

/** Deletes a promotion's unclaimed posters older than a day (run on uploads; the site has no timer). */
export async function sweepPartnerPosters(promo: string) {
  const old = (await list(promo)).filter((o) => Date.now() - new Date(o.created_at ?? 0).getTime() > PARTNER_POSTER_TTL_MS);
  await deletePartnerPosters(old.map((o) => `${promo}/${o.name}`));
}
