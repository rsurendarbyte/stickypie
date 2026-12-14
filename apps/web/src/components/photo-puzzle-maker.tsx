"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ClipboardPaste, ImageUp, Link2, Loader2, Move, Puzzle, Shuffle } from "lucide-react";
import { CUSTOM_PRODUCT_PREFIX, PHOTO_PUZZLE_NAME, PHOTO_PUZZLE_PRICES, formatINR, puzzleBuildInches } from "@stickypie/shared";
import { useCart } from "./cart-context";
import CustomBookBar from "./custom-book-bar";
import OwnPosterFit from "./own-poster-fit";
import PromoClaim from "./promo-claim";
import { Tiles } from "./poster-puzzle";
import { addOwnPoster, type PosterFit } from "@/lib/own-posters";
import { SOLVED, isSolved, mixFrom, swapped, type Slots } from "@/lib/puzzle-round";
import { journey } from "@/lib/journey";

// Photo puzzle: the shopper brings a picture (upload, paste, a link from any
// app, or "share to StickyPie" from the installed app), fits it in the 2:3
// frame, sees it as the 9-card puzzle at once and can play it, then adds it to
// the cart. The picture stays in this browser until Pay (see lib/own-posters).

/** Card sizes on offer, longest side: 9 × 4×6 build 12×18, 9 × 6×9 build 18×27. */
const SIZES = [6, 9] as const;
type CardSize = (typeof SIZES)[number];
/** Print file width for the puzzle: about 110 dpi on the 18×27 poster, more on 12×18. */
const PRINT_WIDTH = 3000;
/** Below this the big poster looks soft; puzzles are seen from closer than walls, but cut in 9. */
const SHARP_DPI = 100;

const build = (card: CardSize) => {
  const long = puzzleBuildInches(card);
  return `${(long * 2) / 3}×${long} in`;
};
const cardName = (card: CardSize) => (card === 9 ? "6×9 in" : "4×6 in");

type Stage = "pick" | "fit" | "puzzle";

async function thumbOf(art: Blob): Promise<string> {
  const bitmap = await createImageBitmap(art);
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 240;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, 160, 240);
  return canvas.toDataURL("image/jpeg", 0.7);
}

/** The address the shopper pasted or shared, from `?url=` / `?img=` (or a bare `?u=`). */
function linkFromAddress(): string | null {
  const q = new URLSearchParams(window.location.search);
  return q.get("url") ?? q.get("img") ?? q.get("u");
}

async function pictureFromLink(link: string): Promise<Blob> {
  const res = await fetch(`/api/photo-puzzle/picture?url=${encodeURIComponent(link)}`, { headers: { "x-stickypie": "photo-puzzle" } });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(typeof data.error === "string" ? data.error : "Couldn't get a picture from that link.");
  }
  return res.blob();
}

/** /photo-puzzle, or a partner's free poster with ?promo=<slug>. */
export default function PhotoPuzzlePage() {
  const [promo, setPromo] = useState<{ slug: string; img: string | null; poster: string | null } | null | undefined>(undefined);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const slug = q.get("promo");
    // the partner's poster comes in the link: ?img= (or ?image=), or the id of one it uploaded: ?poster=
    setPromo(slug ? { slug, img: q.get("src") ?? q.get("img") ?? q.get("image"), poster: q.get("poster") } : null);
    // the page's own heading is about bringing a photo; a winner gets the promo's
    const head = document.getElementById("photo-puzzle-head");
    if (slug && head) head.hidden = true;
  }, []);
  if (promo === undefined) return null;
  return promo ? <PromoClaim slug={promo.slug} img={promo.img} poster={promo.poster} /> : <PhotoPuzzleMaker />;
}

function PhotoPuzzleMaker() {
  const { add, openCart } = useCart();
  const [stage, setStage] = useState<Stage>("pick");
  const [source, setSource] = useState<Blob | null>(null);
  const [fit, setFit] = useState<PosterFit | undefined>();
  const [art, setArt] = useState<{ id: string; url: string; thumb: string } | null>(null);
  const [card, setCard] = useState<CardSize>(6);
  const [link, setLink] = useState("");
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canPaste, setCanPaste] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);

  const takePicture = useCallback((blob: Blob, from: string) => {
    if (!blob.type.startsWith("image/")) {
      setError("That isn't a picture. Try a JPG or PNG photo.");
      return;
    }
    setError(null);
    setSource(blob);
    setFit(undefined);
    setStage("fit");
    journey("photo_puzzle_pick", { from });
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const fromLink = useCallback(
    async (address: string, from: string) => {
      if (!address.trim()) return;
      setLoading("Getting the picture…");
      setError(null);
      try {
        takePicture(await pictureFromLink(address.trim()), from);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't get a picture from that link.");
      } finally {
        setLoading(null);
      }
    },
    [takePicture]
  );

  // A picture that came with the visit: shared to the app (waiting in the
  // service worker's cache) or a link in the address (?url=…).
  useEffect(() => {
    setCanPaste(typeof navigator.clipboard?.read === "function");
    const q = new URLSearchParams(window.location.search);
    const clean = () => history.replaceState(history.state, "", window.location.pathname);
    if (q.has("shared") && "caches" in window) {
      void caches.open("sp-shared-v1").then(async (cache) => {
        const hit = await cache.match("/photo-puzzle/shared-image");
        if (hit) {
          takePicture(await hit.blob(), "share");
          await cache.delete("/photo-puzzle/shared-image");
        }
        clean();
      });
      return;
    }
    const address = linkFromAddress();
    if (address) {
      setLink(address);
      void fromLink(address, "deeplink");
    }
  }, [fromLink, takePicture]);

  // Paste anywhere on the page (Ctrl/Cmd+V): a copied picture or link.
  useEffect(() => {
    if (stage !== "pick") return;
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (file) {
        e.preventDefault();
        takePicture(file, "paste");
        return;
      }
      const text = e.clipboardData?.getData("text") ?? "";
      if (/^https?:\/\//i.test(text.trim()) && document.activeElement?.tagName !== "INPUT") {
        e.preventDefault();
        setLink(text.trim());
        void fromLink(text.trim(), "paste-link");
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [stage, takePicture, fromLink]);

  async function pasteButton() {
    setError(null);
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (type) return takePicture(await item.getType(type), "paste");
      }
      const text = (await navigator.clipboard.readText?.())?.trim() ?? "";
      if (/^https?:\/\//i.test(text)) {
        setLink(text);
        return fromLink(text, "paste-link");
      }
      setError("Nothing to paste. Copy a photo or a link first.");
    } catch {
      setError("Your browser didn't allow pasting. Paste the link in the box instead.");
    }
  }

  async function made(blob: Blob, placed: PosterFit) {
    const id = await addOwnPoster({ art: blob, source: source!, fit: placed });
    const thumb = await thumbOf(blob).catch(() => "/icons/icon-192.png");
    if (art) URL.revokeObjectURL(art.url);
    setArt({ id, url: URL.createObjectURL(blob), thumb });
    setFit(placed);
    setStage("puzzle");
    journey("photo_puzzle_made", { size: card });
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function addToCart(thenCheckout: boolean) {
    if (!art) {
      // the fit screen's own button makes the puzzle
      if (stage === "fit") return top.current?.querySelector<HTMLButtonElement>("[data-fit-put]")?.click();
      fileInput.current?.click();
      return;
    }
    setBusy(true);
    const added = add(
      {
        productId: `${CUSTOM_PRODUCT_PREFIX}${art.id.slice(4)}`,
        size: card,
        sizeLabel: `${build(card)} poster · 9 cards of ${cardName(card)}`,
        slug: "photo-puzzle",
        name: PHOTO_PUZZLE_NAME,
        price: PHOTO_PUZZLE_PRICES[card],
        imageUrl: art.thumb,
        thumbUrl: art.thumb,
        stock: null,
        custom: true,
        customKind: "puzzle",
        customSpec: { kind: "puzzle", poster: art.id },
        finish: "puzzle",
      },
      1
    );
    setBusy(false);
    if (!added) return;
    journey("photo_puzzle_cart", { size: card });
    if (thenCheckout) window.location.assign("/checkout");
    else openCart();
  }

  const price = PHOTO_PUZZLE_PRICES[card];
  const hint = stage === "pick" ? "Add your photo first" : stage === "fit" ? "Fit your photo in the frame" : null;

  return (
    <div ref={top} className="mt-4 scroll-mt-20 sm:mt-6">
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) takePicture(file, "upload");
        }}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,420px)_1fr] lg:gap-10">
        {/* left: the picture / puzzle */}
        <div className="rounded-2xl border border-line bg-panel/40 p-3 sm:p-4">
          {stage === "pick" && (
            <PickPicture
              loading={loading}
              link={link}
              setLink={setLink}
              canPaste={canPaste}
              onUpload={() => fileInput.current?.click()}
              onDrop={(file) => takePicture(file, "drop")}
              onLink={() => fromLink(link, "link")}
              onPaste={pasteButton}
            />
          )}
          {stage === "fit" && source && (
            <>
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Move className="size-4 text-brand" /> Drag and pinch to fit your photo
              </p>
              <OwnPosterFit
                source={source}
                start={fit}
                inches={puzzleBuildInches(card)}
                printWidth={PRINT_WIDTH}
                sharpDpi={SHARP_DPI}
                sizeName={build(card)}
                putLabel="Make my puzzle"
                onPut={made}
                onOther={() => {
                  setStage("pick");
                  setSource(null);
                }}
              />
            </>
          )}
          {stage === "puzzle" && art && (
            <PlayPuzzle
              src={art.url}
              onAdjust={() => setStage("fit")}
              onOther={() => {
                setStage("pick");
                setSource(null);
                setArt(null);
              }}
            />
          )}
          {error && <p className="mt-3 rounded-lg bg-brand/10 px-3 py-2 text-center text-xs font-semibold text-brand">{error}</p>}
        </div>

        {/* right: size, price, buy */}
        <div>
          <h2 className="font-display text-lg font-bold">Pick your puzzle size</h2>
          <div className="mt-2 grid grid-cols-2 gap-2.5">
            {SIZES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setCard(s)}
                aria-pressed={card === s}
                className={`relative rounded-xl border-2 p-3 text-left transition-colors ${card === s ? "border-brand bg-brand/5" : "border-line hover:border-snow/40"}`}
              >
                {card === s && (
                  <span className="absolute top-2 right-2 grid size-5 place-items-center rounded-full bg-brand text-white">
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                )}
                <span className="block font-display text-base font-bold">{build(s)}</span>
                <span className="block text-[11px] text-fog">9 cards of {cardName(s)}</span>
                <span className="mt-1.5 block text-lg font-bold">{formatINR(PHOTO_PUZZLE_PRICES[s])}</span>
                <span className="block text-[10px] text-fog">+ GST</span>
              </button>
            ))}
          </div>
          <ul className="mt-4 space-y-1.5 text-[13px] text-fog">
            <li className="flex gap-2"><Puzzle className="mt-0.5 size-4 shrink-0 text-brand" /> Your photo printed on 9 cards of premium poster paper. Mix them, solve it, then stick it on your wall.</li>
            <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-mint" /> What you see in the frame is what we print.</li>
            <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-mint" /> Your photo stays on your phone until you pay.</li>
          </ul>
          <div className="mt-5 hidden gap-2 sm:flex">
            <button
              type="button"
              disabled={busy || stage === "fit"}
              onClick={() => addToCart(false)}
              className="peel-btn peel-btn--light h-12 flex-1 rounded-full text-sm font-bold"
            >
              {art ? `Add to cart · ${formatINR(price)}` : "Add your photo"}
            </button>
            <button
              type="button"
              disabled={busy || !art}
              onClick={() => addToCart(true)}
              className="peel-btn peel-btn--brand h-12 flex-1 rounded-full text-sm font-bold"
            >
              Buy now
            </button>
          </div>
          <p className="mt-2 text-[11px] text-fog">GST and shipping added at checkout. Only use photos you own or may print.</p>
        </div>
      </div>

      <CustomBookBar
        total={price}
        summary={`${build(card)} photo puzzle · + GST`}
        hint={hint}
        busy={busy || loading !== null}
        onAdd={art ? () => addToCart(false) : undefined}
        onBook={() => addToCart(true)}
        label={art ? "Buy now" : stage === "fit" ? "Make puzzle" : "Add photo"}
      />
    </div>
  );
}

function PickPicture({
  loading,
  link,
  setLink,
  canPaste,
  onUpload,
  onDrop,
  onLink,
  onPaste,
}: {
  loading: string | null;
  link: string;
  setLink: (v: string) => void;
  canPaste: boolean;
  onUpload: () => void;
  onDrop: (file: File) => void;
  onLink: () => void;
  onPaste: () => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
        if (file) onDrop(file);
      }}
    >
      <button
        type="button"
        onClick={onUpload}
        disabled={loading !== null}
        className={`grid aspect-[2/3] max-h-[46dvh] w-full place-items-center rounded-xl border-2 border-dashed transition-colors ${over ? "border-brand bg-brand/5" : "border-line bg-ink hover:border-brand/60"}`}
      >
        {loading ? (
          <span className="flex flex-col items-center gap-2 text-sm font-semibold text-fog">
            <Loader2 className="size-7 animate-spin text-brand" /> {loading}
          </span>
        ) : (
          <span className="flex flex-col items-center gap-2 px-4">
            <span className="relative grid size-16 grid-cols-3 gap-0.5 overflow-hidden rounded-lg">
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} className="bg-brand/20" style={{ opacity: 0.4 + (i % 3) * 0.2 }} />
              ))}
              <ImageUp className="absolute inset-0 m-auto size-7 text-brand" />
            </span>
            <span className="font-display text-lg font-bold">Upload your photo</span>
            <span className="text-xs text-fog">From your gallery or camera</span>
          </span>
        )}
      </button>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          onLink();
        }}
      >
        <label className="relative min-w-0 flex-1">
          <Link2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fog" />
          <input
            type="url"
            inputMode="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="Or paste a photo / post link"
            aria-label="Photo or post link"
            className="h-11 w-full rounded-full border border-line bg-ink pr-3 pl-9 text-sm outline-none focus:border-brand"
          />
        </label>
        <button type="submit" disabled={!link.trim() || loading !== null} className="peel-btn h-11 shrink-0 rounded-full px-4 text-sm font-bold">
          Get
        </button>
      </form>
      {canPaste && (
        <button type="button" onClick={onPaste} disabled={loading !== null} className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-full text-sm font-semibold text-snow hover:bg-snow/5">
          <ClipboardPaste className="size-4" /> Paste a copied photo or link
        </button>
      )}
      <p className="mt-2 text-center text-[11px] leading-snug text-fog">
        Works with Pinterest, Facebook, X, YouTube and picture links. Instagram hides most posts: save the photo and upload it.
      </p>
    </div>
  );
}

/** The photo as its 9 cards: plays itself once, then the shopper can mix and solve it (tap two cards to swap). */
export function PlayPuzzle({ src, onAdjust, onOther }: { src: string; onAdjust?: () => void; onOther?: () => void }) {
  const [slots, setSlots] = useState<Slots>(SOLVED);
  const [split, setSplit] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [lit, setLit] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);

  // split → mix → whole again, once, so they see it's a puzzle
  useEffect(() => {
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    setPlaying(false);
    setSlots(SOLVED);
    setSplit(false);
    at(400, () => setSplit(true));
    at(900, () => setSlots(mixFrom(Math.random)));
    at(2200, () => setSlots(SOLVED));
    at(3000, () => setSplit(false));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [src]);

  function shuffle() {
    setSplit(true);
    setSlots(mixFrom(Math.random));
    setPicked(null);
    setMoves(0);
    setPlaying(true);
  }

  function tap(tile: number) {
    if (!playing) return shuffle();
    if (picked === null) return setPicked(tile);
    if (picked === tile) return setPicked(null);
    const next = swapped(slots, picked, tile);
    setLit([picked, tile]);
    window.setTimeout(() => setLit([]), 300);
    setSlots(next);
    setPicked(null);
    setMoves((m) => m + 1);
    if (isSolved(next)) {
      setPlaying(false);
      journey("photo_puzzle_solved", { moves: moves + 1 });
      window.setTimeout(() => setSplit(false), 600);
    }
  }

  const solved = !playing && moves > 0;
  return (
    <div>
      <div className="relative mx-auto aspect-[2/3] w-[min(100%,44dvh)] overflow-hidden rounded-md">
        <div className="absolute inset-0 isolate">
          <Tiles
            src={src}
            slots={slots}
            split={split}
            trim
            lit={lit}
            picked={picked}
            marks={playing}
            onGrab={(tile, e) => {
              e.preventDefault();
              tap(tile);
            }}
            onKeyTap={tap}
          />
        </div>
      </div>
      <p className="mt-2 text-center text-xs font-semibold text-fog">
        {solved ? (
          <span className="text-mint">Solved in {moves} moves! This is your poster.</span>
        ) : playing ? (
          picked === null ? "Tap a card, then the card to swap it with" : "Now tap where it goes"
        ) : (
          "Your photo as 9 puzzle cards"
        )}
      </p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={shuffle} className="peel-btn peel-btn--brand flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-bold">
          <Shuffle className="size-4" /> {playing ? "Mix again" : "Mix & play"}
        </button>
        {onAdjust && (
          <button type="button" onClick={onAdjust} className="peel-btn peel-btn--light h-10 rounded-full px-4 text-sm font-bold">
            Adjust
          </button>
        )}
        {onOther && (
          <button type="button" onClick={onOther} className="peel-btn peel-btn--light h-10 rounded-full px-4 text-sm font-bold">
            Change
          </button>
        )}
      </div>
    </div>
  );
}
