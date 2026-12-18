"use client";

import { isLockedWall, puzzleBuildInches } from "@stickypie/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronUp, Info, LayoutList, RotateCcw, Ruler, Share2, ShoppingBag, Truck, ZoomIn } from "lucide-react";
import { openHelp, openWhatsApp, useContactThreads } from "@/lib/contact-live";
import ChatFace from "./chat-face";
import type { Product } from "@stickypie/shared";
import { POSTER_ADHESIVE, POSTER_PAPER, belowMinimum, discountPercent, formatINR, inCategory, packPosterSizes, packSizeSummary } from "@stickypie/shared";
import { useCatalogChecked, useFeatures, useLiveCatalog, useStoreSettings, usePuzzlePercent } from "@/lib/live-catalog";
import { isPuzzleEntry, puzzleProduct, withPuzzles } from "@/lib/puzzle-mix";
import { relatedOrder } from "@/lib/related";
import { visitSeed } from "@/lib/skin-seed";
import { rememberPackPosters, rememberPosters } from "@/lib/poster-images";
import { pickPoster, setPosters, swapSpots, useWallLine } from "@/lib/wall-picks";
import { cardSkinFor } from "@/lib/palette";
import { isListed, isMiniPoster, isPosterPack, isSinglePoster, isWallSetup, posterSetName, sizeChipLabel } from "@/lib/poster";
import { PuzzleLoop, PuzzleSplit, PuzzleStrip } from "./poster-puzzle";
import { backGoesHome, launchOf, launchPuzzle } from "@/lib/puzzle-launch";
import { posterShare, puzzleShare, share as shareItem } from "@/lib/share";
import { useSkinSeed } from "@/lib/skin-seed";
import { PAGE_VIEW_ONCE_KEY } from "@/lib/view-script";
import { journeyPage } from "@/lib/journey";
import { lineKey, useCart } from "./cart-context";
import CartStepper from "./cart-stepper";
import PageLink from "./page-link";
import LabelModal from "./label-modal";
import FinishPicker from "./finish-picker";
import WallSizeMap, { OwnPosterButton, WallPosterSheet, WallReset, WallViewSwitch, type WallView } from "./wall-size-map";
import WallStage from "./wall-stage";
import WallTip from "./wall-tip";
import { puzzleChipLabel, toCartProduct, useLineFinish, useSizeChoice } from "./size-picker";
import ImageZoom from "./image-zoom";
import TrueSizePreview from "./true-size-preview";

/**
 * Phones: "Swipe view" — the sticker page as a reel — one sticker per screen, swipe up for
 * the next (same category first, then the rest), size + Add to cart always at
 * the bottom, double-tap the art to add. Sits over the classic page, which
 * stays in the HTML for search engines. Every sticker opens in swipe view;
 * "Page view" switches to the page for the sticker on screen only (not
 * remembered). Desktop never shows it.
 *
 * Swiping never asks the server for anything: the catalog is already in the
 * browser (lib/live-catalog), the address bar follows the sticker on screen,
 * and only the stickers next to the one on screen are drawn.
 */

const HINT_KEY = "stickypie.reel-hint";
/** Stickers drawn either side of the one on screen (the rest are empty slots). */
const NEAR = 2;

type View = "reel" | "classic";


export default function StickerReel({
  initial,
  category,
  packPosters = [],
  nextUp = [],
}: {
  initial: Product;
  category: { id: string; name: string; slug: string } | null;
  /** The posters most like this one, in the page's HTML: swipeable before the catalogue loads (slow networks). */
  nextUp?: Product[];
  /** A wall set's posters. This draws first on the page, so it can't wait for the page below to supply them. */
  packPosters?: { id: string; imageUrl: string }[];
}) {
  rememberPackPosters(packPosters);
  // Swipe view, always (also what the static HTML shows on phones) — except the
  // one load that opens the page view of a sticker swiped to (lib/view-script).
  const [view, setView] = useState<View>("reel");
  useEffect(() => {
    if (document.documentElement.dataset.view !== "classic") return;
    setView("classic");
    try {
      sessionStorage.removeItem(PAGE_VIEW_ONCE_KEY);
    } catch {}
  }, []);
  const choose = (next: View, slug?: string) => {
    // Swiped to another sticker? Its own page view, not the one underneath.
    if (next === "classic" && slug && slug !== initial.slug) {
      try {
        sessionStorage.setItem(PAGE_VIEW_ONCE_KEY, `/sticker/${slug}`);
      } catch {}
      location.assign(`/sticker/${slug}`);
      return;
    }
    if (next === "classic") document.documentElement.dataset.view = "classic";
    else delete document.documentElement.dataset.view;
    setView(next);
  };

  // The page underneath doesn't scroll while the reel is open (phones only, see CSS).
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("reel-open", view === "reel");
    return () => root.classList.remove("reel-open");
  }, [view]);

  // Page view's "Swipe view" button (in the sticker page's top row) asks for it back.
  useEffect(() => {
    const open = () => choose("reel");
    window.addEventListener("stickypie:swipe-view", open);
    return () => window.removeEventListener("stickypie:swipe-view", open);
  });

  if (view === "classic") return null;
  return <Reel initial={initial} category={category} nextUp={nextUp} onClassic={(slug) => choose("classic", slug)} />;
}

function Reel({
  initial,
  category,
  nextUp,
  onClassic,
}: {
  initial: Product;
  category: { id: string; name: string; slug: string } | null;
  nextUp: Product[];
  onClassic: (slug: string) => void;
}) {
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  activeRef.current = active;
  const { products, loaded } = useLiveCatalog({ categories: [], products: [initial, ...nextUp] });
  const features = useFeatures();
  // where the puzzle posters fall, and the related order: new on every visit
  const [puzzleSeed] = useState(() => visitSeed());
  rememberPosters(products);
  const { count, openCart } = useCart();

  // This sticker first, then the rest of its category, then everything else.
  // Until the catalogue loads, the page's own related posters (in their order,
  // so the HTML and the live page match); once it loads, what was already seen
  // and the next two stay put, and the rest join behind them.
  const shown = useRef<Product[] | null>(null);
  const list = useMemo(() => {
    const current = products.find((p) => p.id === initial.id) ?? initial;
    if (!loaded) {
      const byId = new Map(products.map((p) => [p.id, p]));
      return [current, ...nextUp.flatMap((p) => byId.get(p.id) ?? [])];
    }
    const others = products.filter((p) => p.id !== initial.id && isListed(p));
    // most like this one first (fresh order each visit), not the newest drops
    const same = relatedOrder(current, category ? others.filter((p) => inCategory(p, category.id)) : [], puzzleSeed);
    const rest = relatedOrder(current, others.filter((p) => !same.includes(p)), puzzleSeed);
    // puzzle posters drop in only between wall sets: a mini poster's swipe view
    // stays plain mini posters (the shopper picks Puzzle on any of them), or the
    // same poster would come round twice
    const fresh = withPuzzles([current, ...same, ...rest], puzzleSeed, features.posterPuzzle && isPosterPack(current));
    const before = shown.current;
    if (!before) return fresh;
    const live = new Map(fresh.map((p) => [p.id, p]));
    const keep = before.slice(0, activeRef.current + 3).flatMap((p) => live.get(p.id) ?? []);
    const kept = new Set(keep.map((p) => p.id));
    return [...keep, ...fresh.filter((p) => !kept.has(p.id))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, loaded, initial, category, puzzleSeed, features.posterPuzzle]);
  shown.current = list;
  // the counter counts stickers only, not the puzzle posters between them
  const sameCount = useMemo(
    () => list.filter((p) => !isPuzzleEntry(p) && (!category || inCategory(p, category.id))).length,
    [list, category]
  );
  const position = list.slice(0, active + 1).filter((p) => !isPuzzleEntry(p)).length;

  const scroller = useRef<HTMLDivElement>(null);

  // Which sticker fills the screen: keeps the address bar and tab title on it,
  // so sharing, refreshing and Google all land on that sticker's own page.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index));
        }
      },
      { root, threshold: 0.6 }
    );
    root.querySelectorAll("[data-index]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [list.length]);

  useEffect(() => {
    const p = list[active];
    if (!p) return;
    // a puzzle poster: its poster page as a puzzle poster (the game has its own page, /puzzle/)
    const puzzle = isPuzzleEntry(p);
    const path = puzzle ? `/sticker/${p.slug}/puzzle` : `/sticker/${p.slug}`;
    // the poster this page opened on keeps its own address (its /puzzle page stays the puzzle page)
    const opened = p.slug === initial.slug && location.pathname.startsWith(`/sticker/${p.slug}`);
    if (location.pathname !== path && !opened) history.replaceState(history.state, "", path);
    document.title = puzzle ? `Can you solve ${p.name}? · StickyPie` : `${p.name} · StickyPie`;
    // each poster swiped to is a page in the shopper's journey (noted in idle time)
    journeyPage(path);
  }, [active, list]);

  // A one-time "swipe up" hint for first-timers.
  const [hint, setHint] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(HINT_KEY)) return;
      localStorage.setItem(HINT_KEY, "1");
    } catch {
      return;
    }
    setHint(true);
    const t = setTimeout(() => setHint(false), 3500);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (active > 0) setHint(false);
  }, [active]);

  function back() {
    if (backGoesHome(initial.slug)) return location.assign("/");
    const sameSite = document.referrer.startsWith(location.origin);
    if (sameSite && history.length > 1) history.back();
    // straight from a link (an ad, a share), nothing of the shop to go back to: home
    else location.assign("/");
  }

  const inCat = position <= sameCount && !isPuzzleEntry(list[active] ?? initial);
  const onPuzzle = isPuzzleEntry(list[active] ?? initial);
  return (
    <div className="swipe-view-root fixed inset-0 z-[70] bg-ink sm:hidden" role="region" aria-label="Swipe view">
      <div ref={scroller} className="reel-scroller no-scrollbar">
        {/* Every sticker keeps an empty full-screen slot (so the scroll length
            and snap points stay put), but only the few next to the one on
            screen are drawn: a handful of stickers in the page, not the whole
            catalogue. */}
        {list.map((p, i) => (
          <section key={p.id} data-index={i} className="reel-item" aria-label={p.name}>
            {Math.abs(i - active) <= NEAR &&
              (isPuzzleEntry(p) ? (
                <ReelItem product={puzzleProduct(p)} puzzleCard first={p.id === initial.id} onPageView={() => onClassic(p.slug)} />
              ) : (
                <ReelItem product={p} first={p.id === initial.id} onPageView={() => onClassic(p.slug)} />
              ))}
          </section>
        ))}
      </div>

      {/* Top bar: back, where you are, cart, classic view */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 px-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))]">
        <button
          type="button"
          onClick={back}
          aria-label="Back"
          className="pointer-events-auto grid size-10 shrink-0 place-items-center reel-glass rounded-full text-snow"
        >
          <ArrowLeft className="size-5" />
        </button>
        {/* all four sit on one 40px line: same height, same white pill */}
        <div className="flex min-w-0 flex-1">
          <span className="pointer-events-auto flex h-10 min-w-0 items-center gap-1 reel-glass rounded-full px-3.5 text-xs font-semibold text-snow">
            {onPuzzle ? (
              <span className="truncate">🧩 Puzzle poster</span>
            ) : inCat && category ? (
              <>
                {/* a long category name shortens; the count always shows */}
                <span className="truncate">{category.name}</span>
                <span className="shrink-0 font-normal text-fog tabular-nums">
                  {position}/{sameCount}
                </span>
              </>
            ) : (
              <span className="truncate">More stickers</span>
            )}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onClassic(list[active] ? (isPuzzleEntry(list[active]) ? puzzleProduct(list[active]).slug : list[active].slug) : initial.slug)}
          aria-label="Switch to page view"
          className="pointer-events-auto flex h-10 shrink-0 items-center gap-1.5 reel-glass rounded-full px-3.5 text-xs font-bold max-[359px]:w-10 max-[359px]:justify-center max-[359px]:px-0 text-snow"
        >
          <LayoutList className="size-4" />
          {/* narrow phones: icon only, so the title keeps its room */}
          <span className="max-[359px]:hidden">Page view</span>
        </button>
        <button
          type="button"
          onClick={openCart}
          aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`}
          className="pointer-events-auto relative grid size-10 shrink-0 place-items-center reel-glass rounded-full text-snow"
        >
          <ShoppingBag className="size-5" />
          {count > 0 && (
            <span key={count} className="reel-bump absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">
              {count}
            </span>
          )}
        </button>
      </div>

      {hint && (
        <div className="reel-hint pointer-events-none absolute inset-x-0 top-[38%] flex flex-col items-center text-white">
          <ChevronUp className="size-8 drop-shadow" />
          <span className="rounded-full bg-black/55 px-3 py-1 text-xs font-semibold">Swipe up for more stickers</span>
        </div>
      )}
    </div>
  );
}

function ReelItem({
  product,
  onPageView,
  puzzleCard = false,
  first = false,
}: {
  product: Product;
  onPageView: () => void;
  /** The sticker the page opened on: its picture is the page's main (LCP) picture. */
  first?: boolean;
  /** A puzzle poster dropped into the swipe view: always sold as the puzzle. */
  puzzleCard?: boolean;
}) {
  const puzzlePercent = usePuzzlePercent();
  const checked = useCatalogChecked();
  const { add, items, subtotal, openCart } = useCart();
  const settings = useStoreSettings();
  // Below the minimum order: no Checkout yet, just how much more to add.
  const shortBy = belowMinimum(settings, subtotal, items);
  const skin = cardSkinFor(product.slug, useSkinSeed());
  const lineFinish = useLineFinish(product);
  const finish = puzzleCard ? "puzzle" : lineFinish;
  const { sizes, size, setSize, price, compareAtPrice } = useSizeChoice(product, finish);
  const off = discountPercent(price, compareAtPrice);
  const out = product.stock === 0;
  const pack = isPosterPack(product);
  const poster = pack || isMiniPoster(product);
  // This size already in the cart: a quantity stepper and Checkout instead of Add to cart.
  const paper = pack || (poster && finish !== "sticker");
  const { posters: picks, gaps, line } = useWallLine(product, price);
  const inCart = items.find((item) => lineKey(item) === lineKey(line ?? { productId: product.id, size, finish }));
  const [details, setDetails] = useState(false);
  const [trueSize, setTrueSize] = useState(false);
  const [zoom, setZoom] = useState(false);
  const puzzle = isSinglePoster(product) && !out;
  // width / height of the art, when known and sane
  const artRatio = product.aspectRatio && product.aspectRatio > 0.2 && product.aspectRatio < 5 ? product.aspectRatio : null;
  // A locked wall (a calendar…) sells exactly as made: no swapping, removing, adding or arranging.
  const editable = checked && !isLockedWall(product);
  const [artEl, setArtEl] = useState<HTMLImageElement | null>(null);
  const [wallView, setWallView] = useState<WallView>("wall");
  const [spot, setSpot] = useState<number | null>(null);
  const [choosing, setChoosing] = useState(false);
  const ownFile = useRef<HTMLInputElement>(null);
  // The wall while it's being arranged: it reaches the shopper's picks and the cart on Done.
  const [draft, setDraft] = useState<string[] | null>(null);
  const arranging = draft !== null;
  const posters = draft ?? picks;
  const [pops, setPops] = useState<{ id: number; x: number; y: number }[]>([]);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);

  function addToCart(at?: { x: number; y: number }) {
    if (out || gaps) return;
    add(line ?? toCartProduct(product, size, price, finish ?? "poster"));
    const id = Date.now();
    const spot = at ?? { x: window.innerWidth / 2, y: window.innerHeight * 0.4 };
    setPops((p) => [...p, { id, ...spot }]);
    setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 900);
  }

  // Double-tap the art = add to cart (like a heart on Instagram).
  function onArtTap(e: React.PointerEvent) {
    if (arranging) return;
    const now = Date.now();
    const prev = lastTap.current;
    if (prev && now - prev.t < 320 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 40) {
      lastTap.current = null;
      addToCart({ x: e.clientX, y: e.clientY });
    } else {
      lastTap.current = { t: now, x: e.clientX, y: e.clientY };
    }
  }

  function finishArranging() {
    if (draft && draft.join() !== (picks ?? product.packItems).join()) setPosters(product, draft);
    setDraft(null);
  }

  const chooseOwn = (i: number) => {
    setChoosing(false);
    setSpot(i);
    ownFile.current?.click();
  };

  const emptySpot = (i: number) =>
    arranging ? setDraft((now) => now && now.map((id, n) => (n === i ? "" : id))) : pickPoster(product, i, "");

  // a puzzle poster shares its puzzle link (the game opens for whoever taps it)
  function share() {
    void shareItem(
      finish === "puzzle"
        ? puzzleShare({ slug: product.slug, name: product.name, image: product.thumbUrl ?? product.imageUrl }, undefined, puzzlePercent)
        : posterShare(product, `/sticker/${product.slug}`)
    );
  }

  const wall = isWallSetup(product);
  const actions = (
    <>
      {/* first: the row sits to the right, so the others stay put when it comes and goes */}
      {picks && (
        <WallReset product={product} price={price} className="flex flex-col items-center gap-1 text-[10px] font-bold text-snow">
          <span className="reel-glass reel-glass--warn grid size-11 place-items-center rounded-full">
            <RotateCcw className="size-5" />
          </span>
          <span className="reel-glass reel-glass--warn rounded-full px-1.5 py-px">Reset</span>
        </WallReset>
      )}
      <RailButton label="Details" onClick={() => setDetails(true)}>
        <Info className="size-5" />
      </RailButton>
      {pack ? (
        <RailButton label="Zoom" onClick={() => setZoom(true)}>
          <ZoomIn className="size-5" />
        </RailButton>
      ) : (
        sizes.length > 0 && (
          <RailButton label="Size" onClick={() => setTrueSize(true)}>
            <Ruler className="size-5" />
          </RailButton>
        )
      )}
      <RailButton label="Share" onClick={share}>
        <Share2 className="size-5" />
      </RailButton>
      <ChatRailButton />
    </>
  );

  const name = pack ? posterSetName(product.name) : poster ? product.name.replace(/\s*(—\s*)?Mini Poster\s*$/i, "") : product.name;
  return (
    <div className="relative flex h-full flex-col" style={skin.art}>
      {/* Art */}
      <div
        className={`relative grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center ${pack ? "px-1" : "px-10"} pt-[calc(4.5rem+env(safe-area-inset-top,0px))] pb-4 select-none`}
        onPointerUp={onArtTap}
      >
        {wall ? (
          <div className="flex size-full flex-col gap-1.5">
            <div className="relative min-h-0 flex-1">
            {wallView !== "wall" && (
              <div className="absolute inset-0 z-[1]">
                <WallSizeMap product={product} posters={picks} />
              </div>
            )}
            {editable && wallView === "wall" && !arranging && <WallTip />}
            <div className={`size-full ${wallView !== "wall" ? "invisible" : ""}`}>
            {/* The set as sold draws at once from the page's own posters. A shopper's own picks, and changing them, wait for the checked catalog. */}
            {picks && !checked ? <span className="block size-full animate-pulse rounded-2xl bg-panel" /> : <WallStage bare priority product={product} posters={posters} onRemove={editable ? emptySpot : undefined} onAdd={editable ? setSpot : undefined} onSwap={editable ? (a, b) => setDraft((now) => now && swapSpots(now, a, b)) : undefined} arranging={arranging} onArrange={editable ? () => setDraft(picks ?? product.packItems) : undefined} onFit={editable ? setSpot : undefined} onChoose={choosing ? chooseOwn : undefined} src={product.displayUrl ?? product.imageUrl} alt={product.name} className={out ? "opacity-50 saturate-50" : ""} />}
            </div>
            </div>
            {/* below the wall, so nothing sits on a poster or its close button */}
            <div className="relative shrink-0" onPointerUp={(e) => e.stopPropagation()}>
              {/* stays in the layout while arranging, so the wall doesn't change size under the finger */}
              <div className={`flex justify-end px-1.5 pb-1.5 ${arranging || !editable || out || wallView !== "wall" ? "invisible" : ""}`}>
                <OwnPosterButton choosing={choosing} onChange={setChoosing} glass />
              </div>
              <div className={`flex items-start justify-between gap-1 px-1.5 pb-1 ${arranging ? "invisible" : ""}`}>
                <WallViewSwitch
                  view={wallView}
                  onChange={(view) => {
                    setWallView(view);
                    setChoosing(false);
                  }}
                  glass
                />
                <div className="flex shrink-0 gap-1.5">{actions}</div>
              </div>
            </div>
          </div>
        ) : (
        // floats as one with the puzzle laid over it, so the tiles stay on the picture
        <div className={`relative isolate grid size-full grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center [container-type:size] ${pack ? "" : "animate-float"}`}>
          <img
            ref={setArtEl}
            // a set's wall stands straight and big, at the sharper size: the posters must read
            src={pack ? (product.displayUrl ?? product.imageUrl) : (product.thumbUrl ?? product.imageUrl)}
            alt={product.name}
            draggable={false}
            // the opened sticker's picture comes first; the ones either side wait
            fetchPriority={first ? "high" : "low"}
            // its box is the picture's own shape from the start (fitted like object-contain),
            // so it doesn't grow from nothing as the file arrives (layout shift)
            style={artRatio ? { width: `min(100cqw, ${100 * artRatio}cqh)`, aspectRatio: artRatio } : undefined}
            className={`max-h-full max-w-full ${artRatio && poster && !pack ? "object-cover" : "object-contain"} ${pack ? "rounded-xl shadow-[0_18px_40px_-18px_rgba(16,24,40,0.5)]" : poster ? "poster-print" : "sticker-cut"} ${puzzle && finish === "puzzle" ? "puzzle-cut-mask" : ""} ${out ? "opacity-50 saturate-50" : ""}`}
          />
          {puzzle && finish === "puzzle" && <PuzzleSplit src={product.thumbUrl ?? product.imageUrl} img={artEl} />}
          {/* only as a puzzle poster: a plain mini poster stays still */}
          {puzzle && finish === "puzzle" && <PuzzleLoop priority src={product.thumbUrl ?? product.imageUrl} img={artEl} />}
        </div>
        )}
        {/* side rail: inside the picture area, so the buy bar can never cover it */}
        {!wall && (
          <div className="absolute right-3 bottom-4 z-20 flex flex-col items-center gap-3" onPointerUp={(e) => e.stopPropagation()}>
            {actions}
          </div>
        )}
        {pops.map((p) => (
          <span key={p.id} aria-hidden className="reel-pop pointer-events-none fixed z-10" style={{ left: p.x, top: p.y }}>
            <span className="block -translate-x-1/2 -translate-y-1/2 rounded-2xl border-[3px] border-white bg-brand px-3 py-1.5 font-display text-sm font-bold text-white shadow-lg">
              +1 added
            </span>
          </span>
        ))}
      </div>

      {pack && (
        <WallPosterSheet
          product={product}
          posters={posters}
          spot={spot}
          onPick={(at, id) => (arranging ? setDraft((now) => now && now.map((old, n) => (n === at ? id : old))) : pickPoster(product, at, id))}
          onClose={() => setSpot(null)}
          fileInput={ownFile}
        />
      )}

      {/* Side rail */}


      {/* Buy bar — always on screen */}
      <div className="reel-glass-bar relative rounded-t-[28px] px-4 pt-3.5 pb-[calc(0.9rem+env(safe-area-inset-bottom,0px))]">
        {/* Over the buy bar, not in place of it, so the wall doesn't change size under the finger */}
        {arranging && (
          <div className="absolute inset-0 z-10 flex flex-col justify-center gap-2.5 rounded-t-[28px] bg-snow px-4 pb-[env(safe-area-inset-bottom,0px)] text-white">
            <div className="text-center">
              <p className="font-display text-base leading-tight font-bold">Rearrange your wall</p>
              <p className="text-xs leading-tight text-white/70">Drag a poster onto another to swap them</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setDraft(null)} className="h-11 flex-1 rounded-full border border-white/40 text-sm font-bold text-white">
                Cancel
              </button>
              <button type="button" onClick={finishArranging} className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-white text-sm font-bold text-snow">
                <Check className="size-4" strokeWidth={3} /> Done
              </button>
            </div>
          </div>
        )}
        {puzzle && <PuzzleStrip src={product.thumbUrl ?? product.imageUrl} onPlay={() => launchPuzzle({ ...launchOf(product), size: finish === "puzzle" ? size : null })} />}
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            {poster && (
              <p className="text-[10px] font-bold tracking-wider text-brand uppercase">
                {pack ? `Poster pack · ${product.packItems.length} posters` : finish === "puzzle" ? "Puzzle poster · 9 cards" : "Mini poster"}
              </p>
            )}
            <h2 className="line-clamp-2 font-display text-lg leading-tight font-bold">{name}</h2>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-display text-xl leading-none font-bold text-gold">{formatINR(price)}</p>
            {compareAtPrice !== null && compareAtPrice > price && (
              <p className="mt-1 text-[11px] text-fog">
                <span className="line-through">{formatINR(compareAtPrice)}</span>
                {off !== null && <span className="ml-1 font-bold text-mint">{off}% off</span>}
              </p>
            )}
            <p className="mt-0.5 text-[10px] text-fog">{settings.business.gstRate > 0 ? "+ GST + shipping" : "+ shipping"}</p>
          </div>
        </div>
        {/* finish and size share one compact row */}
        {((poster && !pack) || sizes.length > 1) && (
          <div className="mt-2.5 flex gap-2">
            {poster && !pack && !puzzleCard && <FinishPicker compact />}
            {sizes.length > 1 && (
              <div role="radiogroup" aria-label="Size" className="flex min-w-0 flex-1 rounded-xl bg-white/60 p-0.5 ring-1 ring-line">
                {sizes.map((s) => {
                  const on = s.inches === size;
                  return (
                    <button
                      key={s.inches}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setSize(s.inches)}
                      className={`flex h-9 min-w-0 flex-1 items-center justify-center gap-1 rounded-[10px] px-1 whitespace-nowrap transition-colors ${
                        on ? "bg-white text-brand shadow-sm ring-1 ring-brand/40" : "text-snow"
                      }`}
                    >
                      {/* the price sits by the name above, so the chip stays short enough for one row */}
                      <span className="font-display text-[13px] font-bold">
                        {finish === "puzzle" ? puzzleChipLabel(product, s.inches) : sizeChipLabel(product, s.inches)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        <div className="mt-3 flex gap-2">
          {inCart ? (
            <>
              {!settings.loaded ? (
                // the real minimum order is still loading
                <span className="h-12 min-w-0 flex-1 animate-pulse rounded-2xl bg-panel ring-1 ring-line" />
              ) : shortBy > 0 ? (
                // below the minimum: it fills up towards the minimum and opens the cart,
                // where the shopper can add one more poster in a tap
                <button
                  type="button"
                  onClick={openCart}
                  className="relative flex h-12 min-w-0 flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl bg-brand/[0.06] px-2 ring-1 ring-brand/20"
                >
                  <span
                    aria-hidden
                    className="pie-gradient absolute inset-y-0 left-0 opacity-25 transition-[width] duration-500"
                    style={{ width: `${Math.min((subtotal / Math.max(settings.minOrder, 1)) * 100, 100)}%` }}
                  />
                  <span className="relative text-[13px] leading-tight font-bold whitespace-nowrap text-snow">
                    Add {formatINR(shortBy)} more
                  </span>
                  <span className="relative text-[11px] leading-tight font-semibold whitespace-nowrap text-fog">
                    to checkout
                  </span>
                </button>
              ) : (
                <PageLink
                  href="/checkout"
                  className="peel-btn peel-btn--brand flex h-12 min-w-0 flex-1 items-center justify-center gap-1 rounded-2xl px-2 text-sm font-bold whitespace-nowrap"
                >
                  Checkout
                  {/* narrow phones: just "Checkout", so it never gets cut */}
                  <span className="max-[359px]:hidden">{" · "}{formatINR(subtotal)}</span>
                  <ArrowRight className="size-4 shrink-0 max-[359px]:hidden" />
                </PageLink>
              )}
              {/* quantity on the right, Add more / Checkout in the middle */}
              <CartStepper item={inCart} size="lg" sticker className="h-12 shrink-0" />
            </>
          ) : (
            <button
              type="button"
              disabled={out || gaps > 0}
              onClick={() => addToCart()}
              className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl text-base font-bold ${
                out || gaps ? "cursor-not-allowed bg-panel text-fog" : "peel-btn"
              }`}
            >
              {out ? (
                "Out of stock"
              ) : gaps ? (
                `Fill ${gaps} empty ${gaps === 1 ? "spot" : "spots"}`
              ) : (
                <>
                  <ShoppingBag className="peel-icon size-5" /> Add to cart · {formatINR(price)}
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <LabelModal open={details} onClose={() => setDetails(false)} labelledBy={`reel-details-${product.id}`} placement="bottom" className="max-w-md p-5">
        <h3 id={`reel-details-${product.id}`} className="font-display text-lg font-bold">{name}</h3>
        {product.description && <p className="mt-2 text-sm leading-relaxed text-fog">{product.description}</p>}
        <ul className="mt-3 space-y-1.5 text-sm">
          {pack ? (
            <>
              <li>{product.packItems.length} mini posters ({packSizeSummary(packPosterSizes(product))}) on {POSTER_PAPER}, not stickers.</li>
              <li>{POSTER_ADHESIVE[0].toUpperCase() + POSTER_ADHESIVE.slice(1)} included — lay them out on your wall like the picture.</li>
            </>
          ) : paper ? (
            <>
              <li>A wall poster on {POSTER_PAPER}.</li>
              <li>{POSTER_ADHESIVE[0].toUpperCase() + POSTER_ADHESIVE.slice(1)} included for your wall, door or cupboard.</li>
            </>
          ) : (
            <>
              <li>Die-cut vinyl, peel and stick — size is the longest side.</li>
              <li>Goes on a car, bike, helmet, laptop, water bottle or phone case.</li>
            </>
          )}
          <li className="flex items-center gap-1.5">
            <Truck className="size-4 text-mint" /> Dispatched in 2–4 days, delivered in 3–5 days across India.
          </li>
        </ul>
        <button type="button" onClick={onPageView} className="mt-4 inline-block text-sm font-semibold text-brand">
          See the full page →
        </button>
      </LabelModal>

      {pack && <ImageZoom open={zoom} onClose={() => setZoom(false)} src={product.zoomUrl ?? product.displayUrl ?? product.imageUrl} title={product.name} ratio={product.aspectRatio ?? undefined} />}
      {trueSize && !pack && (
        <TrueSizePreview
          open
          onClose={() => setTrueSize(false)}
          name={product.name}
          // the watermarked zoom picture, but a puzzle stays clean
          imageUrl={(finish === "puzzle" ? null : product.zoomUrl) ?? product.displayUrl ?? product.imageUrl}
          aspectRatio={product.aspectRatio}
          sizes={finish === "puzzle" ? sizes.map((s) => ({ ...s, inches: puzzleBuildInches(s.inches) })) : sizes}
          size={finish === "puzzle" && size !== null ? puzzleBuildInches(size) : size}
          onSizeChange={(inches) => setSize(finish === "puzzle" ? inches / 3 : inches)}
        />
      )}
    </div>
  );
}

/** Help chat from the swipe view (the floating bubble sits under it). Red count = unread replies. */
function ChatRailButton() {
  const { threads, unread, seen } = useContactThreads();
  const newest = threads.find((t) => t.lastFrom === "admin" && t.updatedAt > (seen[t.id] ?? ""));
  return (
    <RailButton label="Chat" onClick={() => (newest ? openHelp(newest.id) : openWhatsApp())}>
      <span className="chat-gradient relative grid size-10 place-items-center rounded-full text-white">
        <ChatFace className="size-[22px]" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {unread}
          </span>
        )}
      </span>
    </RailButton>
  );
}

function RailButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex flex-col items-center gap-1 text-[10px] font-bold text-snow">
      <span className="reel-glass grid size-11 place-items-center rounded-full">{children}</span>
      <span className="reel-glass rounded-full px-1.5 py-px">{label}</span>
    </button>
  );
}
