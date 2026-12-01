// Google Ads tag (gtag.js): tells Google Ads which ad clicks become paid
// orders, so its campaigns can bid for sales instead of cheap clicks.
//
// Off unless NEXT_PUBLIC_GOOGLE_ADS_ID is set — like the Meta pixel it's only
// set in the production env file, so dev and local builds never send events.
// Same no-tracking pages as the Meta pixel (print jobs, password reset, guest
// order keys, feedback keys, sign-in tokens).

import { NO_PIXEL_PARAMS, NO_PIXEL_PATHS } from "@/lib/meta-pixel";

export const GOOGLE_ADS_ID = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID ?? "";
/** The "Purchase" conversion action's label (the part after the / in send_to). */
const PURCHASE_LABEL = process.env.NEXT_PUBLIC_GOOGLE_ADS_PURCHASE_LABEL ?? "";

/**
 * Google's standard loader. The gtag queue starts at once, but the ~100 KB
 * script only downloads after 3.5 s, or at the first tap, scroll or key, or as
 * the tab is hidden (same as the Meta pixel), so it never slows the first paint.
 * page_location is the address the visitor landed on, read now: an ad click's
 * ?gclid= must reach Google even if the shopper has moved on in the app by the
 * time the script arrives.
 */
export const GOOGLE_TAG_SCRIPT = GOOGLE_ADS_ID
  ? `if(!new RegExp(${JSON.stringify(NO_PIXEL_PATHS)}).test(location.pathname)&&!new RegExp(${JSON.stringify(NO_PIXEL_PARAMS)}).test(location.search+location.hash))(function(w,d){w.dataLayer=w.dataLayer||[];w.gtag=function(){w.dataLayer.push(arguments)};gtag('js',new Date());gtag('config',${JSON.stringify(
      GOOGLE_ADS_ID
    )},{page_location:location.href});var t;var go=function(){if(t)return;t=d.createElement('script');t.async=!0;t.src='https://www.googletagmanager.com/gtag/js?id='+${JSON.stringify(
      GOOGLE_ADS_ID
    )};d.head.appendChild(t)};setTimeout(go,3500);["pointerdown","keydown","scroll","touchstart"].forEach(function(x){w.addEventListener(x,go,{once:!0,passive:!0})});d.addEventListener("visibilitychange",function(){if(d.visibilityState==="hidden")go()})})(window,document);`
  : "";

type Gtag = (command: "event", event: string, params?: Record<string, unknown>) => void;

/**
 * Purchase conversion, once per order in this browser (the order page can be
 * reopened or refreshed). transaction_id also lets Google drop a duplicate.
 */
export function trackGooglePurchase(orderId: string, value: number) {
  if (!GOOGLE_ADS_ID || !PURCHASE_LABEL || typeof window === "undefined") return;
  const gtag = (window as unknown as { gtag?: Gtag }).gtag;
  if (!gtag) return; // a no-tracking page: the tag never started
  const storeKey = `stickypie.gads.purchase.${orderId}`;
  try {
    if (localStorage.getItem(storeKey)) return;
    localStorage.setItem(storeKey, "1");
  } catch {
    // storage blocked: send it anyway (transaction_id stops a double count)
  }
  try {
    gtag("event", "conversion", {
      send_to: `${GOOGLE_ADS_ID}/${PURCHASE_LABEL}`,
      value,
      currency: "INR",
      transaction_id: orderId,
    });
  } catch {
    // ad tracking must never break the shop
  }
}
