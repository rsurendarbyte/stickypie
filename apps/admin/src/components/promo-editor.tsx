"use client";

import { useState } from "react";
import { Copy, ImageUp, Plus, Trash2 } from "lucide-react";
import { PROMO_REWARDS, promoCode, promoRewardLabel, type Promo } from "@stickypie/shared";
import { imageSrc } from "@/lib/img";
import { useToast } from "./toast";

/**
 * Partner promotions: each one is a link a partner gives its winners. The
 * winner gets the partner's poster as a free 12×18 puzzle poster (shipping
 * free too), once per phone and email.
 */
export default function PromoEditor({ initial, shopUrl, claims = {} }: { initial: Promo[]; shopUrl: string; claims?: Record<string, number> }) {
  const [promos, setPromos] = useState<Promo[]>(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [busy, setBusy] = useState<number | "save" | null>(null);
  const { toast } = useToast();
  const dirty = JSON.stringify(promos) !== saved;

  const set = (i: number, change: Partial<Promo>) => setPromos((all) => all.map((p, at) => (at === i ? { ...p, ...change } : p)));

  async function upload(i: number, file: File) {
    setBusy(i);
    const form = new FormData();
    form.set("file", file);
    // print file for a 12×18 poster: big, stored as WebP
    form.set("maxPx", "3600");
    const res = await fetch("/api/upload", { method: "POST", body: form }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setBusy(null);
    if (!res?.ok || !data.url) return toast(data.error ?? "Upload failed", "error");
    set(i, { image: data.url });
  }

  async function save() {
    setBusy("save");
    const res = await fetch("/api/features/promos", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(promos),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setBusy(null);
    if (!res?.ok) return toast(data.error ?? "Could not save", "error");
    setPromos(data.promos);
    setSaved(JSON.stringify(data.promos));
    toast("Promotions saved");
  }

  return (
    <div className="rounded-2xl border border-line bg-ink2 p-5">
      <p className="font-medium">Partner promotions</p>
      <p className="mt-0.5 text-sm text-fog">
        A link for a partner&apos;s winners. The partner app adds its poster to the link (&amp;img=poster address); the winner gets it free
        as a 4″ poster sticker (the whole poster, no crop) or a 12×18 puzzle poster, shipping free, once per phone and email. Only posters on
        the partner&apos;s website are free. The poster box is optional: it&apos;s used when a link has no poster. Free orders show the code
        FREE-&lt;LINK&gt;.
      </p>
      <div className="mt-4 space-y-4">
        {promos.map((p, i) => {
          const link = `${shopUrl}/${p.reward === "sticker" ? "poster-sticker" : "photo-puzzle"}?promo=${p.slug}${p.hosts.length ? "&img=" : ""}`;
          return (
            <div key={i} className="flex gap-4 rounded-xl border border-line bg-panel p-3">
              <label className="relative grid aspect-[2/3] w-24 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-md border border-dashed border-line bg-ink">
                {p.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imageSrc(p.image)} alt="" className="absolute inset-0 size-full object-cover" />
                ) : (
                  <span className="flex flex-col items-center gap-1 text-[11px] text-fog">
                    <ImageUp className="size-5" /> {busy === i ? "Uploading…" : "Poster (optional)"}
                  </span>
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void upload(i, file);
                  }}
                />
              </label>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex gap-2">
                  <input
                    value={p.partner}
                    onChange={(e) => set(i, { partner: e.target.value })}
                    placeholder="Partner name, e.g. OffroadHunter"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-ink px-2.5 text-sm outline-none focus:border-snow"
                  />
                  <input
                    value={p.slug}
                    onChange={(e) => set(i, { slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
                    placeholder="link-name"
                    className="h-9 w-36 rounded-lg border border-line bg-ink px-2.5 text-sm outline-none focus:border-snow"
                  />
                </div>
                <HostsInput hosts={p.hosts} onChange={(hosts) => set(i, { hosts })} />
                <select
                  value={p.reward}
                  onChange={(e) => set(i, { reward: e.target.value as Promo["reward"] })}
                  className="h-9 w-full rounded-lg border border-line bg-ink px-2 text-sm outline-none focus:border-snow"
                >
                  {PROMO_REWARDS.map((r) => (
                    <option key={r} value={r}>
                      Free {promoRewardLabel(r)}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2 text-xs text-fog">
                  <span className="truncate">{p.slug ? `${link}${p.hosts.length ? "<poster address>" : ""}` : "Give it a link name"}</span>
                  {p.slug && (
                    <button
                      type="button"
                      aria-label="Copy link"
                      onClick={() => navigator.clipboard.writeText(link).then(() => toast("Link copied"))}
                      className="grid size-7 shrink-0 place-items-center rounded-md hover:bg-white/10 hover:text-snow"
                    >
                      <Copy className="size-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3 text-sm">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={p.active} onChange={(e) => set(i, { active: e.target.checked })} />
                    On
                  </label>
                  {p.slug && <span className="text-xs text-fog">Code {promoCode(p.slug)}</span>}
                  {p.slug && (
                    <a href={`/orders?kind=promo&promo=${encodeURIComponent(p.slug)}`} className="text-xs font-semibold text-mint hover:underline">
                      {claims[p.slug] ?? 0} claimed
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setPromos((all) => all.filter((_, at) => at !== i))}
                    className="ml-auto flex items-center gap-1 text-xs text-fog hover:text-brand"
                  >
                    <Trash2 className="size-3.5" /> Remove
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => setPromos((all) => [...all, { slug: "", partner: "", hosts: [], image: "", reward: "sticker", active: true }])}
          className="flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-semibold hover:border-snow"
        >
          <Plus className="size-4" /> Add promotion
        </button>
        <button
          type="button"
          onClick={save}
          disabled={!dirty || busy !== null}
          className="h-9 rounded-lg bg-snow px-4 text-sm font-semibold text-ink disabled:opacity-40"
        >
          {busy === "save" ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}

/** The partner's websites, typed as a comma list ("offroadhunter.com, cdn.offroadhunter.com"). */
function HostsInput({ hosts, onChange }: { hosts: string[]; onChange: (hosts: string[]) => void }) {
  const [text, setText] = useState(hosts.join(", "));
  return (
    <input
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(
          e.target.value
            .split(/[\s,]+/)
            .map((h) => h.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
            .filter(Boolean)
        );
      }}
      placeholder="Partner website, e.g. offroadhunter.com"
      className="h-9 w-full rounded-lg border border-line bg-ink px-2.5 text-sm outline-none focus:border-snow"
    />
  );
}
