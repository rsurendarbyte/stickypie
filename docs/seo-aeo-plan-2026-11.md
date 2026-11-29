# Getting StickyPie found on Google and in AI answers

Checked 29 Nov 2026, from India (google.com, gl=in) and on the live site.

## Why "sticker" (and "poster") doesn't show StickyPie

1. **Google hasn't indexed a single page yet.** `site:stickypie.in` returns **0 results** on Google and on Bing. The domain was registered on **20 Oct 2026**, so it is about 40 days old. A shop can't rank for any search until its pages are in the index.
2. **It isn't a technical block.** Google's own Rich Results Test crawled `/wall-posters` without trouble and found valid breadcrumb and carousel data. robots.txt lets every search and AI crawler in, the sitemap has 645 URLs, and pages render on the server with titles, canonicals, Product JSON-LD and FAQ data. Googlebot, GPTBot, ClaudeBot, PerplexityBot, Bingbot and CCBot all get a 200.
3. **Google has noticed the site.** Searching "stickypie" brings up an AI Overview that describes "an online store in India selling stickers and wall posters" and cites stickypie.in. It also cites stickypie.in for "ai avatar stickers from photo india". The normal blue-link results are still missing because the pages aren't indexed.
4. **"sticker" and "poster" are huge head terms.** These sites rank today:
   - **sticker**: stickitup.xyz, Pinterest, dotbadges, Wikipedia, Amazon, Flaticon, kraftixdigital, Vistaprint
   - **poster**: posterized.in, Wikipedia, Canva, posterculture.in, Pinterest, Adobe, everanta, Unsplash
   - **stickers online india**: stickitup, stickerme, dotbadges, kraftix, quapri, stickersindia, inkmonk, juststickers
   - **laptop stickers india**: dotbadges, printo, deltatac, stickitup, Amazon, wrapcart, printposters, Flipkart
   - **die-cut vinyl stickers india**: stickergenie, Etsy, offineeds, labelwala, Amazon, adonprint
   - **wall posters online india**: posterized, everanta, dessineart, Meesho, postfy, Amazon, posterdistrict, printposters, tallengestore
   - **2027 wall calendar india**: Amazon, Flipkart, markson, theartloom
   - **mini wall poster set india**: almost all Amazon, plus one Flipkart result

   Most of these sites have years of history and thousands of links pointing at them. Expect a new shop to rank for a bare "sticker" or "poster" only after many months of links, reviews and sales, if at all. Long-tail searches come first (below).
5. **The brand name is crowded.** Searches for "stickypie" or "stickypie.in" show **Stickypy** (an Instagram sticker brand), StickiePickie and StickyPy software. stickypie.in also has no link to its own Instagram or other profiles, so Google can't connect the shop with its social accounts.

## Fixed locally (tested; not committed or deployed)

| Change | File |
|---|---|
| Home title is now "Stickers & Wall Posters Online in India \| StickyPie". It used to lead with "AI Stickers", the smallest product line. | `apps/web/src/app/page.tsx` |
| `<html lang="en-IN">` instead of `en`, so search engines see Indian English | `apps/web/src/app/layout.tsx` |
| Instagram (@stickypie.in) and YouTube (@stickypiepost) are in `SOCIAL_LINKS`: they go into the store JSON-LD as `sameAs` and show as links in the footer. | `apps/web/src/lib/site.ts`, `apps/web/src/lib/seo.ts`, `apps/web/src/components/footer.tsx` |
| llms.txt said "1 wall posters and sets" and now says "1 wall poster" | `apps/web/src/app/llms.txt/route.ts` |

Tested: `tsc` passes, and the local home page serves the new title and `lang="en-IN"` with no server errors. `storeStructuredData` adds `sameAs` only when a profile is filled in.

## The plan, most important first

### A. Your steps this week (accounts only you can open)

1. **Google Search Console** (the site is verified with the `google9d51875f5ce68f01.html` file, added 22 Oct):
   - Sitemaps: submit `https://stickypie.in/sitemap.xml` if it isn't listed, and check it says "Success" with about 645 URLs.
   - Pages report: look for **"Discovered – currently not indexed"** or **"Crawled – currently not indexed"**. Both are normal for a site this new. Send me a screenshot if something else shows up, such as "Blocked", "Duplicate" or "Soft 404".
   - URL Inspection → **Request indexing**, one at a time, for: `/`, `/wall-posters`, `/stickers`, `/calendar-2027`, `/car-posters`, `/car-stickers`, `/laptop-stickers`, `/avatar-stickers`, `/puzzle-posters` and `/tamil-cinema-posters`. There's a daily limit of about 10 a day, so do the rest over the next few days.
2. **Bing Webmaster Tools**: sign in and use "Import from Google Search Console" (takes one click). Bing's index feeds **ChatGPT search and Copilot**, so this is the biggest single step for AI answers. The site already pings IndexNow on every prod deploy, but Bing still shows 0 pages, so it needs the site added in Bing Webmaster Tools.
3. **Google Merchant Center** (already under review): free listings put products in the **Shopping tab and the product cards** that show up for "sticker" and "poster" searches. That's the fastest way to appear for those big words without ranking in the normal results. Finish the review, then check the "Products" diagnostics page.
4. **Instagram**: put `https://stickypie.in` in the bio, and use "StickyPie" (not "Stickypy") in the name field. The link is already in the site code (footer and structured data).
5. **Google Business Profile**: only if you have a real address or pickup point you're happy to list (it can be a service-area business with the address hidden). If not, skip it; Merchant Center covers shopping searches.

### B. Off-site, the next 1–3 months (this is what moves rankings)

- **Pinterest business account.** Pinterest already ranks on page 1 for "poster", "sticker", "ramayana wall posters" and "tamil cinema posters for room". Pin each wall set and calendar with its stickypie.in link. Pinterest also sends real visits to poster shops.
- **Marketplace listings** on Amazon.in, Flipkart and Meesho, under the StickyPie brand name. They own most poster and calendar searches, and branded listings there also make Google trust the "StickyPie" name.
- **Reviews.** Ask every buyer for a review: Google Customer Reviews (opt-in through Merchant Center), plus reviews shown on the site. Once there are real reviews, the product JSON-LD can add star ratings (planned already; see product-jsonld).
- **Links from real Indian sites:** gifting and room-décor blogs ("hostel room decor ideas", "gifts for car lovers"), car and bike clubs and forums, school and teacher groups (for maths posters and calendars), and Instagram creators who post their walls with a link. A handful of real links beats hundreds of directory links. Don't buy links.
- **YouTube Shorts and Instagram Reels** with "stickypie.in" spoken and on screen. People who search the brand after a reel teach Google that "StickyPie" means this shop.

### C. Searches StickyPie can realistically win first

Product-specific, India-specific searches where results are thin, or where StickyPie has something others don't:

| Search | Page |
|---|---|
| ai avatar stickers from photo / cartoon stickers of myself india | /avatar-stickers (Google AI Overview already cites it) |
| mini poster wall set 4x6 / wall poster set for room | /wall-posters |
| car poster wall set / jdm posters india / f1 posters india | /car-posters |
| tamil cinema posters for room | /tamil-cinema-posters |
| ramayana wall posters / ramayana posters for kids | /ramayana-posters |
| maths tricks calendar 2027 / indian army calendar 2027 / road trip calendar 2027 | /calendar-2027 and each calendar's own page |
| solar system poster for kids room india | /space-posters |
| surya namaskar poster | /yoga-posters |
| times tables poster india | /maths-posters |
| puzzle poster india | /puzzle-posters |
| upi qr code sticker / scan to pay sticker | /qr-code-stickers |
| name stickers for school books india | /name-stickers |
| petrol diesel fuel lid sticker / baby on board sticker india | /car-stickers |
| helmet stickers india | /helmet-stickers |

Only after these work: "laptop stickers india", "car stickers online india", "wall posters online india", and last of all the bare "sticker" and "poster".

### D. Content to write, also good for AEO (I can do these in code when you say)

1. **An About StickyPie page** (`/about`): who runs the shop, where printing and packing happen, how long it's been running, and how to reach you. AI answers and Google look for this kind of page when deciding whether a shop is trustworthy. **I need the real facts from you; I won't make them up.**
2. **Short buying guides**, each a plain question-and-answer page with FAQ data:
   - How to make a poster wall in a hostel or rented room (no nails, glue dots)
   - 4×6 or 6×9 posters: which size for which wall
   - How to put a vinyl sticker on a car or bike without bubbles, and how to remove it
   - Best 2027 calendar gifts for kids, car lovers and students
   - What an AI avatar sticker is, and how it's made from your photo
3. **A short FAQ and a better intro on every category page** (`/stickers/cars` etc.). Right now they only have a one-line template description, while the landing pages (`/car-stickers` etc.) have full FAQs.
4. (Done locally: Instagram and YouTube links in the footer.)
5. **A support email on stickypie.in** (e.g. hello@stickypie.in) instead of hello@clodot.com. A contact address on the shop's own domain looks more trustworthy to shoppers and to Google.

### E. Small technical things (low priority)

- `/wall-posters/` redirects to `/wall-posters` with a **307** (temporary) instead of a 308. Google handles this, and canonicals already point to the version without a trailing slash.
- The sitemap is built once per deploy (`force-static`). New products appear in it only after the next deploy, so deploy after big releases.
- Page speed was already worked on in Nov (perf pass). Chrome's field speed data (CrUX) won't exist for this site until it gets more visitors, so check PageSpeed Insights lab scores for now.

## What to expect

- **2–6 weeks** after Search Console and Bing are set up: pages start to show up in `site:stickypie.in`, then for brand searches and the long-tail searches in section C.
- **Merchant Center approval**: products can show up in the Shopping tab within days.
- **Months:** mid-size searches such as "car posters india" or "laptop stickers india", depending on reviews and links.
- The bare "sticker" or "poster" needs a strong brand and many links; treat that as a long-term goal, not a quick fix.
