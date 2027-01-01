"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import LabelModal from "./label-modal";
import PageLink from "./page-link";
import s from "./new-year-popup.module.css";

// Happy New Year pop-up on the home page, up to and including 10 January 2027
// (India time). Each digit is slapped on like a sticker, then the 6 of 2026
// peels off and a 7 takes its place. Once closed it never comes back on that
// device. Safe to delete this file, its .module.css and its two mentions
// (lazy-chrome.tsx, app/page.tsx) after that date.

const KEY = "stickypie.newyear.2027";
const ENDS = Date.parse("2027-01-11T00:00:00+05:30");
/** The shop is seen first, then the pop-up lands. */
const DELAY_MS = 1200;
/** Anything already open over the home page: wait for it to go. */
const BUSY = '.swipe-view-root, [aria-label^="Puzzle:"], [role="dialog"], [role="alertdialog"]';

function seen(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return true; // can't remember a close, so don't nag on every visit
  }
}

function markSeen() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // still closes for this visit
  }
}

export default function NewYearPopup() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // ?newyear shows it regardless (to check it)
    const forced = new URLSearchParams(location.search).has("newyear");
    const due = () => forced || (Date.now() < ENDS && !seen());
    if (!due()) return;
    let t = 0;
    const tryOpen = () => {
      if (!due()) return; // closed in another tab meanwhile
      // the swipe view moves the address to a poster while the home page stays
      if (location.pathname !== "/" || document.hidden || document.querySelector(BUSY)) t = window.setTimeout(tryOpen, 1500);
      else setOpen(true);
    };
    t = window.setTimeout(tryOpen, DELAY_MS);
    return () => window.clearTimeout(t);
  }, []);

  // Back from the posters page can restore this page as it was left, pop-up and all
  useEffect(() => {
    if (!open) return;
    const onShow = (e: PageTransitionEvent) => e.persisted && seen() && setOpen(false);
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [open]);

  function close() {
    markSeen();
    setOpen(false);
  }

  return (
    <LabelModal open={open} onClose={close} labelledBy="new-year-title" className="max-w-[21rem] sm:max-w-sm">
      <div className={s.scene} aria-hidden>
        <div className={s.rays} />
        <Sticker className={s.balloon} delay={1.15}>
          <path d="M50 74q-7 9 0 15t0 11" fill="none" stroke="#64708a" strokeWidth="2.5" />
          <path d="M44 76h12l-6-9z" fill="#be185d" />
          <ellipse cx="50" cy="40" rx="26" ry="32" fill="#ec4899" />
          <ellipse cx="41" cy="27" rx="6" ry="9" fill="#fff" opacity=".55" transform="rotate(25 41 27)" />
        </Sticker>
        <Sticker className={s.star} delay={1.3}>
          <path d="M50 10l12 26 28 3-21 19 6 28-25-14-25 14 6-28-21-19 28-3z" fill="#facc15" />
          <circle cx="42" cy="48" r="3.5" fill="#15161e" />
          <circle cx="58" cy="48" r="3.5" fill="#15161e" />
          <path d="M42 57q8 9 16 0" fill="none" stroke="#15161e" strokeWidth="3" strokeLinecap="round" />
        </Sticker>
        <Sticker className={s.popper} delay={1.45}>
          <path d="M14 88l20-50 30 30z" fill="#f59e0b" />
          <path d="M24 63l15 15M31 46l25 25" stroke="#ea580c" strokeWidth="6" />
          <ellipse cx="49" cy="53" rx="8" ry="21" transform="rotate(-45 49 53)" fill="#7c2d12" />
          <path d="M54 44q2-14 14-16t10-14M60 50q12-8 18 0t12-2" fill="none" stroke="#2563eb" strokeWidth="5" strokeLinecap="round" />
          <circle cx="50" cy="20" r="5" fill="#ec4899" />
          <circle cx="82" cy="66" r="5" fill="#0b9e6b" />
          <circle cx="90" cy="28" r="4" fill="#facc15" />
        </Sticker>
        <Sticker className={s.smiley} delay={1.6}>
          <circle cx="50" cy="52" r="33" fill="#fbbf24" />
          <path d="M20 42h60l-4 14q-10 9-22 0l-4-7-4 7q-12 9-22 0z" fill="#15161e" />
          <path d="M37 69q13 12 26 0" fill="none" stroke="#15161e" strokeWidth="4" strokeLinecap="round" />
        </Sticker>

        <div className={s.year}>
          <Digit n="2" color="#ea580c" tilt={-7} delay={0.5} />
          <Digit n="0" color="#2563eb" tilt={5} delay={0.65} />
          <Digit n="2" color="#0b9e6b" tilt={-4} delay={0.8} />
          <span className={s.last}>
            <Digit n="7" color="#db2777" tilt={7} delay={2.6} />
            <span className={s.old}>
              <DigitArt n="6" color="#64708a" />
            </span>
          </span>
        </div>

        <div className={s.burst}>
          {BITS.map((b, i) => (
            <i key={i} style={{ "--x": `${b.x}px`, "--y": `${b.y}px`, "--r": `${b.r}deg`, background: b.color } as React.CSSProperties} />
          ))}
        </div>
      </div>

      <div className="px-5 pt-4 pb-5 text-center">
        <h2 id="new-year-title" className="font-display text-[1.7rem] leading-tight font-bold">
          Happy New Year!
        </h2>
        <p className="mt-1 text-sm text-fog">Thank you for sticking with us. Wishing you a bright and colourful 2027.</p>
        <PageLink
          href="/new-year-posters"
          onClick={markSeen}
          className="peel-btn mt-4 inline-flex h-11 w-full items-center justify-center rounded-full px-5 text-sm font-bold"
        >
          See New Year posters
        </PageLink>
      </div>

      <button
        type="button"
        onClick={close}
        aria-label="Close"
        className="absolute top-2 right-2 z-10 grid size-10 place-items-center rounded-full bg-white text-snow shadow-md"
      >
        <X className="size-5" />
      </button>
    </LabelModal>
  );
}

/** A small drawn sticker: its shape again underneath in thick white is the die-cut edge. */
function Sticker({ className, delay, children }: { className: string; delay: number; children: React.ReactNode }) {
  return (
    <span className={`${s.sticker} ${className}`} style={{ animationDelay: `${delay}s` }}>
      <svg viewBox="0 0 100 104" style={{ animationDelay: `${-delay * 2}s` }}>
        <g className={s.edge}>{children}</g>
        {children}
      </svg>
    </span>
  );
}

function Digit({ n, color, tilt, delay }: { n: string; color: string; tilt: number; delay: number }) {
  return (
    <span className={s.digit} style={{ rotate: `${tilt}deg`, animationDelay: `${delay}s` }}>
      <DigitArt n={n} color={color} />
    </span>
  );
}

function DigitArt({ n, color }: { n: string; color: string }) {
  return (
    <svg viewBox="0 0 76 104">
      <text x="38" y="86" textAnchor="middle" fill={color} className={s.digitText}>
        {n}
      </text>
    </svg>
  );
}

const COLORS = ["#ffffff", "#facc15", "#ec4899", "#2563eb", "#0b9e6b"];
/** Paper bits flying out as the 7 lands (fixed, so every render matches). */
const BITS = Array.from({ length: 20 }, (_, i) => {
  const angle = (i / 20) * Math.PI * 2;
  const far = 90 + ((i * 37) % 70);
  return { x: Math.round(Math.cos(angle) * far), y: Math.round(Math.sin(angle) * far * 0.8), r: 180 + ((i * 97) % 360), color: COLORS[i % COLORS.length] };
});
