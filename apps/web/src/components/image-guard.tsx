"use client";

import { useEffect } from "react";

/**
 * Everywhere in the shop: no right-click "Save image as…" and no dragging a
 * picture out to the desktop. Phones' long-press "Save / Download image" menu
 * is off in CSS (img, globals.css); Android also sends "contextmenu", which
 * this stops. Links still open on tap/click and Ctrl/⌘-click. Screenshots
 * can't be stopped — what keeps the art safe is that the shop only ever gets
 * the smaller pictures (the print files are private).
 * The sticker page also counts tries (watchImageSaves in lib/live-catalog.ts).
 */
export default function ImageGuard() {
  useEffect(() => {
    const isPicture = (t: EventTarget | null) =>
      t instanceof HTMLImageElement || (t instanceof Element && t.tagName === "image") || t instanceof HTMLCanvasElement;
    const stop = (e: Event) => {
      if (isPicture(e.target)) e.preventDefault();
    };
    document.addEventListener("contextmenu", stop, true);
    document.addEventListener("dragstart", stop, true);
    return () => {
      document.removeEventListener("contextmenu", stop, true);
      document.removeEventListener("dragstart", stop, true);
    };
  }, []);
  return null;
}
