// Makes the shop's pictures for every product that's missing one, and moves
// print files (masters) to a private address:
//   tiny    (240px,  tiny/)     → products.tiny_url    (hero walls, search, order walls)
//   thumb   (480px,  thumbs/)   → products.thumb_url   (cards)
//   display (800px,  display/)  → products.display_url AND products.image_url
//                                 (hero, product page, puzzles, og:image, feed)
//   zoom    (1024px, zoom/)     → products.zoom_url    (zoom views, faint StickyPie.in
//                                 watermark; never puzzles)
//   master  (m/<random>)        → product_files.master_url (admin, print sheets, print
//                                 jobs only; the shop never sees this address)
//
//   npm run thumbs:build                         → dev database
//   npm run thumbs:build -- --prod               → production database
//   npm run thumbs:build -- --redo-display       → also remake every display picture
//                                                  at the current (smaller) size
//
// Uploads to the R2 bucket configured in apps/admin/.env.local (same settings
// as the admin's automatic renditions, apps/admin/src/lib/thumbs.ts). Safe to
// re-run: renditions a product already has are kept. Never deletes anything:
// the old public master stays until scripts/delete-public-masters.mjs, because
// dev and production share pictures.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { loadTargetEnv, root } from "./lib/target-env.mjs";
import { makeWatermarked } from "./lib/watermark.mjs";

const require = createRequire(path.join(root, "apps/admin/package.json"));
const { S3Client, PutObjectCommand, CopyObjectCommand } = require("@aws-sdk/client-s3");
const sharp = require("sharp");

const RENDITIONS = [
  { column: "tiny_url", maxPx: 240, quality: 72, prefix: "tiny" },
  { column: "thumb_url", maxPx: 480, quality: 80, prefix: "thumbs" },
  { column: "display_url", maxPx: 800, quality: 78, prefix: "display" },
  { column: "zoom_url", maxPx: 1024, quality: 80, prefix: "zoom", watermark: true },
];
const redoDisplay = process.argv.includes("--redo-display");
const { url, key } = loadTargetEnv();

const admin = Object.fromEntries(
  fs
    .readFileSync(path.join(root, "apps/admin/.env.local"), "utf8")
    .split("\n")
    .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].trim()])
);
for (const k of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_URL"]) {
  if (!admin[k]) {
    console.error(`Missing ${k} in apps/admin/.env.local`);
    process.exit(1);
  }
}
const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${admin.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: admin.R2_ACCESS_KEY_ID, secretAccessKey: admin.R2_SECRET_ACCESS_KEY },
});
const publicUrl = admin.R2_PUBLIC_URL.replace(/\/+$/, "");
const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

const isPrivateMaster = (u) => /\/m\/[a-f0-9]{24,}\.[a-z0-9]+$/i.test(u);
const isRendition = (u) => /\/(display|thumbs|tiny|zoom)\//.test(u);

/** The bucket key of an address on our public host (r2.dev or the custom domain), else null. */
function ownKey(u) {
  for (const host of [publicUrl, "https://stickers.stickypie.in"]) {
    if (u.startsWith(`${host}/`)) return decodeURIComponent(u.slice(host.length + 1));
  }
  const m = /^https:\/\/pub-[a-z0-9]+\.r2\.dev\/(.+)$/.exec(u);
  return m ? decodeURIComponent(m[1]) : null;
}

/** Full-size artwork bytes: storefront-bundled images are read from disk. */
async function artwork(imageUrl) {
  if (!/^https?:\/\//.test(imageUrl)) {
    const file = path.join(root, "apps/web/public", imageUrl.replace(/^\/+/, ""));
    return fs.readFileSync(file);
  }
  const res = await fetch(imageUrl);
  if (!res.ok) throw new Error(`download failed ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Copies a public master to m/<random>.<ext> (server-side copy, nothing downloaded). */
async function moveToPrivate(masterUrl) {
  const objectKey = ownKey(masterUrl);
  if (!objectKey) return null; // a file bundled with the shop, or another host: can't be hidden here
  const ext = (/\.([a-z0-9]+)$/i.exec(objectKey)?.[1] ?? "png").toLowerCase();
  const target = `m/${crypto.randomBytes(16).toString("hex")}.${ext}`;
  await r2.send(
    new CopyObjectCommand({
      Bucket: admin.R2_BUCKET,
      Key: target,
      CopySource: `${admin.R2_BUCKET}/${encodeURIComponent(objectKey).replace(/%2F/g, "/")}`,
      MetadataDirective: "REPLACE",
      ContentType: ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png",
      CacheControl: "private, max-age=31536000, immutable",
    })
  );
  return `${publicUrl}/${target}`;
}

/** A rendition's file name from the slug, never from the master's name. */
const baseName = (slug) =>
  (slug ?? "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) ||
  `art-${crypto.randomBytes(4).toString("hex")}`;

const res = await fetch(
  `${url}/rest/v1/products?select=id,slug,name,image_url,tiny_url,thumb_url,display_url,zoom_url,product_files(master_url,source_url)`,
  { headers }
);
const all = await res.json();
if (!Array.isArray(all)) {
  const hint = JSON.stringify(all).includes("product_files") || JSON.stringify(all).includes("zoom_url")
    ? " (run the 20261204000001_protect_masters migration on this database first)"
    : "";
  throw new Error(`products query failed${hint}: ${JSON.stringify(all).slice(0, 200)}`);
}

const filesOf = (p) => (Array.isArray(p.product_files) ? p.product_files[0] : p.product_files) ?? null;
const products = all.filter(
  (p) =>
    redoDisplay ||
    !filesOf(p) ||
    p.image_url !== p.display_url ||
    RENDITIONS.some((r) => p[r.column] == null)
);
console.log(`${products.length} of ${all.length} product(s) need work${redoDisplay ? " (remaking every display picture)" : ""}`);

let done = 0;
for (const p of products) {
  try {
    let files = filesOf(p);
    // A script put a new master in image_url (replace-poster-images…): it's the new print file.
    const newMaster = files && p.image_url && !isRendition(p.image_url) && p.image_url !== files.master_url;
    if (newMaster) {
      for (const r of RENDITIONS) p[r.column] = null;
      files = null;
    }
    // 1. The master moves to a private address first, so it's never lost.
    if (!files) {
      if (isRendition(p.image_url)) throw new Error("no master on record and image_url is already a rendition");
      const privateUrl = isPrivateMaster(p.image_url) ? p.image_url : await moveToPrivate(p.image_url);
      files = { master_url: privateUrl ?? p.image_url, source_url: privateUrl && privateUrl !== p.image_url ? p.image_url : null };
      const saved = await fetch(`${url}/rest/v1/product_files?on_conflict=product_id`, {
        method: "POST",
        headers: { ...headers, Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({ product_id: p.id, ...files }),
      });
      if (!saved.ok) throw new Error(`product_files save failed ${saved.status} ${await saved.text()}`);
    }
    // 2. Missing (or, with --redo-display, all display) renditions from the master.
    const missing = RENDITIONS.filter((r) => p[r.column] == null || (redoDisplay && r.column === "display_url"));
    const patch = {};
    const sizesLog = [];
    if (missing.length) {
      const tinyOnly = missing.length === 1 && missing[0].column === "tiny_url" && p.thumb_url;
      const source = await artwork(tinyOnly ? p.thumb_url : files.master_url);
      for (const { column, maxPx, quality, prefix, watermark } of missing) {
        const webp = watermark
          ? await makeWatermarked(sharp, source, maxPx, quality)
          : await sharp(source)
              .resize(maxPx, maxPx, { fit: "inside", withoutEnlargement: true })
              .webp({ quality, alphaQuality: 90 })
              .toBuffer();
        const objectKey = `${prefix}/${baseName(p.slug)}-${maxPx}-${Date.now()}.webp`;
        await r2.send(
          new PutObjectCommand({
            Bucket: admin.R2_BUCKET,
            Key: objectKey,
            Body: webp,
            ContentType: "image/webp",
            CacheControl: "public, max-age=31536000, immutable",
          })
        );
        patch[column] = `${publicUrl}/${objectKey}`;
        sizesLog.push(`${prefix} ${Math.round(webp.length / 1024)} KB`);
      }
    }
    // 3. The public picture is the display one.
    const display = patch.display_url ?? p.display_url;
    if (display && p.image_url !== display) patch.image_url = display;
    if (Object.keys(patch).length) {
      const saved = await fetch(`${url}/rest/v1/products?id=eq.${p.id}`, { method: "PATCH", headers, body: JSON.stringify(patch) });
      if (!saved.ok) throw new Error(`save failed ${saved.status}`);
    }
    done++;
    console.log(`  ✔ ${p.name}${sizesLog.length ? `  → ${sizesLog.join(", ")}` : ""}${patch.image_url ? "  (print file hidden)" : ""}`);
  } catch (err) {
    console.log(`  ✘ ${p.name}: ${err instanceof Error ? err.message : err}`);
  }
}
console.log(`✔ ${done}/${products.length} products completed.`);
