/**
 * Ustaad of the Month Instagram image (founder 2026-12-08; spec 23 § 9.8): 1080 × 1350 (portrait) or 1080 × 1080
 * (square) PNG, drawn server-side with `next/og` (part of Next, no new dependency) and the brand fonts (OFL, copied in
 * `assets/fonts`). The admin's browser sends its own bearer token; this route forwards it to
 * `GET /v1/admin/ustaad/month/awards/{id}/share`, so the API decides who may see the award (city scope, permission)
 * and whether the name and photo may be used (winner's consent). Nothing is cached or stored here.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { MonthShareDto, type MonthShare } from '@mechdost/shared/ustaad/dto/recognition';
import { recognitionInitials } from '@mechdost/shared/ustaad/recognition';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { MONTH_IMAGE_SIZES, isMonthImageFormat } from '@/lib/ustaad/month-image';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const fonts = Promise.all([
  readFile(join(process.cwd(), 'assets/fonts/manrope-latin-800-normal.woff')),
  readFile(join(process.cwd(), 'assets/fonts/noto-sans-devanagari-devanagari-700-normal.woff')),
]);

const NAVY = '#101f34';
const ACCENT = '#ea5728';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function share(auth: string, awardId: string): Promise<MonthShare | number> {
  const base = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
  if (!base) return 503;
  const res = await fetch(`${base}/v1/admin/ustaad/month/awards/${awardId}/share`, {
    headers: { Authorization: auth },
    cache: 'no-store',
  });
  if (!res.ok) return res.status;
  const parsed = MonthShareDto.safeParse(await res.json());
  return parsed.success ? parsed.data : 502;
}

/** The media origins a signed photo URL may point at (R2 / Supabase Storage; the same list the CSP uses). */
function mediaOrigins(): Set<string> {
  const list = [
    ...(process.env.NEXT_PUBLIC_USTAAD_MEDIA_ORIGINS ?? '').split(','),
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  ];
  const out = new Set<string>();
  for (const raw of list) {
    try {
      const u = new URL(raw.trim());
      if (u.protocol === 'https:') out.add(u.origin);
    } catch {
      // Not a URL: skipped.
    }
  }
  return out;
}

/** A photo only from the API's short-lived signed URL on a media origin; no redirects, 5 s at most. */
async function photoData(url: string | null): Promise<string | null> {
  if (!url?.startsWith('https://')) return null;
  let origin: string;
  try {
    origin = new URL(url).origin;
  } catch {
    return null;
  }
  if (!mediaOrigins().has(origin)) return null;
  try {
    const res = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000) });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !/^image\/(jpeg|webp|png)$/.test(type)) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > 4_000_000) return null;
    return `data:${type};base64,${bytes.toString('base64')}`;
  } catch {
    return null;
  }
}

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const awardId = url.searchParams.get('award') ?? '';
  const format = url.searchParams.get('format');
  const auth = req.headers.get('authorization') ?? '';
  if (!UUID.test(awardId) || !isMonthImageFormat(format)) return new Response(null, { status: 400 });
  if (!auth.startsWith('Bearer ')) return new Response(null, { status: 401 });
  const s = await share(auth, awardId);
  if (typeof s === 'number') return new Response(null, { status: s === 401 || s === 403 ? s : 404 });
  const size = MONTH_IMAGE_SIZES[format];
  const [latin, deva] = await fonts;
  const photo = await photoData(s.photoUrl);
  const nameHi = s.shownNameHi ?? null;
  const city = s.city.name;
  const cityHi = s.city.nameHi ?? s.city.name;
  const tall = format === 'portrait';
  const initials = recognitionInitials(s.shownName).replaceAll('.', '').replaceAll(' ', '').slice(0, 3);

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: NAVY,
        color: '#ffffff',
        padding: 80,
        fontFamily: 'Manrope, Noto Sans Devanagari',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', fontSize: 40, color: ACCENT }}>{hi.ustaad.month.image_kicker}</div>
        <div style={{ display: 'flex', fontSize: 64, lineHeight: 1.1 }}>{en.ustaad.month.image_kicker}</div>
        <div style={{ display: 'flex', fontSize: 34, color: '#c9d3e0' }}>{`${s.monthNameEn} · ${city}`}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 48, flexDirection: tall ? 'column' : 'row' }}>
        <div
          style={{
            display: 'flex',
            width: tall ? 360 : 300,
            height: tall ? 360 : 300,
            borderRadius: 9999,
            border: `12px solid ${ACCENT}`,
            backgroundColor: '#1d3150',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            fontSize: 120,
          }}
        >
          {photo ? (
            // satori draws a plain <img> into the PNG (next/image does not apply here).
            <img
              src={photo}
              width={tall ? 336 : 276}
              height={tall ? 336 : 276}
              style={{ objectFit: 'cover' }}
              alt=""
            />
          ) : (
            initials
          )}
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            alignItems: tall ? 'center' : 'flex-start',
          }}
        >
          <div
            style={{ display: 'flex', fontSize: 72, lineHeight: 1.1, textAlign: tall ? 'center' : 'left' }}
          >
            {s.shownName}
          </div>
          {nameHi ? <div style={{ display: 'flex', fontSize: 52 }}>{nameHi}</div> : null}
          <div
            style={{ display: 'flex', fontSize: 36, color: '#c9d3e0' }}
          >{`${s.monthNameHi} · ${cityHi}`}</div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', fontSize: 34 }}>{hi.ustaad.month.image_thanks}</div>
        <div style={{ display: 'flex', fontSize: 30, color: '#c9d3e0' }}>{en.ustaad.month.image_thanks}</div>
        <div style={{ display: 'flex', fontSize: 44, color: ACCENT, marginTop: 16 }}>MechDost</div>
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: 'Manrope', data: latin, weight: 800, style: 'normal' },
        { name: 'Noto Sans Devanagari', data: deva, weight: 700, style: 'normal' },
      ],
      // Lowercase: next/og sets `cache-control` (public, immutable, a year) and spreads ours over it (review 2026-12-08).
      headers: { 'cache-control': 'private, no-store' },
    },
  );
}
