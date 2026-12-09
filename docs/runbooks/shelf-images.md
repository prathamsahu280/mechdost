# My Vehicles shelf images (generic, brand-free)

The "Parts for your {type}" shelf on My Vehicles (`/garage`) shows generic studio pictures of engine oil, a battery and a
tyre per vehicle type (2W, 3W, 4W), not product photos (founder 2026-12-09, decisions 2026-12-09). No brand appears, so
MechDost gives none free promotion, and the shelf makes no catalogue request.

## Provenance

- Generated on 2026-12-09 with Higgsfield, model **Qwen Image 3** (text to image, 1:1, 2k), paid by the founder from his
  account; the output is commercial-use. 18 pictures: oil, battery, tyre for 2W, 3W, 4W, two seeds each (7 and 19). The
  API key is never stored in the repo. An earlier set (cut-out on a grey studio background, over a CSS gradient) was
  dropped the same day: the founder found it looked hand painted.
- Source PNGs are not in the repo (about 25 MB). The processed files are: `apps/web/public/garage/shelf/`.

## Prompts (regeneration)

Each prompt is the item text followed by the shared scene text. Negative prompt: `text, letters, words, numbers, logo,
brand, label print, watermark, sticker, hands, people, cartoon, illustration, painting, CGI look`. Settings:
`aspect_ratio 1:1`, `resolution 2k`, `prompt_extend false`, `enable_thinking false`, seeds 7 and 19. Endpoint path:
`alibaba/qwen-image-3/text-to-image`.

Shared scene text:

> Premium commercial product photography, the single product placed on a dark glossy workshop floor with a soft
> reflection, dramatic warm orange rim light from behind-left and a cool soft key light, deep navy blue background with
> gently blurred garage workshop bokeh lights, cinematic, ultra realistic, shot on a full-frame camera, 85mm, shallow
> depth of field, crisp detail, centred composition with space around the object. Completely unbranded: no text, no
> letters, no numbers, no logos, no stickers, no brand marks anywhere.

Items:

- `oil-2w`: A generic 1 litre motorcycle engine oil bottle, slim matte charcoal plastic, plain blank label area, orange screw cap.
- `oil-3w`: A generic 1 litre engine oil bottle, matte deep green plastic, plain blank label area, black cap.
- `oil-4w`: A generic 3.5 litre car engine oil can with an integrated handle, matte navy plastic, plain blank label area, orange cap.
- `battery-2w`: A small generic 12V motorcycle battery, compact matte black case with plain sides, two small metal terminals on top.
- `battery-3w`: A medium generic 12V battery for an auto rickshaw, black case with a plain grey top, two lead terminals with red and black caps.
- `battery-4w`: A generic 12V car battery, black rectangular case, plain grey top with a carry handle, two terminals with red and black covers.
- `tyre-2w`: A single new generic motorcycle tyre standing upright, deep aggressive tread, plain unmarked sidewall.
- `tyre-3w`: A single new generic small tyre for an auto rickshaw standing upright, block tread, plain unmarked sidewall.
- `tyre-4w`: A single new generic car tyre standing upright, modern directional tread, plain unmarked sidewall, no rim.

Check every new image for text or logos before it is used.

## Processing

`node apps/web/scripts/make-shelf-images.mjs <folder of qwen-{oil,battery,tyre}-{2w,3w,4w}-s<seed>.png>` (uses `sharp`
from `apps/api`): resizes each square picture to 320 and 640 px and writes `{category}-{type}-{n}-{size}.webp` and
`.avif` (n in seed order; about 6 to 17 KB each). Nothing is cut out or cropped: the whole product and its reflection
stay. It prints the variant counts: copy them into `SHELF_VARIANTS` in `apps/web/src/lib/garage/shelf-images.ts` (a
test checks they match the folder).

## On the page

`components/garage/g-road.tsx` (`GShelf`, `ShelfPicture`, styles `.g-pic` in `garage.css`): the server renders variant 1; after mount each card picks a random variant of its category and vehicle type for this page view (`pickVariant`), in a square navy frame, so nothing shifts. The scene is baked into the picture: no CSS backdrop. `<picture>` with an AVIF `<source>` and a `next/image` (WebP, custom loader, no server image work). The card's text sits below the picture, never over it, so contrast is the card's own (AA in both themes); the dark picture sits in a rounded square on the white (light) or dark (dark) card. Alt text: `garage.g_shelfAlt_*` (en and hi, no brand). The card still opens the shop listing filtered by vehicle segment and category.
