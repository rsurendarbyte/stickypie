// Deletes the OLD public copies of print files (masters) after
// `npm run thumbs:build` has moved them to private addresses (product_files).
//
//   node scripts/delete-public-masters.mjs           → dry run: lists what would go
//   node scripts/delete-public-masters.mjs --delete  → rewrites old orders, then deletes
//
// Checks BOTH databases (dev apps/web/.env.local, production apps/web/.env.prod),
// because they share pictures: a file either database still shows in the shop
// (products.image_url) is kept. Old orders that saved the public address get the
// product's display picture instead (the admin and print jobs still find the
// print file through product_files.source_url).
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { root } from "./lib/target-env.mjs";

const require = createRequire(path.join(root, "apps/admin/package.json"));
const { S3Client, DeleteObjectsCommand } = require("@aws-sdk/client-s3");
const doDelete = process.argv.includes("--delete");

const readEnv = (file) =>
  Object.fromEntries(
    fs
      .readFileSync(path.join(root, file), "utf8")
      .split("\n")
      .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2].trim()])
  );
const admin = readEnv("apps/admin/.env.local");
const publicUrl = admin.R2_PUBLIC_URL.replace(/\/+$/, "");
const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${admin.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: admin.R2_ACCESS_KEY_ID, secretAccessKey: admin.R2_SECRET_ACCESS_KEY },
});

const dbs = ["apps/web/.env.local", "apps/web/.env.prod"].map((file) => {
  const env = readEnv(file);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error(`Missing Supabase settings in ${file}`);
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  return {
    name: file.endsWith(".prod") ? "production" : "dev",
    url: env.SUPABASE_URL,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  };
});

/** Bucket key of an address on our public host, else null. */
function ownKey(u) {
  if (!u) return null;
  for (const host of [publicUrl, "https://stickers.stickypie.in"]) {
    if (u.startsWith(`${host}/`)) return decodeURIComponent(u.slice(host.length + 1));
  }
  const m = /^https:\/\/pub-[a-z0-9]+\.r2\.dev\/(.+)$/.exec(u);
  return m ? decodeURIComponent(m[1]) : null;
}

async function rest(db, query, init = {}) {
  const res = await fetch(`${db.url}/rest/v1/${query}`, { ...init, headers: { ...db.headers, ...(init.headers ?? {}) } });
  if (!res.ok) throw new Error(`${db.name}: ${query.split("?")[0]} ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

// 1. What each database knows.
const inUse = new Set(); // keys still shown in the shop by either database
const candidates = new Map(); // old public key → display address (to give old orders)
for (const db of dbs) {
  const products = await rest(db, "products?select=id,image_url,display_url,product_files(source_url)");
  for (const p of products) {
    const k = ownKey(p.image_url);
    if (k) inUse.add(k);
    const files = Array.isArray(p.product_files) ? p.product_files[0] : p.product_files;
    const source = ownKey(files?.source_url);
    if (source && p.display_url && !candidates.has(source)) candidates.set(source, p.display_url);
  }
}
const keys = [...candidates.keys()].filter((k) => !inUse.has(k) && !/^(m|display|thumbs|tiny|zoom|share)\//.test(k));
const kept = candidates.size - keys.length;
console.log(`${keys.length} old public print file(s) to delete${kept ? `, ${kept} kept (a database still shows them — run thumbs:build on it first)` : ""}`);

// 2. Old orders that saved one of those addresses.
const doomed = new Set(keys);
let orderFixes = 0;
for (const db of dbs) {
  const items = await rest(db, "order_items?select=id,image_url,pack_posters");
  for (const item of items) {
    const patch = {};
    const k = ownKey(item.image_url);
    if (k && doomed.has(k)) patch.image_url = candidates.get(k);
    if (Array.isArray(item.pack_posters) && item.pack_posters.some((p) => doomed.has(ownKey(p.image_url)))) {
      patch.pack_posters = item.pack_posters.map((p) => {
        const pk = ownKey(p.image_url);
        return pk && doomed.has(pk) ? { ...p, image_url: candidates.get(pk) } : p;
      });
    }
    if (!Object.keys(patch).length) continue;
    orderFixes++;
    if (doDelete) await rest(db, `order_items?id=eq.${item.id}`, { method: "PATCH", body: JSON.stringify(patch) });
  }
}
console.log(`${orderFixes} old order line(s) ${doDelete ? "now point" : "would point"} at the display picture`);

// 3. Delete.
if (!doDelete) {
  for (const k of keys.slice(0, 15)) console.log(`  would delete ${k}`);
  if (keys.length > 15) console.log(`  … and ${keys.length - 15} more`);
  console.log("Dry run. Add --delete to do it.");
  process.exit(0);
}
let deleted = 0;
for (let i = 0; i < keys.length; i += 1000) {
  const batch = keys.slice(i, i + 1000);
  const out = await r2.send(
    new DeleteObjectsCommand({ Bucket: admin.R2_BUCKET, Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } })
  );
  deleted += batch.length - (out.Errors?.length ?? 0);
  for (const e of out.Errors ?? []) console.log(`  ✘ ${e.Key}: ${e.Message}`);
}
console.log(`✔ Deleted ${deleted} old public print file(s).`);
