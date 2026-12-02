# My Garage: real-looking vehicle images (research, 2026-12-02)

Founder (2026-12-02): "in my garage we need actual images of vehicles instead of those dummies … those should look
really cool and interactable … like we should also be able to click the light at the top to turn it off". The lead
declined decompiling another app for its renders (copyright); nothing here uses, downloads or imitates another app's
assets or look. Interactive proposal: `docs/design/my-garage-interactive-2026-12-02/index.html`.

Status: **research only, nothing bought, no sign-ups.** Prices marked "quote" are not published; `K` marks a figure
from general knowledge that no source below confirms.

## What we have to cover

`packages/db/seed/vehicle-catalogue.json` (pass 2): **997 models** (2W 453, 4W 462, 3W 82; 266 flagged popular),
in **12 body types**:

| Type | Bodies (models)                                                  |
| ---- | ---------------------------------------------------------------- |
| 2W   | motorcycle 318 · scooter 125 · moped 10                          |
| 4W   | SUV 186 · sedan 114 · hatchback 75 · pickup 37 · MUV 37 · van 13 |
| 3W   | auto passenger 39 · auto cargo 33 · e-rickshaw 10                |

54.5 % of the catalogue is two- and three-wheelers. The live page draws three generic SVGs (scooter, bike, car;
`apps/web/src/components/garage/g-art.tsx`), which is what the founder calls "dummies".

## Options compared

### (a) Licensed car-image APIs

| Provider                                  | Coverage relevant to us                                                                                                                                                                                                                                               | Terms that matter                                                                                                                                                                                                                                                                                                                                                                       | Price                                                                                                                                      |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **IMAGIN.studio** (API + CDN)             | `car` and `lcv` only; **no motorcycles, scooters or autos** mentioned; model years 2017+; India not named (country codes pick trims/plates). Paint by `paintId`; 13 static angles, 360° (32 frames) on Premium                                                        | Images "are and remain property of IMAGIN.studio"; a **Micro Use License** per request; "our images may never be downloaded, cached on server side, distributed or modified"; served only from their CDN (browser cache ok, 7-day TTL; apps send a `Referer`). Transparent PNG/WebP and widths ≥ 1200 are **Premium/Enterprise only**. Tiers Developer / Limited / Premium / Enterprise | **Quote** for the API (monthly minimum per tier). Their Oct 2026 webshop sells single images from **US$250** (1200 px, 1/3/5-year licence) |
| **EVOX Images**                           | Stock library; India or 2W coverage not stated in what we read                                                                                                                                                                                                        | Per-image stock sales or app licence "based on monthly mobile uses of the app"; transparent PNG stills                                                                                                                                                                                                                                                                                  | **Quote** (account executive)                                                                                                              |
| Fuel API / JD Power, ChromeData, Autodata | Not researched in this pass (`K`: US/EU vehicle data with media)                                                                                                                                                                                                      | Enterprise contracts                                                                                                                                                                                                                                                                                                                                                                    | **Quote**                                                                                                                                  |
| India-focused                             | **None found.** CarWale/BikeWale (CarTrade Tech), CarDekho/ZigWheels publish no image licence or API; their sites' terms treat content as theirs (ZigWheels Malaysia: personal use only, commercial use is a violation; the Indian sites' image terms were not found) | Do not scrape or hot-link                                                                                                                                                                                                                                                                                                                                                               | n/a                                                                                                                                        |

Queries used for India: "India vehicle image API cars bikes scooters licensed CarDekho data API", "CarWale BikeWale
ZigWheels images terms of use reproduction". Results were API-marketplace listings with unknown image provenance
(Zylalabs) and computer-vision datasets, none usable.

**Verdict:** a car API can cover at most the 4W half, only post-2017 models, only as a live CDN dependency (no
self-hosting, so our `next/image`/LQIP rules cannot apply and the page depends on a third-party CDN), and the
features we would want (transparent background, large size) need the top tiers. Worth a quote for 4W later; it does
not solve 2W/3W, which is most of Raipur's traffic.

### (b) Licensed 3D models

- **Marketplaces:** Sketchfab "Standard" allows commercial use without credit, but assets showing real products whose
  design or brand the seller does not own must be sold as **Editorial** ("may not use them for any commercial or
  promotional use"). TurboSquid: a vehicle "may include a real-world manufacturer's logo, trademark, or other
  protected IP such as ornamental designs in the geometry … may only be used with that IP for Editorial Uses";
  TurboSquid "does not license the rights of Other Parties … such as trademark, trade dress". **Honda has told
  TurboSquid it allows its products only under Editorial Use** (our reading: that would include Honda models such as
  the Activa, Shine, City). CGTrader: Editorial = non-commercial only. An in-app garage of a commercial marketplace is commercial use,
  so **real-model 3D files are not usable without each maker's clearance**.
- **Prices seen:** generic/low-poly auto-rickshaw models US$4–15 on CGTrader, US$14 on Sketchfab (standard
  licence). Branded car models typically US$50–300 each (`K`), editorial in most cases.
- **Free CC0:** Kenney Car Kit (CC0, 45 glTF models, v3.0 2026-01-23): toy-like, no Indian 2W/3W. No free CC-BY
  scooter, motorcycle or auto-rickshaw of good quality was found.
- **Web cost (measured):** `@google/model-viewer@4.1.0` `model-viewer.min.js` = **979 KB minified, 264 KB gzip**,
  more than the whole 180 KB page budget, plus 1–6 MB per GLB. Only acceptable as an opt-in "View in 3D" that loads
  after a tap, never on first load. Not recommended for v1.

### (c) Manufacturer media / press kits

Press sites give no commercial licence that we found: Tata Motors' EV site terms say the site and its images are
"for personal use only" (other makers' terms not read in this pass). Press images are released for editorial coverage.
Using them in our product needs **written permission per maker** (Tata Motors corporate communications is the
contact route). Possible later as a partnership ("official images" for brands that list on MechDost), not a launch
source.

### (d) Our own set: commissioned illustrations or an image model

- **Commission:** Indian freelance illustrator rates ₹150–300/h (Payscale median band) to ₹600–3,000/h (Fueler,
  experienced); a detailed vector side view takes roughly 4–10 h (`K`), so **₹2,000–20,000 per drawing** (`K`).
  Per-body set (12 bodies) ≈ **₹25,000–2,40,000** (`K`), 2–4 weeks. Per-model (997) is not realistic; top 60 popular
  2W/4W ≈ ₹1.2–12 lakh (`K`). Contract must assign copyright to Shourya Integrated Services.
- **Image model:** OpenAI's terms (effective 2026-01-01): "We hereby assign to you all our right, title, and interest,
  if any, in and to Output" but "output may not be unique". Output may not be copyrightable at all, and a prompt for a
  specific model ("Honda Activa 6G") produces a look-alike of a design that may be registered under India's Designs
  Act 2000 (vehicle shapes are registrable; infringement tests "obvious or fraudulent imitation") plus trade dress and
  logos. Safe use: **generic, unbranded body shapes** in our house style, no logos, no badge, no model-specific
  styling. Cost is small (a few hundred rupees of credits, `K`) but needs a paid account the founder approves.
- **Descriptive use of names** ("Your Honda Activa") next to a generic picture is ordinary descriptive use; a
  picture that looks like the real model is the risky part. **Queued for counsel (Q-GAR-IMG-2).**

### (e) Per-body high-quality generic renders (fallback)

12 bodies × the 5 paints of `GARAGE_PAINTS` (orange, blue, white, black, red), drawn as layered SVG (body, glass, chrome, tyres with tread, light
lenses, shadow) with named hotspots (tyre, battery, engine oil, papers) and light layers (headlamp/tail glow for the
lamp-off scene). Each about 3–8 KB gzip inline (`K`), themable, no network, no licence. The demo draws four of them (scooter,
motorcycle, hatchback, auto) to show the quality bar.

### (f) Owner's own photo (not in the brief, recommended)

The most "actual" image is the owner's own vehicle. The garage already stores papers and job photos in Supabase
Storage. A "Use my photo" option per vehicle (cropped into the bay, the drawing stays as the fallback and for the
lamp-off scene) costs nothing in licences. Background cut-out: on-device segmentation models are 2–10 MB (`K`, too
heavy for the page), so v1 shows the photo in a framed bay card; cut-out later on the server if wanted.

## Recommendation

| Rank | Combination                                                                                                     | Cost                                 | Covers                 |
| ---- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ---------------------- |
| 1    | **Ship now:** our own per-body SVG set (12 bodies, paint-tinted, hotspots, light layers) + owner's photo option | ₹0 (our time; ~2–3 builder days `K`) | 997/997 models         |
| 2    | Polish: commission the 12-body set from an illustrator in the same house style (copyright assigned)             | ₹25k–2.4 lakh (`K`), 2–4 weeks       | 997/997, better finish |
| 3    | Later, 4W only: IMAGIN.studio (or EVOX) quote for the popular 4W models, CDN-only                               | Quote; webshop US$250/image          | ≤ 462 4W (2017+)       |
| 4    | Partnerships: official images from makers who join MechDost, with written permission                            | Free with a deal                     | Per maker              |
| ✗    | Real-model 3D files, scraped portal images, press images without permission, AI look-alikes of real models      | Legal risk                           | —                      |

What ships without spending: option 1. Needs the founder: budget for 2 and 3, and counsel on Q-GAR-IMG-2.

## Interaction research (applied in the demo)

- **Reduced motion:** every animation has an instant path under `prefers-reduced-motion: reduce` (WCAG 2.2 SC 2.3.3).
- **Device tilt:** iOS Safari 14.5+ needs `DeviceOrientationEvent.requestPermission()` called synchronously inside a
  click (a `touchstart` or a deferred call is denied; WebKit bug 269706), so tilt is opt-in behind a button; pointer
  tilt on desktop; off under reduced motion.
- **Sound:** Web Audio blip generated in the page (no files), default off, only after the user turns sound on.
- **Toggles:** the lamp is a `<button aria-pressed>`; hotspots are buttons with names; one card open at a time,
  Escape closes it and returns focus.

## Sources

- IMAGIN.studio docs (full export): https://docs.imagin.studio/llms-full.txt · overview: https://docs.imagin.studio/overview
- IMAGIN.studio webshop launch, Digital Dealer, 2026-10-06: https://digitaldealer.com/news/nearly-nine-in-ten-us-car-dealers-would-pay-at-least-200-for-copyright-safe-vehicle-imagery/173446/
- EVOX licensing FAQ (via reseller pages; confirm on evoximages.com): https://lynda-norgaard.squarespace.com/faq-ec
- Sketchfab licences: https://sketchfab.com/licenses · store licence FAQ: https://help.sketchfab.com/en/articles/16152225-store-license-usage-faq
- TurboSquid royalty-free licence FAQ: https://www.turbosquid.com/help/en/articles/9937423-royalty-free-license-faq · associated brands (Honda): https://www.turbosquid.com/help/en/articles/9937426-associated-brands-information
- CGTrader Royalty Free vs Editorial: https://help.cgtrader.com/hc/en-us/articles/360015193418-What-is-the-difference-between-Royalty-Free-and-Editorial-licenses
- CGTrader auto-rickshaw listings (prices): https://www.cgtrader.com/3d-models/vehicle/other/tuk-tuk-auto-rickshaw
- Kenney Car Kit (CC0): https://kenney.nl/assets/car-kit
- model-viewer size: measured from https://cdn.jsdelivr.net/npm/@google/model-viewer@4.1.0/dist/model-viewer.min.js (2026-12-02)
- Tata Motors EV site terms: https://ev.tatamotors.com/terms-conditions.html
- ZigWheels Malaysia terms: https://www.zigwheels.my/terms-and-conditions
- OpenAI terms of use (2026-01-01): https://openai.com/policies/row-terms-of-use/
- Designs Act 2000: https://lddashboard.legislative.gov.in/sites/default/files/A2000-16.pdf · overview: https://www.managingip.com/article/b1kqlh6m7s81kr/riding-down-indias-design-law-highway
- Illustrator rates India: https://payscale.com/research/IN/Job=Freelance_Graphic_Designer/Hourly_Rate/6b7ac7a1/Illustration · https://fueler.io/blog/freelance-illustration-rates-character-vs-commercial
- DeviceOrientation permission: https://developer.mozilla.org/en-US/docs/Web/API/DeviceOrientationEvent/requestPermission_static · https://bugs.webkit.org/show_bug.cgi?id=269706
