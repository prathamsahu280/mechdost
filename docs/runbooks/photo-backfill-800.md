# Runbook: 800 px product photo backfill

Decision 2026-12-03 "Product photos get an 800 px size" (Q-IMG-1, founder approved). New uploads and imports already
store the 800 px copy; this command adds it to product photos stored before that.

## What it does

For every stored product picture (`media_objects`, `owner_kind = 'product_photo'`) that a live product photo still
uses and that has no `path800` yet:

1. reads its 1600 px WebP from the private `service-photos` bucket (the original upload was never kept),
2. resizes it to 800 px on the longest edge (WebP quality 78); a picture already 800 px or smaller is copied as is,
3. stores it as `{same key}-800.webp` next to the other three files,
4. records the key in `media_objects.path800` (conditional: only while it is still empty).

A picture shared by several products (tyre patterns) is done once. It **never deletes or overwrites** a file: Storage is
written with `x-upsert: false`; a file already there from a run that stopped before step 4 is recorded as it is
("already stored"). A missing source or a failure is counted and left for the next run. One `audit_log` row per applied
run (`product_photo.backfill_800`, counts and bytes added).

Until a picture has its 800 copy, the site keeps working: `/v1/product-photos/{id}/800` answers the 1600 bytes with
`Cache-Control: public, max-age=3600` (not immutable), so browsers switch to the real 800 file within an hour.

**Cloudflare R2 (2026-12-08, runbook photos-to-r2.md):** a picture already on R2 is read from R2 and its 800 copy is
written to every store that holds it (R2, and Supabase while the original is still there). Run this backfill **before**
the copy to R2 where possible: the website's direct R2 URLs need the 800 copy.

## Before

1. Migration `0143_product_photo_800` applied (`pnpm db:migrate`, deploy runbook § 6: migrations first). The backfill
   needs only the migration, so the best order is: migration, backfill, then deploy API + web. Users then never get
   the 1600 fallback bytes under `/800`.
2. The API that accepts `/800` must be live before (or together with) the web that asks for it: never the web alone
   first, or `/800` answers 404 and pictures fall back to the placeholder until the API catches up.
3. Root `.env` has `DATABASE_URL`; `--apply` also needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.

## Run

```
pnpm db:photos:backfill-800                          # dry run: counts and estimate, no Storage call
pnpm db:photos:backfill-800 --apply --yes --limit 3  # three pictures; prints the bytes really added
pnpm db:photos:backfill-800 --apply --yes            # the rest; re-run after any stop or failure
```

Options: `--limit N` (stop after N pictures), `--concurrency N` (pictures in flight, 1 to 4, default 2; each is one
download, one resize of a 1600 px image, about 30 MB of memory, and one upload). `--dry-run` is accepted and is the
default.

## Expected time and storage (estimates, not measured: the dry run prints the real count and bytes)

- **Storage:** the dry run prints the bytes of the pending 1600 px copies and an estimate of 35 % of that for the 800
  copies (a quarter of the pixels; WebP of plain product shots compresses a little less than linearly). The `--limit 3`
  run prints the real figure; on the about 1,400 live products (roughly 1,500 to 2,000 pictures of 100 to 250 KB) expect
  in the order of **100 to 200 MB** added.
- **Time:** about 0.3 to 0.6 s per picture at concurrency 2 from a machine near the Mumbai region (download, resize,
  upload, one UPDATE): roughly **10 to 20 minutes** for 2,000 pictures. Run it on the server or a machine with spare
  memory, not on the low-memory office PC.

## After

- A second run says `scanned 0` (or only the pictures whose source is missing: look those up by id in
  `media_objects`; their product photo shows the 1600 copy as before).
- Spot check: `curl -sI https://<api>/v1/product-photos/<photo id>/800` answers a year-long immutable
  `cache-control` and a smaller `content-length` than `/1600`.
- Nothing to roll back: the files are additive; clearing `path800` makes the route serve 1600 again.
