// Derived WebP renditions of the artwork, uploaded to R2:
//   tiny    (240px,  tiny/)     — very small spots: hero wall tiles, search, order walls.
//   thumb   (480px,  thumbs/)   — product cards, which show ~200px stickers.
//   display (800px,  display/)  — hero, product-page and puzzle art. Kept small
//     on purpose: a saved copy prints badly (the master is private).
//   zoom    (1024px, zoom/)     — the zoom views, with a faint StickyPie.in
//     watermark. Never used for puzzles (they use display).
// The full image is the private master (product_files). Same settings as
// scripts/build-thumbs.mjs (the backfill). File names come from the product's
// slug, never the master's, so a rendition never gives the master's address away.
//
// Resizing: on Cloudflare the Worker's Images binding does it (sharp is a
// native module and can't run there); locally sharp does.
import { CopyObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { imageSrc } from "./img";
import { r2Client, r2Config } from "./r2";
import { watermarkSvg } from "./watermark";

export const TINY_MAX_PX = 240;
export const THUMB_MAX_PX = 480;
export const DISPLAY_MAX_PX = 800;
export const ZOOM_MAX_PX = 1024;
const RENDITIONS = {
  tiny: { maxPx: TINY_MAX_PX, quality: 72, prefix: "tiny" },
  thumb: { maxPx: THUMB_MAX_PX, quality: 80, prefix: "thumbs" },
  display: { maxPx: DISPLAY_MAX_PX, quality: 78, prefix: "display" },
  zoom: { maxPx: ZOOM_MAX_PX, quality: 80, prefix: "zoom" },
} as const;
type Rendition = keyof typeof RENDITIONS;

type ImagesBinding = {
  input(stream: ReadableStream): {
    transform(opts: { width: number; height: number; fit: "scale-down" }): {
      output(opts: { format: "image/webp"; quality: number }): Promise<{ response(): Response }>;
    };
  };
};

/** The Worker's Cloudflare Images binding, or null when running under Node. */
async function imagesBinding(): Promise<ImagesBinding | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return (getCloudflareContext().env as { IMAGES?: ImagesBinding }).IMAGES ?? null;
  } catch {
    return null;
  }
}

export async function toWebp(bytes: ArrayBuffer, maxPx: number, quality: number): Promise<Uint8Array> {
  const images = await imagesBinding();
  if (images) {
    const out = await images
      .input(new Response(bytes).body!)
      .transform({ width: maxPx, height: maxPx, fit: "scale-down" })
      .output({ format: "image/webp", quality });
    return new Uint8Array(await out.response().arrayBuffer());
  }
  const sharpModule = "sharp"; // kept out of the Worker bundle
  const { default: sharp } = await import(/* webpackIgnore: true */ sharpModule);
  return sharp(Buffer.from(bytes))
    .resize(maxPx, maxPx, { fit: "inside", withoutEnlargement: true })
    .webp({ quality, alphaQuality: 90 })
    .toBuffer();
}

/** Watermarked WebP for the zoom views. Needs sharp: on the hosted admin it's skipped (zoom falls back to display; thumbs:build fills it in). */
async function toWatermarkedWebp(bytes: ArrayBuffer, maxPx: number, quality: number): Promise<Uint8Array | null> {
  if (await imagesBinding()) return null;
  const sharpModule = "sharp";
  const { default: sharp } = await import(/* webpackIgnore: true */ sharpModule);
  const resized = await sharp(Buffer.from(bytes)).resize(maxPx, maxPx, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  const { width, height } = await sharp(resized).metadata();
  return sharp(resized)
    .composite([{ input: Buffer.from(watermarkSvg(width, height)), blend: "atop" }])
    .webp({ quality, alphaQuality: 90 })
    .toBuffer();
}

/** A file name from the product's slug (or a random one): never the master's own name. */
function baseName(name?: string | null): string {
  const base = (name ?? "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return base || `art-${crypto.randomUUID().slice(0, 8)}`;
}

/** Resizes the artwork and uploads it to R2. null when R2 isn't set up or it fails. */
async function makeRendition(imageUrl: string, kind: Rendition, name?: string | null): Promise<string | null> {
  const r2 = r2Config();
  if (!r2 || !imageUrl) return null;
  const { maxPx, quality, prefix } = RENDITIONS[kind];
  try {
    const res = await fetch(imageSrc(imageUrl), { cache: "no-store" });
    if (!res.ok) return null;
    const bytes = await res.arrayBuffer();
    const webp = kind === "zoom" ? await toWatermarkedWebp(bytes, maxPx, quality) : await toWebp(bytes, maxPx, quality);
    if (!webp) return null;
    const base = baseName(name);
    const key = `${prefix}/${base}-${maxPx}-${Date.now()}.webp`;
    await r2Client(r2).send(
      new PutObjectCommand({
        Bucket: r2.bucket,
        Key: key,
        Body: webp,
        ContentType: "image/webp",
        CacheControl: "public, max-age=31536000, immutable",
      })
    );
    return `${r2.publicUrl}/${key}`;
  } catch (err) {
    console.error(`[thumbs] could not make the ${kind} image:`, err);
    return null;
  }
}

/** Smallest picture, for tiny spots. */
export const makeTiny = (imageUrl: string, name?: string | null) => makeRendition(imageUrl, "tiny", name);
/** Small card thumbnail. */
export const makeThumb = (imageUrl: string, name?: string | null) => makeRendition(imageUrl, "thumb", name);
/** Mid-size hero / product-page / puzzle art. */
export const makeDisplay = (imageUrl: string, name?: string | null) => makeRendition(imageUrl, "display", name);
/** Watermarked zoom picture (not for puzzles). */
export const makeZoom = (imageUrl: string, name?: string | null) => makeRendition(imageUrl, "zoom", name);

/** The bucket key of an address on our R2 public host, or null for anything else. */
function ownKey(url: string, publicUrl: string): string | null {
  const hosts = [publicUrl, process.env.NEXT_PUBLIC_IMAGE_HOST, "https://stickers.stickypie.in"]
    .filter((h): h is string => !!h)
    .map((h) => h.replace(/\/+$/, ""));
  const host = hosts.find((h) => url.startsWith(`${h}/`));
  if (host) return decodeURIComponent(url.slice(host.length + 1));
  const m = /^https:\/\/pub-[a-z0-9]+\.r2\.dev\/(.+)$/.exec(url);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * Copies a master to a private, random address (m/<random>.<ext>) and returns
 * it with the old address (deleted later by scripts/delete-public-masters.mjs).
 * Already private, not on our bucket, or R2 not set up → unchanged.
 */
export async function secureMaster(imageUrl: string): Promise<{ url: string; source: string | null }> {
  const r2 = r2Config();
  if (!r2 || !imageUrl || /\/m\/[a-f0-9]{24,}\.[a-z0-9]+$/i.test(imageUrl) || /\/(display|thumbs|tiny|zoom)\//.test(imageUrl)) {
    return { url: imageUrl, source: null };
  }
  const key = ownKey(imageUrl, r2.publicUrl);
  if (!key) return { url: imageUrl, source: null };
  const ext = (/\.([a-z0-9]+)$/i.exec(key)?.[1] ?? "png").toLowerCase();
  const target = `m/${crypto.randomUUID().replace(/-/g, "")}.${ext}`;
  try {
    await r2Client(r2).send(
      new CopyObjectCommand({
        Bucket: r2.bucket,
        Key: target,
        CopySource: `${r2.bucket}/${encodeURIComponent(key).replace(/%2F/g, "/")}`,
        CacheControl: "private, max-age=31536000, immutable",
        MetadataDirective: "REPLACE",
        ContentType: ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png",
      })
    );
    return { url: `${r2.publicUrl}/${target}`, source: imageUrl };
  } catch (err) {
    console.error("[thumbs] could not move the master to a private address:", err);
    return { url: imageUrl, source: null };
  }
}
