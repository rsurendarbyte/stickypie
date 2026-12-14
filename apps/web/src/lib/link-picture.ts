// Server-only: fetching a picture from a link (a picture address, or a page's
// og:image preview), with checks so it only reaches public web addresses.

const MAX_BYTES = 12 * 1024 * 1024;
const MAX_HTML = 1024 * 1024;
const TIMEOUT_MS = 8000;

export class LinkError extends Error {}

/** Only public web addresses: no IP addresses, local names or other ports. */
export function safeUrl(raw: string, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(raw.trim(), base);
  } catch {
    throw new LinkError("That doesn't look like a link.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new LinkError("That doesn't look like a link.");
  const host = url.hostname.toLowerCase();
  if (
    url.port ||
    url.username ||
    !host.includes(".") ||
    /^[\d.]+$/.test(host) ||
    host.includes(":") ||
    host.startsWith("[") ||
    /(^|\.)(localhost|local|internal|lan|home|corp)$/.test(host)
  ) {
    throw new LinkError("That link can't be opened.");
  }
  return url;
}

/** Follows up to 4 redirects by hand, checking every address on the way. */
async function get(url: URL, accept: string): Promise<Response> {
  let at = url;
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(at, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Accept: accept,
        "Accept-Language": "en-IN,en;q=0.8",
        "User-Agent": "Mozilla/5.0 (compatible; StickyPieLinkPreview/1.0; +https://stickypie.in)",
      },
    });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) {
      at = safeUrl(next, at);
      continue;
    }
    return res;
  }
  throw new LinkError("That link goes round in circles.");
}

/** Reads at most `max` bytes; null when there's more. */
async function readUpTo(res: Response, max: number): Promise<Uint8Array | null> {
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The page's preview picture: og:image, then twitter:image, then image_src. */
function previewPicture(html: string): string | null {
  const tags = html.match(/<(meta|link)\b[^>]*>/gi) ?? [];
  const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  const value = (m: RegExpMatchArray | null) => (m ? (m[2] ?? m[3] ?? m[4] ?? "") : "");
  const find = (keys: string[]) => {
    for (const key of keys) {
      for (const tag of tags) {
        const name = value(attr(tag, "property")) || value(attr(tag, "name")) || value(attr(tag, "rel"));
        if (name.toLowerCase() === key) {
          const v = value(attr(tag, "content")) || value(attr(tag, "href"));
          if (v) return v.replace(/&amp;/g, "&");
        }
      }
    }
    return null;
  };
  return find(["og:image:secure_url", "og:image:url", "og:image", "twitter:image", "twitter:image:src", "image_src"]);
}

/** Real picture type from the first bytes. */
function sniff(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return "image/avif";
  return null;
}

export async function picture(url: URL): Promise<{ bytes: Uint8Array; type: string }> {
  const res = await get(url, "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.9,text/html;q=0.8,*/*;q=0.5");
  if (!res.ok) throw new LinkError("Couldn't open that link.");
  const kind = (res.headers.get("content-type") ?? "").toLowerCase();
  if (kind.includes("text/html") || kind.includes("xhtml")) {
    const html = await readUpTo(res, MAX_HTML);
    const found = html && previewPicture(new TextDecoder().decode(html));
    if (!found) throw new LinkError("That page has no picture we can use. Save the photo and upload it instead.");
    const img = await get(safeUrl(found, url), "image/avif,image/webp,image/png,image/jpeg,image/*");
    if (!img.ok) throw new LinkError("Couldn't load the picture from that page.");
    return readPicture(img);
  }
  return readPicture(res);
}

async function readPicture(res: Response): Promise<{ bytes: Uint8Array; type: string }> {
  const bytes = await readUpTo(res, MAX_BYTES);
  if (!bytes) throw new LinkError("That picture is too big (over 12 MB).");
  const type = sniff(bytes);
  if (!type) throw new LinkError("That link isn't a picture. Save the photo and upload it instead.");
  return { bytes, type };
}

/** A picture from a link the shopper or a partner gave (https:// added when missing). */
export function pictureFromLink(raw: string) {
  return picture(safeUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`));
}
