// Deletes page-cache copies left in R2 by old deploys, so storage stays inside
// Cloudflare's free 10 GB. Every deploy stores a full copy (~0.4 GB) under
// incremental-cache/<build id>/ and nothing else ever removes it.
//
//   node scripts/clean-page-cache.mjs <dev|production>           → dry run: lists what would go
//   node scripts/clean-page-cache.mjs <dev|production> --delete  → deletes it
//
// deploy.mjs runs it with --delete after each deploy. Always kept: the build the
// site is serving right now (read from the site itself), the newest other build
// (for a rollback), and anything uploaded in the last hour (a deploy in progress).
// Only the environment's own cache bucket is opened, never stickypie-images.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { getPlatformProxy } from "wrangler";

const SITES = {
  dev: { bucket: "stickypie-next-cache-dev", url: "https://dev.stickypie.in/" },
  production: { bucket: "stickypie-next-cache-prod", url: "https://stickypie.in/" },
};
const ALL_BUCKETS = ["stickypie-images", "stickypie-next-cache-dev", "stickypie-next-cache-prod"];
const FREE_GB = 10;
const WARN_GB = 8;
const ROOT = "incremental-cache/";
const HOUR = 3600_000;

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [target, ...flags] = process.argv.slice(2);
const site = Object.hasOwn(SITES, target ?? "") ? SITES[target] : null;
if (!site) {
  console.error("Usage: node scripts/clean-page-cache.mjs <dev|production> [--delete]");
  process.exit(1);
}
const doDelete = flags.includes("--delete");
const gb = (bytes) => `${(bytes / 1e9).toFixed(2)} GB`;

/** Run fn over items, a few at a time. */
async function pool(items, size, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

async function retry(fn) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i === 4) throw err;
      await new Promise((r) => setTimeout(r, i * 1000));
    }
  }
}

async function liveBuildId() {
  const res = await fetch(`${site.url}?cache-check=${Date.now()}`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${site.url} answered ${res.status}`);
  const ids = new Set([...(await res.text()).matchAll(/\\?"b\\?":\\?"([A-Za-z0-9_-]{21})\\?"/g)].map((m) => m[1]));
  if (ids.size !== 1) throw new Error(`could not tell which build ${site.url} is serving`);
  return [...ids][0];
}

async function bucketSize(name) {
  const { stdout } = await promisify(execFile)("npx", ["wrangler", "r2", "bucket", "info", name], { cwd: appDir });
  const m = /bucket_size:\s+([\d.,]+)\s*(B|kB|KB|MB|GB|TB)\b/.exec(stdout);
  if (!m) throw new Error(`no size for ${name}`);
  return Number(m[1].replace(/,/g, "")) * { B: 1, kB: 1e3, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 }[m[2]];
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "page-cache-"));
let proxy;
try {
  const live = await liveBuildId();
  const configPath = path.join(tmp, "wrangler.json");
  fs.writeFileSync(configPath, JSON.stringify({
    name: "stickypie-cache-cleanup",
    compatibility_date: "2026-10-01",
    r2_buckets: [{ binding: "CACHE", bucket_name: site.bucket, remote: true }],
  }));
  proxy = await getPlatformProxy({ configPath, persist: false });
  const r2 = proxy.env.CACHE;

  const prefixes = [];
  let cursor;
  do {
    const page = await retry(() => r2.list({ prefix: ROOT, delimiter: "/", cursor }));
    prefixes.push(...page.delimitedPrefixes);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  const builds = [];
  await pool(prefixes, 16, async (prefix) => {
    const b = { id: prefix.slice(ROOT.length, -1), keys: [], bytes: 0, newest: 0 };
    let next;
    do {
      const page = await retry(() => r2.list({ prefix, cursor: next }));
      for (const o of page.objects) {
        b.keys.push(o.key);
        b.bytes += o.size;
        b.newest = Math.max(b.newest, o.uploaded.getTime());
      }
      next = page.truncated ? page.cursor : undefined;
    } while (next);
    builds.push(b);
  });
  builds.sort((a, b) => b.newest - a.newest);

  if (!builds.some((b) => b.id === live)) throw new Error(`live build ${live} is not in ${site.bucket}`);
  // Only folders named like a build (21 characters) and holding nothing but page
  // cache files (<sha256>.cache / .fetch) count as old copies; the rest is left alone.
  const isBuild = (b) =>
    /^[A-Za-z0-9_-]{21}$/.test(b.id) &&
    b.keys.every((k) => /^[0-9a-f]{64}\.(cache|fetch|composable)$/.test(k.slice(ROOT.length + b.id.length + 1)));
  const previous = builds.find((b) => isBuild(b) && b.id !== live)?.id;
  const reason = (b) =>
    b.id === live ? "live" : b.id === previous ? "previous" : !isBuild(b) ? "not a build"
      : Date.now() - b.newest < HOUR ? "just uploaded" : null;
  const old = builds.filter((b) => !reason(b));
  const kept = builds.filter(reason);
  const sum = (list) => list.reduce((n, b) => n + b.bytes, 0);

  console.log(`\n${site.bucket}: ${builds.length} copies, ${gb(sum(builds))}`);
  for (const b of kept) console.log(`  keep ${b.id}  ${b.keys.length} files  ${gb(b.bytes)}  ${new Date(b.newest).toISOString()}  (${reason(b)})`);
  console.log(`  ${doDelete ? "deleting" : "would delete"} ${old.length} old copies, ${old.reduce((n, b) => n + b.keys.length, 0)} files, ${gb(sum(old))}`);
  if (old.length) console.log(`  their dates: ${new Date(old.at(-1).newest).toISOString()} to ${new Date(old[0].newest).toISOString()}`);

  if (doDelete) {
    const batches = old.flatMap((b) =>
      Array.from({ length: Math.ceil(b.keys.length / 1000) }, (_, i) => b.keys.slice(i * 1000, (i + 1) * 1000)));
    await pool(batches, 6, (keys) => retry(() => r2.delete(keys)));
    console.log("  ✔ old copies deleted");
  }

  // Cloudflare's own size figure lags after a delete, so this bucket uses the count above.
  const others = await Promise.all(ALL_BUCKETS.filter((b) => b !== site.bucket).map(bucketSize));
  const total = others.reduce((n, s) => n + s, 0) + sum(doDelete ? kept : builds);
  console.log(`  all R2 storage: about ${gb(total)} of the free ${FREE_GB} GB`);
  if (total > WARN_GB * 1e9) {
    console.warn(`\n⚠ R2 storage is ${total > FREE_GB * 1e9 ? "OVER" : "close to"} the free ${FREE_GB} GB: Cloudflare charges for anything above it.`);
  }
} catch (err) {
  console.error("page cache cleanup stopped:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await proxy?.dispose();
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit();
