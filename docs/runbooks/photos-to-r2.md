# Runbook: move product photos from Supabase Storage to Cloudflare R2

Decision 2026-12-08 "Product photos move to Cloudflare R2" (founder: the Supabase free egress of 5 GB is used up and a
new Supabase project is planned). R2 has no egress fee and is the account the Mechanic Network media already use.

## What moves, what stays

| Files                                                                                                     | Where today                                | After this                                                           |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------- |
| **Product photos** (`media_objects.owner_kind = 'product_photo'`): 1600, 320 (`-thumb`), 640, 800 px WebP | Supabase bucket `service-photos` (private) | R2 bucket `mechdost-product-photos` (public through a custom domain) |
| Job photos, support attachments, garage photos, delivery proof/documents                                  | Supabase `service-photos` (private)        | **Stay** (private, signed, small; Q-R2-PHOTOS-2)                     |
| Mechanic Network media                                                                                    | R2 (`ustaad-*`, private)                   | unchanged                                                            |
| My Garage vehicle pictures, site images                                                                   | `apps/web/public` (served by the website)  | unchanged (not in Storage)                                           |
| Categories, brands                                                                                        | no image columns                           | n/a                                                                  |

Product photos are the only public catalogue images in Supabase Storage.

**Keys stay the same:** `product/{productId}/{mediaId}.webp`, `…-thumb.webp`, `…-640.webp`, `…-800.webp`. A media id is
never reused and a file is never overwritten (R2 `If-None-Match: *`), so every R2 object is immutable and stored with
`Cache-Control: public, max-age=31536000, immutable`.

## The two switches

| Switch                                     | Where                               | Off (default)                                                           | On                                                                                                         |
| ------------------------------------------ | ----------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `PRODUCT_PHOTO_STORE=supabase` / `r2`      | server `.env` (API, importers, CLI) | new photos → Supabase; all reads → Supabase                             | new photos → R2 (recorded as on R2); copied photos read from R2, **Supabase as the fallback** if R2 misses |
| `NEXT_PUBLIC_PRODUCT_PHOTO_BASE=https://…` | GitHub variable (web build arg)     | the website loads every photo through `api…/v1/product-photos/{id}/{w}` | the website loads photos that are on R2 straight from `{base}/{key}`; others keep the API route            |

Per picture, `media_objects.r2_stored_at` (migration `0150_product_photo_r2`) says "every size is on R2 and verified".
Only then does the API read it from R2 or send its stem (`cdn`) to the website, so a photo that is not copied yet never
breaks: it keeps coming from Supabase. A picture written straight to R2 (`bucket = mechdost-product-photos`) is always
read from R2, even with the switch back off, so switching back is safe.

Env names (values never in the repo): `PRODUCT_PHOTO_STORE`, `R2_BUCKET_PRODUCT_PHOTOS` (default
`mechdost-product-photos`), the existing `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and
`NEXT_PUBLIC_PRODUCT_PHOTO_BASE`. See `.env.example`.

## One-time Cloudflare set-up (founder, dashboard)

1. R2 → Create bucket `mechdost-product-photos` (location hint Asia-Pacific). No CORS needed (images only).
2. Bucket → Settings → **Custom domain**: connect e.g. `img.mechdost.com` (needs the domain's DNS on Cloudflare; see
   Q-R2-PHOTOS-1). Do **not** use the `r2.dev` URL for the site: it is rate-limited and meant for testing. Leave
   "Public access via r2.dev" off.
3. The R2 API token: add the new bucket to its bucket list (Object Read & Write), or make a second token for it. The
   copy and the API need PUT, GET, HEAD on it; DELETE only when a staff member removes a photo.
4. Optional: a Cache Rule on the custom domain "Cache everything, Edge TTL 1 year" (objects already carry the immutable
   header; this only makes the edge keep them longer).

## Order (do not reorder)

1. **Deploy the code with both switches off.** Migration `0150_product_photo_r2` first (deploy runbook § 6), then API +
   web. Nothing changes for users. (The 800 px backfill should be finished first: the copy and the website's direct R2
   URLs need the 800 copy; the dry run below counts pictures still without it.)
2. **Dry run of the copy**, from a checkout with the production `.env` (`DATABASE_URL`, the R2 keys):

   ```
   pnpm db:photos:copy-to-r2 --from-dir C:/Users/Lenovo/MechDost-backups/2026-12-08/storage
   ```

   Prints the pictures to copy, those still without an 800 px copy, the known bytes, and how many the local backup
   covers (manifest `storage-manifest.json` in the folder, next to it, or `--manifest <file>`). No Storage or R2 call.
   Without `--from-dir` it plans a copy that reads everything from Supabase (egress).

3. **Copy a few:** `… --apply --yes --limit 3` (add `--from-dir …`). Check the summary: copied 3, bytes read from the
   backup, `0.0 MB from Supabase` when the backup is complete.
4. **Copy the rest:** `… --apply --yes` (default 4 pictures in flight, `--concurrency 1..8`). Re-run after any stop or
   failure; it skips what is done. Files missing or wrong in the backup are downloaded from Supabase (counted as
   egress); add `--local-only` to never touch Supabase and leave them for later.
5. **Verify a sample:** `pnpm db:photos:copy-to-r2 --verify-sample 50` reads 50 random copied pictures back from R2
   (free) and checks the 1600 px SHA-256 and every size; exit code 1 on any problem. Then by hand:
   `curl -sI https://img.mechdost.com/product/<productId>/<mediaId>-640.webp` → 200, `content-type: image/webp`,
   `cache-control: public, max-age=31536000, immutable`.
6. **Flip the server switch:** `PRODUCT_PHOTO_STORE=r2` in the server `.env` (`deploy/set-env.sh`), then
   `docker compose up -d api worker`. New uploads and imports now go to R2; copied photos are read from R2.
7. **Run the copy once more** (`--apply --yes`): it picks up photos uploaded to Supabase between steps 4 and 6.
8. **Flip the website switch:** GitHub variable `NEXT_PUBLIC_PRODUCT_PHOTO_BASE=https://img.mechdost.com`, then redeploy
   (it is compiled into the web image and the CSP `img-src`). Product, listing, cart, search and garage pictures then
   load from R2 directly; the wishlist still uses the API route (it reads R2 there).
9. **Watch** for a day: Sentry (image errors), API logs `product_photo_r2_missing` / `product_photo_r2_failed` (each
   means the API fell back to Supabase for one file), Admin → Usage & limits (R2 Class A/B now includes the product
   bucket), Supabase usage → Storage egress should drop to about zero for photos. A second
   `pnpm db:photos:copy-to-r2` dry run should say `Pictures not on R2 yet: 0`.
10. **Later, only with the founder's OK:** delete the product photo files from Supabase (`service-photos/product/…`).
    Nothing in this change deletes them; until then they are the fallback. Not before a week without fallback log
    lines, and never the other folders of that bucket (job photos etc. stay there).

## Rolling back

- Website: clear `NEXT_PUBLIC_PRODUCT_PHOTO_BASE` and redeploy: every photo goes through the API again.
- Server: `PRODUCT_PHOTO_STORE=supabase` and restart: copied photos are read from Supabase again; photos uploaded while
  the switch was on stay readable from R2 (their only copy).
- `r2_stored_at` is never cleared by the code; to force a picture back to Supabase reads, the switch is enough.

## Costs and limits

- R2 free tier: 10 GB-month storage, 1M Class A (PUT) and 10M Class B (GET/HEAD) a month, no egress fee. The copy
  makes about 2 HEAD + 1 PUT per file (4 files a picture); ~2,000 pictures ≈ 8,000 PUTs and 16,000 HEADs. Reads through
  the custom domain that Cloudflare serves from its cache are not R2 operations.
- Supabase egress during the copy: zero for files read from the local backup; the summary prints the bytes read from
  Supabase.
- Memory: one file (at most 8 MB, usually 50 to 300 KB) per picture in flight.

## Removal of a photo after the move

Staff removal and a refused shop photo delete the files in **both** stores (best effort). A public copy already cached
by Cloudflare's edge or a browser can stay visible at its URL until those caches expire (the key is never reused and
never linked again). If a photo must disappear at once (legal), also purge its URL in the Cloudflare dashboard.
