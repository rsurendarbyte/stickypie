# Google Ads setup — StickyPie (Dec 2026)

Follow this in your own Chrome at ads.google.com. Nothing here costs money until you add billing **and** turn a campaign on.

Plan: two small campaigns, about ₹400/day in total.

1. **Shopping** — your product photos and prices from the Merchant Center feed, shown in Google Shopping and at the top of search.
2. **Search** — text ads, mostly for **2027 calendars** (they sell in December and early January) plus wall posters.

> **Read first: sales are not tracked yet.** The site has the Meta pixel but no Google tag, so Google Ads can count clicks but not orders. That's why this guide uses **Maximize clicks with a cost cap** instead of "Maximize conversions" or Performance Max: those two need sales data to work. Once the Google tag is on the site you can switch to them (see step 6).

---

## Step 0 — Account basics (5 min)

1. **Billing:** Admin (gear icon) → **Billing** → **Settings**. Add your payment method. This part is yours.
2. **Time zone and currency:** Admin → **Account settings**. Check it says **INR** and **(GMT+05:30) India Standard Time**. Currency can't be changed later, so if it says USD, make a new account.
3. **Turn off auto-apply:** Campaigns → **Recommendations** → **Auto-apply** → untick everything. Otherwise Google raises budgets and adds broad keywords on its own.

## Step 1 — Link Merchant Center (5 min)

1. In **Merchant Center** (merchants.google.com): Settings (gear) → **Apps & services** (or *Linked accounts*) → **Google Ads** → **Link account** → choose your Ads account (or paste its 10-digit customer ID from the top-right of Google Ads).
2. In **Google Ads**: Tools → **Data manager** → **Linked accounts** → **Google Merchant Center** → **Details** → **Approve**.
3. In Merchant Center → **Products** → **Needs attention**, check nothing is disapproved for **"Shopping ads"**. Free listings are less strict than ads.
   - **Watch for the price warning.** About 400 items show more than 50% off (e.g. walls ₹849 → ₹349). Ads are stricter about "was" prices than free listings. If you see *"Misrepresentation"* or *"Sale price"* warnings, tell me and I'll drop `sale_price` from the feed so it sends only the real price.

## Step 2 — Shopping campaign (10 min)

Campaigns → **+ New campaign**.

| Setting | Choose |
|---|---|
| Objective | **Create a campaign without guidance** (avoids being pushed into Performance Max) |
| Campaign type | **Shopping** |
| Merchant Center account | your StickyPie account; country of sale **India** |
| Subtype | **Standard Shopping campaign** (not Performance Max) |
| Name | `Shopping – All products` |
| Bidding | **Manual CPC**; untick "Help increase conversions with Enhanced CPC" |
| Daily budget | **₹200** |
| Campaign priority | Low |
| Networks | **Untick** Search Partners and **untick** Display Network for now |
| Devices | all (phones are where your buyers are) |
| Locations | **India**; under *Location options* pick **"Presence: people in or regularly in"** |
| Ad group type | **Product Shopping** |
| Ad group name | `All products` |
| Max CPC | **₹6** |

After 3–4 days, open the campaign → **Products** tab:
- Raise the CPC to **₹8–10** on items that get clicks or add-to-carts (check admin Journeys).
- Exclude items with many clicks and no interest. Product groups → subdivide by **Item ID** or **Product type** → set to *Excluded*.
- Single stickers at ₹8–40 are below the ₹120 minimum order, so a click on one rarely becomes an order. If the feed has a product type for stickers, exclude it, or give it ₹2.

## Step 3 — Search campaign (15 min)

Campaigns → **+ New campaign** → **without guidance** → **Search**.

| Setting | Choose |
|---|---|
| Name | `Search – Calendars & Walls` |
| Networks | **Untick Search Partners and Display Network** |
| Locations | **India**, presence only (as above) |
| Languages | English, Hindi |
| Budget | **₹200/day** |
| Bidding | **Maximize clicks**, set **Maximum CPC bid limit ₹10** |
| AI Max / broad match / automatically created assets | **Off** if offered |

Make one ad group per row below. Type keywords with the quotes so they're **phrase match**.

### Ad group A — `Calendar 2027` → final URL `https://stickypie.in/calendar-2027`

Keywords:
```
"calendar 2027"
"2027 calendar"
"wall calendar 2027"
"2027 wall calendar"
"kids calendar 2027"
"calendar 2027 for kids"
"car calendar 2027"
"india calendar 2027"
"ramayana calendar"
"mahabharata calendar"
"space calendar for kids"
"new year calendar gift"
```
Display path: `stickypie.in/calendar-2027`

### Ad group B — `Wall posters` → final URL `https://stickypie.in/wall-posters`

Keywords:
```
"wall posters online"
"wall posters for room"
"mini wall posters"
"aesthetic wall posters"
"poster set for wall"
"room wall posters india"
"car posters for wall"
```
Display path: `stickypie.in/wall-posters`

### Ad group C — `Kids learning walls` → final URL `https://stickypie.in/maths-posters`

Keywords:
```
"maths posters for kids"
"times table poster"
"solar system poster"
"educational posters for kids"
"kids room posters"
```
(Use `https://stickypie.in/space-posters` as the final URL on the solar system keyword: Keywords tab → edit keyword → Final URL.)

### Negative keywords (campaign level)

Keywords → **Negative keywords** → add to the campaign:
```
free
download
pdf
printable
template
png
wallpaper
image
images
drawing
meaning
jobs
2026
tamil calendar
telugu calendar
malayalam calendar
daily calendar
desk calendar
```
(The last four stop clicks from people looking for a regional panchang or a desk calendar, which you don't sell.)

## Step 4 — The ads (responsive search ads)

One ad per ad group. Paste the headlines (30 characters max each) and descriptions (90 max each). Every line here has been checked to fit, so don't change the price figures without checking store prices.

### Ad A — Calendar 2027
Headlines:
```
2027 Wall Calendars
Kids Calendar Walls ₹349
12 Month Posters in One Wall
Car & India 2027 Calendars
Ramayana & Mahabharata Walls
Maths, Space & Spelling
Gift a Calendar Wall
Premium Poster Paper
Shipped Across India
StickyPie 2027 Calendars
```
Descriptions:
```
A wall of 12 month posters for 2027. Cars, India, Ramayana, space and maths for kids.
Printed on premium poster paper and shipped across India. Order online in minutes.
A gift that stays on the wall all year. Pick a theme and see the full wall before you buy.
```

### Ad B — Wall posters
Headlines:
```
StickyPie Wall Posters
Mini Posters from ₹60
Wall Poster Sets from ₹145
Premium Poster Paper
Shipped Across India
Cars, Anime, Space & More
Make a Poster Wall
Puzzle Posters for Kids
4x6 and 6x9 Mini Posters
See the Wall Before You Buy
```
Descriptions:
```
Mini wall posters on premium poster paper. 4x6 from ₹60, 6x9 from ₹120.
Ready-made poster walls from ₹145. Pick a theme, see the layout, stick it up.
Hundreds of designs: cars, India, space, festivals and more. Shipped across India.
```

### Ad C — Kids learning walls
Headlines:
```
Maths Posters for Kids
Times Tables Poster Wall
Solar System Poster Wall
Learning Walls for Kids
Kids Room Posters
Premium Poster Paper
Shipped Across India
Learn a Little Every Day
```
Descriptions:
```
Times tables, fractions and the solar system as bright poster walls for kids' rooms.
Printed on premium poster paper and shipped across India. Order online in minutes.
```

> Brand rules followed: no "waterproof", no free-shipping claims (shipping is ₹50–90, minimum order ₹120), posters called **premium poster paper**.

## Step 5 — Assets (campaign level, 5 min)

Ads → **Assets** → **+**:

**Sitelinks** (text ≤25, two description lines ≤35 each):
| Text | URL |
|---|---|
| 2027 Calendars | https://stickypie.in/calendar-2027 |
| Wall Posters | https://stickypie.in/wall-posters |
| Puzzle Posters | https://stickypie.in/puzzle-posters |
| Space Posters | https://stickypie.in/space-posters |

**Callouts** (≤25): `Premium Poster Paper` · `Shipped Across India` · `Wall Sets from ₹145` · `Posters from ₹60`

**Images:** let Google pull from the site, or upload 3–4 wall photos (square 1200×1200 and landscape 1200×628). Use real product photos only.

**Business name** `StickyPie` and **logo**: upload the square SP icon.

## Step 6 — Sales tracking (do this soon)

Without it you can't tell which keywords sell. When you're ready:

1. Google Ads → Goals → **Conversions** → **+ New conversion action** → **Website** → enter `stickypie.in` → **Add a conversion action manually**.
2. Category **Purchase**, value **"Use different values for each conversion"**, default ₹200, count **Every**.
3. Choose **"Use Google tag"** → **Install the tag yourself**. Copy the **AW-… ID** and the **conversion label** (the part after the `/` in `send_to`).
4. Give me those two and I'll add the tag to the site. It'll load late like the Meta pixel, so the site doesn't slow down. Purchases will be sent with the order value in ₹, plus add-to-cart and begin-checkout.
5. After ~30 purchases are recorded, switch both campaigns to **Maximize conversion value**, and you can try Performance Max.

## Step 7 — Turn on and check

- Turn both campaigns **Enabled**. New ads take up to a day in review.
- **Day 2–3:** Campaign → **Insights and reports → Search terms**. Add anything off-target as a negative keyword.
- **Day 7:** look at cost per click and orders in admin. If calendars sell, move budget from Shopping to the Calendar ad group.
- **~15 Jan 2027:** pause ad group A (calendar demand drops off).

Rough maths: at ₹6–10 a click, ₹400/day is about 40–65 clicks. Your average order is ₹150–400, so you need roughly 1 order in 30 clicks to break even on ad cost alone. Check that after a week before raising budgets.
