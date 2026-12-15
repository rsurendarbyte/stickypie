// First visit only: the catalogue requests start from the page's <head>, while
// the app's JavaScript is still downloading, instead of after it has run. On a
// slow phone that is a second or more sooner for every card on the page.
// A browser that has the settings row saved (any earlier visit) has the catalogue
// in IndexedDB too and asks for nothing here: live-catalog.ts decides as before.
// The requests are the exact paths live-catalog.ts asks for; it takes each one
// (once) from window.__catalogEarly, or asks itself if it isn't there.

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Saved settings row (live-catalog.ts META_KEY). */
export const EARLY_META_KEY = "store-settings:v1";

export const EARLY_PATHS = [
  "store_settings?select=*&id=eq.1",
  "categories?select=*&order=sort.asc,name.asc",
  "products?select=*&is_active=eq.true&order=created_at.desc",
  "product_reviews_public?select=*&order=created_at.desc&limit=1000",
];

export const CATALOG_EARLY_SCRIPT =
  SUPABASE_URL && ANON_KEY
    ? `try{if(!localStorage.getItem(${JSON.stringify(EARLY_META_KEY)})){var e=window.__catalogEarly={},h={apikey:${JSON.stringify(ANON_KEY)},Authorization:${JSON.stringify(`Bearer ${ANON_KEY}`)}};${JSON.stringify(EARLY_PATHS)}.forEach(function(p){var q=fetch(${JSON.stringify(`${SUPABASE_URL}/rest/v1/`)}+p,{headers:h,cache:"no-store"}).then(function(r){if(!r.ok)throw new Error("Supabase REST error "+r.status);return r.json()});q.catch(function(){});e[p]=q})}}catch(x){}`
    : "";
