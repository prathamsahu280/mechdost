import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';
import {
  PRODUCT_PHOTO_ALT_MAX,
  PRODUCT_PHOTO_ALT_MIN,
  PRODUCT_PHOTO_MAX,
  PRODUCT_PHOTO_REJECT_REASONS,
  type ProductPhotoRejectReason,
  type ProductPhotoStatus,
} from '@mechdost/shared/product-photos';
import {
  auditLog,
  mediaObjects,
  productPhotos,
  productVariants,
  products,
  settings,
  shopInventory,
  shops,
} from '../schema';
import { ConflictError, NotFoundError, ValidationError } from './errors';
import { recordServerEvent } from './events';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/**
 * Product photos (spec 02 "Product photos", design 2026-11-15 item 1). The repository owns every rule: at most
 * `PRODUCT_PHOTO_MAX` live photos per product (counted under the product row lock, so parallel uploads cannot pass
 * it), the explicit `sort` order (reorder takes exactly the live ids; removal closes the gap), alt text in English
 * and Hindi, who may add (staff always; shops only when the setting is on, only for products they sell, and only as
 * `pending` until staff approve), who may remove (staff any; a shop only its own pending photo), and what may be
 * served (approved photos of live products; the API serves anything else only under a signed preview URL). It never
 * sees file bytes or storage credentials: the API processes and stores the image first and hands over the keys.
 */
export type PhotoActor =
  { kind: 'staff'; userId: string } | { kind: 'shop'; userId: string; shopIds: readonly string[] };

/** The finished, stored copies of one uploaded picture (keys only). */
export interface StoredProductImage {
  mediaId: string;
  bucket: string;
  /** 1600 px variant. */
  path: string;
  /** 320 px variant. */
  thumbPath: string;
  path640: string;
  /** 800 px variant (Q-IMG-1); null only for a picture stored without it (tests of the backfill). */
  path800: string | null;
  width: number;
  height: number;
  bytes: number;
  thumbBytes: number;
  sha256: string;
  lqip: string | null;
  /**
   * The files were written straight to Cloudflare R2 (decision 2026-12-08): `bucket` is then the R2 bucket and the
   * picture is recorded as on R2 from the start. Absent or false = Supabase Storage.
   */
  onR2?: boolean;
}

export interface ProductPhotoRow {
  id: string;
  mediaId: string;
  status: ProductPhotoStatus;
  alt: string;
  altHi: string;
  sort: number;
  width: number;
  height: number;
  lqip: string | null;
  submittedByShopId: string | null;
  version: number;
  createdAt: Date;
}

const COLUMNS = {
  id: productPhotos.id,
  mediaId: productPhotos.mediaId,
  status: productPhotos.status,
  alt: productPhotos.alt,
  altHi: productPhotos.altHi,
  sort: productPhotos.sort,
  width: productPhotos.width,
  height: productPhotos.height,
  lqip: productPhotos.lqip,
  submittedByShopId: productPhotos.submittedByShopId,
  version: productPhotos.version,
  createdAt: productPhotos.createdAt,
} as const;

const asRow = (r: {
  id: string;
  mediaId: string;
  status: string;
  alt: string;
  altHi: string;
  sort: number;
  width: number;
  height: number;
  lqip: string | null;
  submittedByShopId: string | null;
  version: number;
  createdAt: Date;
}): ProductPhotoRow => ({ ...r, status: r.status === 'pending' ? 'pending' : 'approved' });

/** The site-wide switch for shop uploads (global setting, default off). */
export async function shopPhotoUploadsEnabled(db: Tx): Promise<boolean> {
  const key = 'catalogue.shop_photo_uploads';
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(and(isNull(settings.cityId), eq(settings.key, key)));
  return typeof row?.value === 'boolean' ? row.value : OPERATIONAL_SETTINGS[key].default;
}

const trimmed = (v: string) => v.trim();
function assertAlt(alt: string, altHi: string): { alt: string; altHi: string } {
  const a = trimmed(alt);
  const h = trimmed(altHi);
  for (const v of [a, h])
    if (v.length < PRODUCT_PHOTO_ALT_MIN || v.length > PRODUCT_PHOTO_ALT_MAX)
      throw new ValidationError(
        `Describe the photo in English and Hindi (${String(PRODUCT_PHOTO_ALT_MIN)} to ${String(PRODUCT_PHOTO_ALT_MAX)} characters each)`,
        'PRODUCT_PHOTO_ALT',
      );
  return { alt: a, altHi: h };
}

/** The product's row, locked when asked (the lock serialises every photo change of one product). */
async function productBySlug(tx: Tx, slug: string, lock: boolean) {
  const q = tx.select({ id: products.id }).from(products).where(eq(products.slug, slug));
  const [p] = lock ? await q.for('update') : await q;
  if (!p) throw new NotFoundError('Product not found');
  return p;
}

/** The shop (of the actor's) that sells a variant of the product, or null. */
async function sellingShop(tx: Tx, productId: string, shopIds: readonly string[]): Promise<string | null> {
  if (shopIds.length === 0) return null;
  const [row] = await tx
    .select({ shopId: shopInventory.shopId })
    .from(shopInventory)
    .innerJoin(productVariants, eq(productVariants.id, shopInventory.variantId))
    .where(and(eq(productVariants.productId, productId), inArray(shopInventory.shopId, [...shopIds])))
    .limit(1);
  return row?.shopId ?? null;
}

async function liveCount(tx: Tx, productId: string): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(productPhotos)
    .where(and(eq(productPhotos.productId, productId), isNull(productPhotos.deletedAt)));
  return row?.n ?? 0;
}

/** Rights, setting and limit (called twice: before the image work, again under the lock). Returns the shop id, if any. */
async function assertCanAdd(
  tx: Tx,
  productId: string,
  actor: PhotoActor,
): Promise<{ shopId: string | null }> {
  let shopId: string | null = null;
  if (actor.kind === 'shop') {
    if (!(await shopPhotoUploadsEnabled(tx)))
      throw new ConflictError('Shops cannot add product photos right now', 'PRODUCT_PHOTO_SHOP_UPLOADS_OFF');
    shopId = await sellingShop(tx, productId, actor.shopIds);
    if (!shopId)
      throw new ValidationError(
        'You can add photos only to products your shop sells',
        'PRODUCT_PHOTO_NOT_SOLD',
      );
  }
  if ((await liveCount(tx, productId)) >= PRODUCT_PHOTO_MAX)
    throw new ConflictError(
      `A product can have up to ${String(PRODUCT_PHOTO_MAX)} photos`,
      'PRODUCT_PHOTO_LIMIT',
    );
  return { shopId };
}

/** Before any image work: the product exists, the actor may add, and there is room. */
export async function prepareProductPhoto(
  db: Tx,
  input: { slug: string; actor: PhotoActor },
): Promise<{ productId: string }> {
  const p = await productBySlug(db, input.slug, false);
  await assertCanAdd(db, p.id, input.actor);
  return { productId: p.id };
}

/** Closes gaps so the live photos of a product are at positions 0..n-1 in their current order. */
async function compact(tx: Tx, productId: string): Promise<void> {
  await tx.execute(sql`
    update product_photos p set sort = r.pos
    from (select id, (row_number() over (order by sort, created_at, id) - 1)::int as pos
          from product_photos where product_id = ${productId} and deleted_at is null) r
    where p.id = r.id and p.sort <> r.pos`);
}

/** Add a photo (the keys of the stored copies). Staff photos are approved at once; a shop's wait for review. */
export async function saveProductPhoto(
  db: Tx,
  input: {
    slug: string;
    actor: PhotoActor;
    alt: string;
    altHi: string;
    image: StoredProductImage;
    /** Admin-only: where the picture came from (catalogue import; never shown to customers). */
    photoSource?: string | null;
  },
): Promise<ProductPhotoRow> {
  const { alt, altHi } = assertAlt(input.alt, input.altHi);
  return db.transaction(async (tx) => {
    const p = await productBySlug(tx, input.slug, true);
    const { shopId } = await assertCanAdd(tx, p.id, input.actor);
    const img = input.image;
    const staff = input.actor.kind === 'staff';
    await tx.insert(mediaObjects).values({
      id: img.mediaId,
      ownerKind: 'product_photo',
      ownerId: p.id,
      bucket: img.bucket,
      path: img.path,
      thumbPath: img.thumbPath,
      path800: img.path800,
      width: img.width,
      height: img.height,
      bytes: img.bytes,
      thumbBytes: img.thumbBytes,
      sha256: img.sha256,
      r2StoredAt: img.onR2 === true ? new Date() : null,
      uploadedBy: input.actor.userId,
    });
    const status: ProductPhotoStatus = staff ? 'approved' : 'pending';
    const [row] = await tx
      .insert(productPhotos)
      .values({
        productId: p.id,
        mediaId: img.mediaId,
        path640: img.path640,
        alt,
        altHi,
        sort: await liveCount(tx, p.id),
        lqip: img.lqip,
        photoSource: input.photoSource ?? null,
        width: img.width,
        height: img.height,
        status,
        submittedByShopId: shopId,
        reviewedBy: staff ? input.actor.userId : null,
        reviewedAt: staff ? new Date() : null,
        createdBy: input.actor.userId,
      })
      .returning(COLUMNS);
    if (!row) throw new ConflictError('The photo could not be saved', 'PHOTO_NOT_SAVED');
    await tx.insert(auditLog).values({
      actorUserId: input.actor.userId,
      actorRole: input.actor.kind,
      action: 'product_photo.add',
      entity: 'product',
      entityId: p.id,
      after: { photoId: row.id, status, sort: row.sort, shopId },
    });
    await recordServerEvent(tx, 'product_photo_added', {
      userId: input.actor.userId,
      props: { productId: p.id, photoId: row.id, by: input.actor.kind, status },
    });
    return asRow(row);
  });
}

/**
 * The photos of a product as the actor may see them: staff see every live photo (pending included); a shop must sell
 * the product (else 404) and sees the approved photos and its own pending ones.
 */
export async function listProductPhotos(
  db: Tx,
  input: { slug: string; actor: PhotoActor },
): Promise<{ photos: ProductPhotoRow[]; shopUploadsEnabled: boolean }> {
  const p = await productBySlug(db, input.slug, false);
  const mine = input.actor.kind === 'shop' ? input.actor.shopIds : [];
  if (input.actor.kind === 'shop' && !(await sellingShop(db, p.id, mine)))
    throw new NotFoundError('Product not found');
  const rows = await db
    .select(COLUMNS)
    .from(productPhotos)
    .where(and(eq(productPhotos.productId, p.id), isNull(productPhotos.deletedAt)))
    .orderBy(asc(productPhotos.sort), asc(productPhotos.id));
  const visible =
    input.actor.kind === 'staff'
      ? rows
      : rows.filter(
          (r) =>
            r.status === 'approved' || (r.submittedByShopId !== null && mine.includes(r.submittedByShopId)),
        );
  return { photos: visible.map(asRow), shopUploadsEnabled: await shopPhotoUploadsEnabled(db) };
}

/** Staff: set the order. `ids` must be exactly the product's live photos, each once. */
export async function reorderProductPhotos(
  db: Tx,
  input: { slug: string; ids: readonly string[]; userId: string },
): Promise<ProductPhotoRow[]> {
  return db.transaction(async (tx) => {
    const p = await productBySlug(tx, input.slug, true);
    const current = await tx
      .select({ id: productPhotos.id })
      .from(productPhotos)
      .where(and(eq(productPhotos.productId, p.id), isNull(productPhotos.deletedAt)));
    const want = new Set(input.ids);
    if (
      want.size !== input.ids.length ||
      current.length !== input.ids.length ||
      current.some((c) => !want.has(c.id))
    )
      throw new ValidationError(
        'The order must list each of the product’s photos once',
        'PRODUCT_PHOTO_ORDER',
      );
    const order = input.ids.map((id, ord) => ({ id, ord }));
    await tx.execute(sql`
      update product_photos p set sort = v.ord
      from jsonb_to_recordset(${JSON.stringify(order)}::jsonb) as v(id uuid, ord int)
      where p.id = v.id and p.product_id = ${p.id} and p.sort <> v.ord`);
    await tx.insert(auditLog).values({
      actorUserId: input.userId,
      actorRole: 'staff',
      action: 'product_photo.reorder',
      entity: 'product',
      entityId: p.id,
      after: { ids: [...input.ids] },
    });
    await recordServerEvent(tx, 'product_photos_reordered', {
      userId: input.userId,
      props: { productId: p.id, count: input.ids.length },
    });
    const rows = await tx
      .select(COLUMNS)
      .from(productPhotos)
      .where(and(eq(productPhotos.productId, p.id), isNull(productPhotos.deletedAt)))
      .orderBy(asc(productPhotos.sort), asc(productPhotos.id));
    return rows.map(asRow);
  });
}

/** Staff: edit the alt text of a photo (compare-and-set on `version`). */
export async function updateProductPhotoAlt(
  db: Tx,
  input: { slug: string; photoId: string; version: number; alt: string; altHi: string; userId: string },
): Promise<ProductPhotoRow> {
  const { alt, altHi } = assertAlt(input.alt, input.altHi);
  return db.transaction(async (tx) => {
    const p = await productBySlug(tx, input.slug, true);
    const [row] = await tx
      .update(productPhotos)
      .set({ alt, altHi })
      .where(
        and(
          eq(productPhotos.id, input.photoId),
          eq(productPhotos.productId, p.id),
          isNull(productPhotos.deletedAt),
          eq(productPhotos.version, input.version),
        ),
      )
      .returning(COLUMNS);
    if (!row) {
      const [exists] = await tx
        .select({ id: productPhotos.id })
        .from(productPhotos)
        .where(
          and(
            eq(productPhotos.id, input.photoId),
            eq(productPhotos.productId, p.id),
            isNull(productPhotos.deletedAt),
          ),
        );
      if (!exists) throw new NotFoundError('Photo not found');
      throw new ConflictError('The photo changed; reload and try again', 'STALE_PHOTO');
    }
    await tx.insert(auditLog).values({
      actorUserId: input.userId,
      actorRole: 'staff',
      action: 'product_photo.alt',
      entity: 'product',
      entityId: p.id,
      after: { photoId: row.id },
    });
    return asRow(row);
  });
}

/**
 * Retires the stored image of a removed photo. A pattern picture shared by several products (`attachSharedProductPhoto`,
 * CEAT and MRF imports 2026-11-24) stays while another live photo still uses it: then nothing is deleted (null).
 */
async function releaseMedia(
  tx: Tx,
  mediaId: string,
  now: Date,
): Promise<{ bucket: string; path: string; thumbPath: string; path800: string | null } | null> {
  const [other] = await tx
    .select({ id: productPhotos.id })
    .from(productPhotos)
    .where(and(eq(productPhotos.mediaId, mediaId), isNull(productPhotos.deletedAt)))
    .limit(1);
  if (other) return null;
  const [media] = await tx
    .update(mediaObjects)
    .set({ deletedAt: now })
    .where(eq(mediaObjects.id, mediaId))
    .returning({
      bucket: mediaObjects.bucket,
      path: mediaObjects.path,
      thumbPath: mediaObjects.thumbPath,
      path800: mediaObjects.path800,
    });
  return media ?? null;
}

/**
 * Staff: adds a picture that another product already holds (same stored image, a new photo row) to a product. The
 * catalogue importers use it for pattern pictures that every size of a pattern shares, so one upload serves all sizes.
 */
export async function attachSharedProductPhoto(
  db: Tx,
  input: {
    slug: string;
    actor: PhotoActor;
    alt: string;
    altHi: string;
    photoSource?: string | null;
    /** The photo row of the product that holds the image. */
    fromPhotoId: string;
  },
): Promise<ProductPhotoRow> {
  const { alt, altHi } = assertAlt(input.alt, input.altHi);
  if (input.actor.kind !== 'staff') throw new NotFoundError('Photo not found');
  const actor = input.actor;
  return db.transaction(async (tx) => {
    const p = await productBySlug(tx, input.slug, true);
    const { shopId } = await assertCanAdd(tx, p.id, actor);
    const [src] = await tx
      .select({
        mediaId: productPhotos.mediaId,
        path640: productPhotos.path640,
        width: productPhotos.width,
        height: productPhotos.height,
        lqip: productPhotos.lqip,
      })
      .from(productPhotos)
      .innerJoin(mediaObjects, eq(mediaObjects.id, productPhotos.mediaId))
      .where(
        and(
          eq(productPhotos.id, input.fromPhotoId),
          isNull(productPhotos.deletedAt),
          isNull(mediaObjects.deletedAt),
        ),
      );
    if (!src) throw new NotFoundError('Photo not found');
    const [row] = await tx
      .insert(productPhotos)
      .values({
        productId: p.id,
        mediaId: src.mediaId,
        path640: src.path640,
        alt,
        altHi,
        sort: await liveCount(tx, p.id),
        lqip: src.lqip,
        photoSource: input.photoSource ?? null,
        width: src.width,
        height: src.height,
        status: 'approved',
        submittedByShopId: shopId,
        reviewedBy: actor.userId,
        reviewedAt: new Date(),
        createdBy: actor.userId,
      })
      .returning(COLUMNS);
    if (!row) throw new ConflictError('The photo could not be saved', 'PHOTO_NOT_SAVED');
    await tx.insert(auditLog).values({
      actorUserId: actor.userId,
      actorRole: actor.kind,
      action: 'product_photo.add',
      entity: 'product',
      entityId: p.id,
      after: { photoId: row.id, status: 'approved', sort: row.sort, shopId, sharedFrom: input.fromPhotoId },
    });
    await recordServerEvent(tx, 'product_photo_added', {
      userId: actor.userId,
      props: { productId: p.id, photoId: row.id, by: actor.kind, status: 'approved' },
    });
    return asRow(row);
  });
}

/** Object keys of a photo, for the best-effort delete in Storage after the row is gone. */
export interface RemovedPhotoKeys {
  bucket: string;
  paths: string[];
}

/** Every stored file of a picture: 1600, 320, 640 and, when it has one, 800. */
const storedKeys = (media: { path: string; thumbPath: string; path800: string | null }, path640: string) =>
  media.path800 === null
    ? [media.path, media.thumbPath, path640]
    : [media.path, media.thumbPath, path640, media.path800];

/** Soft delete (audited). Staff any photo; a shop only its own pending one. Returns the keys to delete from Storage. */
export async function removeProductPhoto(
  db: Tx,
  input: { slug: string; photoId: string; actor: PhotoActor },
): Promise<RemovedPhotoKeys> {
  return db.transaction(async (tx) => {
    const p = await productBySlug(tx, input.slug, true);
    const [photo] = await tx
      .select({
        id: productPhotos.id,
        status: productPhotos.status,
        shopId: productPhotos.submittedByShopId,
        mediaId: productPhotos.mediaId,
        path640: productPhotos.path640,
      })
      .from(productPhotos)
      .where(
        and(
          eq(productPhotos.id, input.photoId),
          eq(productPhotos.productId, p.id),
          isNull(productPhotos.deletedAt),
        ),
      )
      .for('update');
    if (!photo) throw new NotFoundError('Photo not found');
    if (input.actor.kind === 'shop') {
      const own = photo.shopId !== null && input.actor.shopIds.includes(photo.shopId);
      if (!own || photo.status !== 'pending') throw new NotFoundError('Photo not found');
    }
    const now = new Date();
    await tx.update(productPhotos).set({ deletedAt: now }).where(eq(productPhotos.id, photo.id));
    const media = await releaseMedia(tx, photo.mediaId, now);
    await compact(tx, p.id);
    await tx.insert(auditLog).values({
      actorUserId: input.actor.userId,
      actorRole: input.actor.kind,
      action: 'product_photo.remove',
      entity: 'product',
      entityId: p.id,
      after: { photoId: photo.id, status: photo.status },
    });
    await recordServerEvent(tx, 'product_photo_removed', {
      userId: input.actor.userId,
      props: { productId: p.id, photoId: photo.id },
    });
    return {
      bucket: media?.bucket ?? '',
      paths: media ? storedKeys(media, photo.path640) : [],
    };
  });
}

/** Staff: approve or refuse a shop's pending photo. A refusal needs a reason code and removes the photo. */
export async function reviewProductPhoto(
  db: Tx,
  input: {
    photoId: string;
    decision: 'approved' | 'rejected';
    reasonCode?: ProductPhotoRejectReason | undefined;
    userId: string;
  },
): Promise<RemovedPhotoKeys | null> {
  if (
    input.decision === 'rejected' &&
    !(input.reasonCode && PRODUCT_PHOTO_REJECT_REASONS.includes(input.reasonCode))
  )
    throw new ValidationError('Choose why the photo is refused', 'PRODUCT_PHOTO_REASON');
  return db.transaction(async (tx) => {
    const [first] = await tx
      .select({ productId: productPhotos.productId })
      .from(productPhotos)
      .where(eq(productPhotos.id, input.photoId));
    if (!first) throw new NotFoundError('Photo not found');
    // Product lock first, like every other photo change.
    await tx.select({ id: products.id }).from(products).where(eq(products.id, first.productId)).for('update');
    const [photo] = await tx
      .select({
        id: productPhotos.id,
        status: productPhotos.status,
        deletedAt: productPhotos.deletedAt,
        mediaId: productPhotos.mediaId,
        path640: productPhotos.path640,
      })
      .from(productPhotos)
      .where(eq(productPhotos.id, input.photoId))
      .for('update');
    if (!photo || photo.deletedAt) throw new NotFoundError('Photo not found');
    if (photo.status !== 'pending')
      throw new ConflictError('This photo was already reviewed', 'PRODUCT_PHOTO_NOT_PENDING');
    const now = new Date();
    let keys: RemovedPhotoKeys | null = null;
    if (input.decision === 'approved') {
      await tx
        .update(productPhotos)
        .set({ status: 'approved', reviewedBy: input.userId, reviewedAt: now })
        .where(eq(productPhotos.id, photo.id));
    } else {
      await tx
        .update(productPhotos)
        .set({
          deletedAt: now,
          reviewedBy: input.userId,
          reviewedAt: now,
          rejectReason: input.reasonCode ?? null,
        })
        .where(eq(productPhotos.id, photo.id));
      const media = await releaseMedia(tx, photo.mediaId, now);
      await compact(tx, first.productId);
      keys = media ? { bucket: media.bucket, paths: storedKeys(media, photo.path640) } : null;
    }
    await tx.insert(auditLog).values({
      actorUserId: input.userId,
      actorRole: 'staff',
      action: `product_photo.${input.decision === 'approved' ? 'approve' : 'reject'}`,
      entity: 'product',
      entityId: first.productId,
      after: { photoId: photo.id, reasonCode: input.reasonCode ?? null },
    });
    await recordServerEvent(tx, 'product_photo_reviewed', {
      userId: input.userId,
      props: {
        productId: first.productId,
        photoId: photo.id,
        decision: input.decision,
        reasonCode: input.reasonCode ?? null,
      },
    });
    return keys;
  });
}

export interface PhotoQueueItem {
  photoId: string;
  productSlug: string;
  productName: string;
  alt: string;
  altHi: string;
  width: number;
  height: number;
  lqip: string | null;
  shopId: string | null;
  shopName: string | null;
  createdAt: Date;
}

/** Pending shop photos, oldest first (the approval queue). Catalogue is global, so no city scope. */
export async function listPhotoQueue(db: Tx, limit = 100): Promise<{ items: PhotoQueueItem[] }> {
  const rows = await db
    .select({
      photoId: productPhotos.id,
      productSlug: products.slug,
      productName: products.name,
      alt: productPhotos.alt,
      altHi: productPhotos.altHi,
      width: productPhotos.width,
      height: productPhotos.height,
      lqip: productPhotos.lqip,
      shopId: productPhotos.submittedByShopId,
      shopName: shops.name,
      createdAt: productPhotos.createdAt,
    })
    .from(productPhotos)
    .innerJoin(products, eq(products.id, productPhotos.productId))
    .leftJoin(shops, eq(shops.id, productPhotos.submittedByShopId))
    .where(and(eq(productPhotos.status, 'pending'), isNull(productPhotos.deletedAt)))
    .orderBy(asc(productPhotos.createdAt), asc(productPhotos.id))
    .limit(limit);
  return { items: rows };
}

export interface ServedProductPhoto {
  /** May the public see it (approved, product live)? A signed preview URL may serve it anyway. */
  approved: boolean;
  bucket: string;
  /** Every size is on Cloudflare R2 (`media_objects.r2_stored_at`, decision 2026-12-08). */
  r2: boolean;
  /** 800 is null for a picture stored before Q-IMG-1 that the backfill has not reached; the route serves 1600. */
  paths: { 320: string; 640: string; 800: string | null; 1600: string };
}

/** The keys behind a photo id for the image route; null for an unknown or removed photo. */
export async function findProductPhotoForServing(
  db: Tx,
  photoId: string,
): Promise<ServedProductPhoto | null> {
  const [r] = rowsOf<{
    status: string;
    product_status: string;
    bucket: string;
    path: string;
    thumb_path: string;
    path640: string;
    path800: string | null;
    r2: boolean;
  }>(
    await db.execute(sql`
      select ph.status, p.status as product_status, m.bucket, m.path, m.thumb_path, ph.path640, m.path800,
        m.r2_stored_at is not null as r2
      from product_photos ph
      join products p on p.id = ph.product_id
      join media_objects m on m.id = ph.media_id
      where ph.id = ${photoId} and ph.deleted_at is null and m.deleted_at is null`),
  );
  if (!r) return null;
  return {
    approved: r.status === 'approved' && r.product_status === 'live',
    bucket: r.bucket,
    r2: r.r2,
    paths: { 320: r.thumb_path, 640: r.path640, 800: r.path800, 1600: r.path },
  };
}

/**
 * Backfill of the 800 px variant (Q-IMG-1, `pnpm db:photos:backfill-800`, runbook `docs/runbooks/photo-backfill-800.md`).
 * The unit of work is the stored picture (`media_objects`), not the photo row: a pattern picture shared by several
 * products is one image with one 800 px copy. Only pictures that a live (not removed) product photo still uses.
 */
export interface PhotoMediaWithout800 {
  mediaId: string;
  bucket: string;
  /** Key of the 1600 px copy (the source; the original upload is never kept). */
  path: string;
  width: number;
  height: number;
  bytes: number;
  /** Every size is on R2 (decision 2026-12-08): the 800 px copy must be written there too. */
  r2: boolean;
}

const WITHOUT_800 = sql`
  m.owner_kind = 'product_photo' and m.path800 is null and m.deleted_at is null
  and exists (select 1 from product_photos ph where ph.media_id = m.id and ph.deleted_at is null)`;

/** One page of pictures still without an 800 px copy, by id (keyset: pass the last id as `after`). Primary key scan. */
export async function listProductPhotoMediaWithout800(
  db: Tx,
  input: { after: string | null; limit: number },
): Promise<PhotoMediaWithout800[]> {
  const after = input.after === null ? sql`` : sql`and m.id > ${input.after}`;
  const rows = rowsOf<{
    id: string;
    bucket: string;
    path: string;
    width: number;
    height: number;
    bytes: number;
    r2: boolean;
  }>(
    await db.execute(sql`
      select m.id, m.bucket, m.path, m.width, m.height, m.bytes, m.r2_stored_at is not null as r2
      from media_objects m
      where ${WITHOUT_800} ${after}
      order by m.id
      limit ${input.limit}`),
  );
  return rows.map((r) => ({
    mediaId: r.id,
    bucket: r.bucket,
    path: r.path,
    width: r.width,
    height: r.height,
    bytes: r.bytes,
    r2: r.r2,
  }));
}

/** What the backfill has left: pictures, the live photos that show them, and the bytes of their 1600 px copies. */
export async function summariseProductPhotoMediaWithout800(
  db: Tx,
): Promise<{ media: number; photos: number; bytes1600: number }> {
  const [r] = rowsOf<{ media: number | string; photos: number | string; bytes: number | string | null }>(
    await db.execute(sql`
      select count(*) as media, coalesce(sum(m.bytes), 0) as bytes,
        coalesce(sum((select count(*) from product_photos ph where ph.media_id = m.id and ph.deleted_at is null)), 0)
          as photos
      from media_objects m
      where ${WITHOUT_800}`),
  );
  return { media: Number(r?.media ?? 0), photos: Number(r?.photos ?? 0), bytes1600: Number(r?.bytes ?? 0) };
}

/**
 * Records the 800 px key of a picture once its file is stored. Conditional (`path800 is null`), so a second run or a
 * parallel one changes nothing and answers false. The CHECK `media_objects_path800_safe` refuses a malformed key; the
 * key must also sit next to the 1600 px copy.
 */
export async function recordProductPhotoPath800(
  db: Tx,
  input: { mediaId: string; path800: string },
): Promise<boolean> {
  const rows = await db
    .update(mediaObjects)
    .set({ path800: input.path800 })
    .where(
      and(
        eq(mediaObjects.id, input.mediaId),
        eq(mediaObjects.ownerKind, 'product_photo'),
        isNull(mediaObjects.path800),
        isNull(mediaObjects.deletedAt),
        sql`${mediaObjects.path} = regexp_replace(${input.path800}, '-800[.]webp$', '.webp')`,
      ),
    )
    .returning({ id: mediaObjects.id });
  if (rows.length === 0) {
    const [m] = await db
      .select({ path: mediaObjects.path })
      .from(mediaObjects)
      .where(eq(mediaObjects.id, input.mediaId));
    if (m && m.path.replace(/\.webp$/, '-800.webp') !== input.path800)
      throw new ValidationError('The 800 px key does not belong to this picture', 'PHOTO_PATH800_MISMATCH');
  }
  return rows.length > 0;
}

/** One audit row per applied backfill run (the per-picture change is the key itself; no person is behind it). */
export async function recordProductPhotoBackfillRun(
  db: Tx,
  counts: { created: number; copied: number; failed: number; bytesAdded: number },
): Promise<void> {
  await db.insert(auditLog).values({
    actorUserId: null,
    actorRole: 'system',
    action: 'product_photo.backfill_800',
    entity: 'product_photo',
    entityId: null,
    after: counts,
    reason: 'Q-IMG-1: 800 px variant for photos stored before it',
  });
}

/**
 * Copy of product photos to Cloudflare R2 (decision 2026-12-08, `pnpm db:photos:copy-to-r2`, runbook
 * `docs/runbooks/photos-to-r2.md`). The unit is the stored picture, like the 800 px backfill: a pattern picture shared by
 * several products is copied once. Only pictures a live (not removed) photo still uses and that are not on R2 yet.
 */
export interface PhotoMediaForR2 {
  mediaId: string;
  /** The Supabase bucket the files are in today. */
  bucket: string;
  /** 1600 px key, its byte size and SHA-256 (recorded at upload; the copy checks the bytes against them). */
  path: string;
  bytes: number;
  sha256: string;
  /** 320 px key and its byte size. */
  thumbPath: string;
  thumbBytes: number;
  /** 640 px key (from a live photo row; shared pictures carry the same key on every row). */
  path640: string;
  /** 800 px key; null for a picture the 800 px backfill has not reached (run it first). */
  path800: string | null;
}

interface MediaForR2Row {
  id: string;
  bucket: string;
  path: string;
  bytes: number;
  sha256: string;
  thumb_path: string;
  thumb_bytes: number;
  path640: string | null;
  path800: string | null;
}

const MEDIA_FOR_R2_COLUMNS = sql`m.id, m.bucket, m.path, m.bytes, m.sha256, m.thumb_path, m.thumb_bytes, m.path800,
  (select ph.path640 from product_photos ph where ph.media_id = m.id and ph.deleted_at is null order by ph.id limit 1)
    as path640`;

/** A picture without a live photo row has no 640 key to copy; the work lists only pick pictures that have one. */
const toMediaForR2 = (r: MediaForR2Row): PhotoMediaForR2[] =>
  r.path640 === null
    ? []
    : [
        {
          mediaId: r.id,
          bucket: r.bucket,
          path: r.path,
          bytes: r.bytes,
          sha256: r.sha256,
          thumbPath: r.thumb_path,
          thumbBytes: r.thumb_bytes,
          path640: r.path640,
          path800: r.path800,
        },
      ];

const NOT_ON_R2 = sql`
  m.owner_kind = 'product_photo' and m.r2_stored_at is null and m.deleted_at is null
  and exists (select 1 from product_photos ph where ph.media_id = m.id and ph.deleted_at is null)`;

/** One page of pictures not yet on R2, by id (keyset: pass the last id as `after`). Primary key scan. */
export async function listProductPhotoMediaNotOnR2(
  db: Tx,
  input: { after: string | null; limit: number },
): Promise<PhotoMediaForR2[]> {
  const after = input.after === null ? sql`` : sql`and m.id > ${input.after}`;
  const rows = rowsOf<MediaForR2Row>(
    await db.execute(sql`
      select ${MEDIA_FOR_R2_COLUMNS}
      from media_objects m
      where ${NOT_ON_R2} ${after}
      order by m.id
      limit ${input.limit}`),
  );
  return rows.flatMap(toMediaForR2);
}

/** What the copy has left: pictures, those still without an 800 px copy, and the known bytes (1600 + 320 copies). */
export async function summariseProductPhotoMediaNotOnR2(
  db: Tx,
): Promise<{ media: number; without800: number; knownBytes: number; onR2: number }> {
  const [r] = rowsOf<{
    media: number | string;
    without800: number | string;
    bytes: number | string | null;
    on_r2: number | string;
  }>(
    await db.execute(sql`
      select count(*) filter (where ${NOT_ON_R2}) as media,
        count(*) filter (where ${NOT_ON_R2} and m.path800 is null) as without800,
        coalesce(sum(m.bytes + m.thumb_bytes) filter (where ${NOT_ON_R2}), 0) as bytes,
        count(*) filter (where m.owner_kind = 'product_photo' and m.deleted_at is null and m.r2_stored_at is not null)
          as on_r2
      from media_objects m
      where m.owner_kind = 'product_photo'`),
  );
  return {
    media: Number(r?.media ?? 0),
    without800: Number(r?.without800 ?? 0),
    knownBytes: Number(r?.bytes ?? 0),
    onR2: Number(r?.on_r2 ?? 0),
  };
}

/**
 * Records that every size of a picture is on R2 and verified. Conditional (`r2_stored_at is null`, keys unchanged
 * since the copy read them), so a second or parallel run changes nothing and answers false. Never touches the
 * Supabase files or `bucket`.
 */
export async function recordProductPhotoOnR2(
  db: Tx,
  input: { mediaId: string; path: string; path800: string | null },
): Promise<boolean> {
  const rows = await db
    .update(mediaObjects)
    .set({ r2StoredAt: new Date() })
    .where(
      and(
        eq(mediaObjects.id, input.mediaId),
        eq(mediaObjects.ownerKind, 'product_photo'),
        eq(mediaObjects.path, input.path),
        input.path800 === null ? isNull(mediaObjects.path800) : eq(mediaObjects.path800, input.path800),
        isNull(mediaObjects.r2StoredAt),
        isNull(mediaObjects.deletedAt),
      ),
    )
    .returning({ id: mediaObjects.id });
  return rows.length > 0;
}

/** A sample of pictures recorded on R2, for the spot check after a copy (`--verify-sample N`). */
export async function sampleProductPhotoMediaOnR2(db: Tx, limit: number): Promise<PhotoMediaForR2[]> {
  const rows = rowsOf<MediaForR2Row>(
    await db.execute(sql`
      select ${MEDIA_FOR_R2_COLUMNS}
      from media_objects m
      where m.owner_kind = 'product_photo' and m.r2_stored_at is not null and m.deleted_at is null
      order by random()
      limit ${limit}`),
  );
  return rows.flatMap(toMediaForR2);
}

/** One audit row per applied copy run (the per-picture change is `r2_stored_at` itself; no person is behind it). */
export async function recordProductPhotoR2CopyRun(
  db: Tx,
  counts: { copied: number; alreadyOnR2: number; failed: number; mismatched: number; bytesCopied: number },
): Promise<void> {
  await db.insert(auditLog).values({
    actorUserId: null,
    actorRole: 'system',
    action: 'product_photo.copy_to_r2',
    entity: 'product_photo',
    entityId: null,
    after: counts,
    reason: 'Decision 2026-12-08: product photos move from Supabase Storage to Cloudflare R2',
  });
}
