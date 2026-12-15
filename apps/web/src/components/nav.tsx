"use client";

import Link from "@/components/page-link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, Search, ShoppingBag, UserRound } from "lucide-react";
import { openHelp, useContactThreads } from "@/lib/contact-live";
import { useShopper } from "@/lib/shopper-auth";
import { useCart } from "./cart-context";
import dynamic from "next/dynamic";
import CustomMenu from "./custom-menu";
import NavMenu from "./nav-menu";
import BackButton from "./back-button";
import { useFeatures } from "@/lib/live-catalog";
import type { SurfaceRules } from "@/lib/surface-match";

// its own small file, loaded after the page is up (closed until the shopper searches)
const SearchSpotlight = dynamic(() => import("./search-spotlight"), { ssr: false });

// Pages with a Back button in the header, and where it goes on a direct visit.
const BACK_PAGES: Record<string, string> = {
  "/custom-stickers": "/",
  "/custom-stickers/design": "/custom-stickers",
  "/avatar-stickers": "/",
  "/photo-puzzle": "/puzzle-posters",
  "/name-stickers": "/custom-stickers",
  "/qr-code-stickers": "/custom-stickers",
  "/checkout": "/stickers",
};

/** .peel-gentle's length, and the rest before the next peel. */
const LOGO_PEEL_MS = 3150;
const LOGO_REST_MS = 3850;

/** posterSurfaces: the poster pages' rules and names, worked out by the layout on the
 *  server, so their long page text (surfaces.ts) stays out of the browser. */
export default function Nav({ posterSurfaces }: { posterSurfaces: SurfaceRules[] }) {
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const { count, openCart } = useCart();
  const shopper = useShopper();
  const pathname = usePathname();
  // Custom makers and checkout: a Back button (to wherever the shopper came from) in
  // place of the logo on phones only; bigger screens keep the logo.
  const backTo = BACK_PAGES[pathname];
  const backPage = Boolean(backTo);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // The logo's corner peels every 7 s (see .peel-gentle). Only while it peels:
  // a CSS loop would keep redrawing the page through the rest as well.
  const logoPeel = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = logoPeel.current;
    if (!el) return;
    let timer = 0;
    const peel = () => {
      el.classList.add("peel-run");
      timer = window.setTimeout(() => {
        el.classList.remove("peel-run");
        timer = window.setTimeout(peel, LOGO_REST_MS);
      }, LOGO_PEEL_MS);
    };
    timer = window.setTimeout(peel, LOGO_REST_MS);
    return () => window.clearTimeout(timer);
  }, []);

  // ⌘K / Ctrl K, or "/" outside a text field, opens search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest(
        "input, textarea, select, [contenteditable]",
      );
      if (
        (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) ||
        (e.key === "/" && !typing)
      ) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    // the phone tab bar's menu asks for search with this event
    const onAsk = () => setSearchOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("stickypie:search", onAsk);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("stickypie:search", onAsk);
    };
  }, []);

  const features = useFeatures();
  const postersActive = pathname.startsWith("/stickers/poster-packs") || posterSurfaces.some((s) => pathname === `/${s.slug}`);
  const navLink = (href: string, label: string, hideOnMobile = false) => {
    const walls = pathname.startsWith("/stickers/poster-packs");
    const active = href === "/" ? pathname === "/" : href === "/stickers" ? pathname.startsWith(href) && !walls : pathname.startsWith(href);
    return (
      <Link
        href={href}
        className={`shrink-0 rounded-full px-2.5 py-1.5 text-sm font-medium whitespace-nowrap transition-all lg:px-4 ${
          active
            ? "bg-snow/[0.07] text-snow shadow-[inset_0_0_0_1px_rgba(16,24,40,0.06)]"
            : "text-fog hover:bg-snow/5 hover:text-snow"
        } ${hideOnMobile ? "hidden md:block" : ""}`}
      >
        {label}
      </Link>
    );
  };

  return (
    <>
      <header
        className={`shift-with-cart fixed inset-x-0 top-0 z-40 transition-all duration-300 ${
          scrolled
            ? "border-b border-line/80 bg-ink/95"
            : "bg-gradient-to-b from-white via-white/70 to-transparent"
        }`}
      >
        <div className="flex h-[60px] w-full items-center gap-2 px-3 sm:h-[72px] sm:gap-3 sm:px-8 lg:gap-6 lg:px-12">
          {backTo && (
            <span className="sm:hidden">
              <BackButton fallback={backTo} />
            </span>
          )}
          <Link
            href="/"
            aria-label="StickyPie home"
            className={`shrink-0 items-center ${backPage ? "hidden sm:flex" : "flex"}`}
          >
            <span className="relative block aspect-[960/323] h-[50px] drop-shadow-[0_1px_2px_rgba(21,22,30,0.2)] sm:h-[60px]">
              <img
                src="/icons/logo-wide-base-480.webp"
                alt=""
                width={960}
                height={323}
                className="block size-full"
              />
              <span ref={logoPeel} aria-hidden className="peel peel-gentle peel-logo">
                <span className="peel-face">
                  <img
                    src="/icons/logo-mark-140.webp"
                    alt=""
                    width={270}
                    height={267}
                    className="size-full"
                  />
                </span>
                <span className="peel-flap-wrap">
                  <span className="peel-flap block" />
                </span>
              </span>
            </span>
          </Link>

          {/* phones: these live in the bottom tab bar instead */}
          <nav className="hidden items-center gap-1 sm:flex">
            {navLink("/", "Home", true)}
            {/* each with a drop-down of its categories */}
            <NavMenu kind="posters" href="/stickers/poster-packs" label="Wall posters" active={postersActive} posterSurfaces={posterSurfaces} />
            <NavMenu kind="stickers" href="/stickers" label="Stickers" active={pathname.startsWith("/stickers") && !postersActive} posterSurfaces={posterSurfaces} />
            {/* your design, QR code and name & text in one drop-down */}
            {features.customStickers && <CustomMenu />}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              aria-label="Search stickers"
              onClick={() => setSearchOpen(true)}
              className="group/search flex h-9 items-center gap-2 rounded-full text-fog transition-colors hover:text-snow sm:h-10 lg:w-44 lg:border lg:border-line lg:bg-ink2/60 lg:pr-2 lg:pl-3 lg:backdrop-blur-md lg:hover:border-fog/40 xl:w-56"
            >
              <span className="grid size-9 place-items-center rounded-full group-hover/search:bg-snow/5 lg:size-auto lg:group-hover/search:bg-transparent">
                <Search className="size-[18px]" />
              </span>
              <span className="hidden flex-1 text-left text-sm whitespace-nowrap lg:block">
                Search stickers…
              </span>
              <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 text-[10px] font-semibold xl:block">
                ⌘K
              </kbd>
            </button>

            <MessagesBell />

            {shopper.enabled && (
              <Link
                href="/account"
                aria-label={shopper.email ? "My orders" : "Sign in"}
                title={
                  shopper.email ? `My orders (${shopper.email})` : "Sign in"
                }
                className={`grid size-9 place-items-center rounded-full transition-colors sm:size-10 ${
                  shopper.email
                    ? "bg-brand/10 text-brand hover:bg-brand/15"
                    : "text-fog hover:bg-snow/5 hover:text-snow"
                }`}
              >
                <UserRound className="size-[18px]" />
              </Link>
            )}

            <button
              type="button"
              aria-label="Open cart"
              onClick={openCart}
              className={`relative flex h-9 items-center gap-2 rounded-full px-2.5 transition-all sm:h-10 sm:px-4 ${
                count > 0
                  ? "pie-gradient text-white shadow-lg shadow-brand/30 hover:brightness-110 active:scale-95"
                  : "border border-line bg-ink2/60 backdrop-blur-md hover:border-fog/40 hover:bg-panel"
              }`}
            >
              <ShoppingBag
                className={`size-[18px] ${count > 0 ? "text-white" : "text-snow"}`}
              />
              <span className="hidden text-sm font-semibold md:block">
                Cart
              </span>
              {count > 0 && (
                <span
                  key={count}
                  className="absolute -top-1.5 -right-1.5 grid min-w-[19px] animate-pop place-items-center rounded-full bg-snow px-1 text-[10px] leading-[19px] font-bold text-white shadow-md"
                >
                  {count}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>
      {/* outside the header: its blur would otherwise trap the fixed pop-up */}
      <SearchSpotlight open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}

/**
 * Bell for shoppers who have written to us: red count of replies they haven't
 * read (live); opens the help bubble. Hidden for everyone else.
 */
function MessagesBell() {
  const { threads, unread, seen } = useContactThreads();
  if (!threads.length) return null;
  const newest = threads.find((t) => t.lastFrom === "admin" && t.updatedAt > (seen[t.id] ?? ""));
  return (
    <button
      type="button"
      onClick={() => openHelp(newest?.id)}
      aria-label={unread ? `${unread} new repl${unread === 1 ? "y" : "ies"} from StickyPie` : "Your messages"}
      title={unread ? "New reply from StickyPie" : "Your messages"}
      className="relative grid size-9 place-items-center rounded-full text-fog transition-colors hover:bg-snow/5 hover:text-snow sm:size-10"
    >
      <Bell className="size-[18px]" />
      {unread > 0 && (
        <span className="absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
          {unread}
        </span>
      )}
    </button>
  );
}
