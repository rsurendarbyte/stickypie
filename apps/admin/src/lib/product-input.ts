import { imageAspectFromBytes, withSizePricing, type ProductInputParsed } from "@stickypie/shared";
import { imageSrc } from "./img";
import { makeDisplay, makeThumb, makeTiny, makeZoom, secureMaster } from "./thumbs";

/** Reads the artwork's width / height from the image file header. */
export async function fetchImageAspect(imageUrl: string): Promise<number | null> {
  try {
    const res = await fetch(imageSrc(imageUrl), {
      headers: { Range: "bytes=0-65535" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const ratio = imageAspectFromBytes(new Uint8Array(await res.arrayBuffer()));
    return ratio ? Math.round(ratio * 10000) / 10000 : null;
  } catch {
    return null;
  }
}

/**
 * Server-side touches before saving a product: the headline price mirrors the
 * cheapest size, the aspect ratio is filled in from the image when the form
 * didn't measure it, and a new/changed image gets its WebP renditions (card
 * thumbnail + mid-size display art). An unchanged image keeps the renditions
 * it already has and only fills in missing ones.
 */
export async function prepareProductInput<T extends Partial<ProductInputParsed>>(
  input: T,
  existing?: {
    imageUrl: string;
    slug?: string;
    thumbUrl: string | null;
    tinyUrl?: string | null;
    displayUrl?: string | null;
    zoomUrl?: string | null;
  } | null
): Promise<T & { masterSourceUrl?: string | null }> {
  let next: T & { masterSourceUrl?: string | null } = withSizePricing(input);
  if (next.imageUrl && next.aspectRatio == null) {
    next = { ...next, aspectRatio: await fetchImageAspect(next.imageUrl) };
  }
  const sameImage = !!next.imageUrl && existing?.imageUrl === next.imageUrl;
  // The print file moves to a private address before it's saved (product_files);
  // the shop only ever gets the smaller pictures made below.
  if (next.imageUrl) {
    const secured = await secureMaster(next.imageUrl);
    if (secured.source) next = { ...next, imageUrl: secured.url, masterSourceUrl: secured.source };
  }
  const imageUrl = next.imageUrl;
  const name = next.slug ?? existing?.slug ?? null;
  if (imageUrl) {
    if (sameImage && existing?.thumbUrl) {
      const { thumbUrl: _keep, ...rest } = next;
      next = rest as typeof next;
    } else {
      next = { ...next, thumbUrl: await makeThumb(imageUrl, name) };
    }
    if (sameImage && existing?.tinyUrl) {
      const { tinyUrl: _keep, ...rest } = next;
      next = rest as typeof next;
    } else {
      next = { ...next, tinyUrl: await makeTiny(imageUrl, name) };
    }
    if (sameImage && existing?.displayUrl) {
      const { displayUrl: _keep, ...rest } = next;
      next = rest as typeof next;
    } else {
      next = { ...next, displayUrl: await makeDisplay(imageUrl, name) };
    }
    if (sameImage && existing?.zoomUrl) {
      const { zoomUrl: _keep, ...rest } = next;
      next = rest as typeof next;
    } else {
      next = { ...next, zoomUrl: await makeZoom(imageUrl, name) };
    }
  }
  return next;
}
