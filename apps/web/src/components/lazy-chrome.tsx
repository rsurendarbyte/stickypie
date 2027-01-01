"use client";

// The site-wide pieces that show nothing until they're needed (the cart drawer,
// share sheet, install card, desktop cursor trail). They load in their own small
// files after the page is up, so their code isn't in the JavaScript every page
// downloads and runs before it can draw its cards.
import dynamic from "next/dynamic";

export const CartDrawer = dynamic(() => import("./cart-drawer"), { ssr: false });
export const ShareSheet = dynamic(() => import("./share-sheet"), { ssr: false });
export const InstallApp = dynamic(() => import("./install-app"), { ssr: false });
export const CursorTrail = dynamic(() => import("./cursor-trail"), { ssr: false });
/** Home page only, until 10 January 2027. */
export const NewYearPopup = dynamic(() => import("./new-year-popup"), { ssr: false });
