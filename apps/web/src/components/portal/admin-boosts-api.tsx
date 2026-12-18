'use client';

import {
  BOOST_REASONS,
  BOOST_WEIGHT_MAX,
  ProductBoostDto,
  ProductBoostCityListDto,
  ProductBoostListDto,
  type BoostKind,
  type BoostReason,
  type ProductBoost,
} from '@mechdost/shared/product-boosts';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState, type SyntheticEvent } from 'react';
import { adminApi } from '@/lib/admin-api';
import { useDisclosureFocus } from '@/lib/use-disclosure-focus';
import { KindChoice, ProductPicker } from './admin-reco-api';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';
import { adminCard } from './admin-ui';

interface Picked {
  id: string;
  name: string;
  nameHi: string | null;
}
interface City {
  id: string;
  code: string;
  name: string;
}
interface Form {
  id: string | null;
  version: number;
  product: Picked | null;
  cityId: string;
  kind: BoostKind;
  weight: string;
  sponsored: boolean;
  sponsorNote: string;
  startsAt: string;
  endsAt: string;
  reasonCode: BoostReason;
  note: string;
}
type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ok'; boosts: ProductBoost[] };
type Said = { tone: 'ok' | 'error'; text: string } | null;

const KNOWN_ERRORS = ['STALE_BOOST', 'PIN_LIMIT', 'UNKNOWN_PRODUCT', 'BOOST_INVALID'] as const;

/** `datetime-local` value (browser clock) of a moment. */
const toLocalInput = (d: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const blankForm = (): Form => {
  const now = new Date();
  return {
    id: null,
    version: 1,
    product: null,
    cityId: '',
    kind: 'boost',
    weight: '50',
    sponsored: false,
    sponsorNote: '',
    startsAt: toLocalInput(now),
    endsAt: toLocalInput(new Date(now.getTime() + 7 * 86_400_000)),
    reasonCode: 'promotion',
    note: '',
  };
};

/**
 * Admin -> Catalogue -> Product ranking (spec 02 "Boosts and Sponsored", founder 2026-12-18; real sign-in builds). Needs
 * `products:publish`; the API checks it again. A boost lifts a product in the search order and a pin holds it at the top
 * of its category for a period; a paid placement shows a "Sponsored" tag to customers. Edits carry the version shown.
 * Created inline (no modal); one primary action.
 */
export function AdminBoostsApi() {
  const t = useTranslations('adminBoosts');
  const locale = useLocale();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [cities, setCities] = useState<City[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [said, setSaid] = useState<Said>(null);
  const [working, setWorking] = useState(false);
  const base = useId();
  const [invalid, setInvalid] = useState<string | null>(null);
  const field = (name: string) => `${base}-${name}`;
  useDisclosureFocus(form ? (form.id ? `boost-${form.id}` : 'boost-new') : null, 'boost-new');

  const reload = useCallback(async () => {
    const res = await adminApi(locale, '/admin/product-boosts', ProductBoostListDto);
    setLoad(res.ok ? { kind: 'ok', boosts: res.data.boosts } : { kind: 'error' });
  }, [locale]);
  useEffect(() => {
    void reload();
    void adminApi(locale, '/admin/product-boosts/cities', ProductBoostCityListDto).then((res) => {
      if (res.ok) setCities(res.data.cities);
    });
  }, [locale, reload]);

  const name = (p: { name: string; nameHi: string | null }) =>
    locale === 'hi' && p.nameHi ? p.nameHi : p.name;
  const when = (iso: string) =>
    new Date(iso).toLocaleString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  const errorText = (code: string) =>
    (KNOWN_ERRORS as readonly string[]).includes(code)
      ? t(`err_${code}` as 'err_STALE_BOOST')
      : t('err_other');

  function refuse(fieldId: string, text: string) {
    setSaid(null);
    setInvalid(fieldId);
    window.requestAnimationFrame(() => {
      setSaid({ tone: 'error', text });
      document.getElementById(fieldId)?.focus();
    });
  }

  async function save(e: SyntheticEvent) {
    e.preventDefault();
    if (!form) return;
    setInvalid(null);
    if (!form.product) {
      refuse(field('product'), t('err_product'));
      return;
    }
    const startsAt = new Date(form.startsAt);
    const endsAt = new Date(form.endsAt);
    if (!(endsAt.getTime() > startsAt.getTime())) {
      refuse(field('endsAt'), t('err_window'));
      return;
    }
    if (form.sponsored && form.sponsorNote.trim().length < 2) {
      refuse(field('sponsorNote'), t('err_sponsor'));
      return;
    }
    setWorking(true);
    setSaid(null);
    const boost = {
      productId: form.product.id,
      cityId: form.cityId === '' ? null : form.cityId,
      kind: form.kind,
      weight: form.kind === 'pin' ? BOOST_WEIGHT_MAX : Number(form.weight),
      sponsored: form.sponsored,
      sponsorNote: form.sponsored ? form.sponsorNote.trim() : null,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      reasonCode: form.sponsored ? ('sponsored' as const) : form.reasonCode,
      note: form.note.trim() === '' ? null : form.note.trim(),
    };
    const res = form.id
      ? await adminApi(locale, `/admin/product-boosts/${form.id}`, ProductBoostDto, {
          method: 'PATCH',
          body: { version: form.version, boost },
        })
      : await adminApi(locale, '/admin/product-boosts', ProductBoostDto, { method: 'POST', body: boost });
    setWorking(false);
    if (!res.ok) {
      setSaid({ tone: 'error', text: errorText(res.code) });
      return;
    }
    setForm(null);
    setSaid({ tone: 'ok', text: t('saved') });
    await reload();
  }

  async function endNow(b: ProductBoost) {
    setWorking(true);
    setSaid(null);
    const res = await adminApi(
      locale,
      `/admin/product-boosts/${b.id}?version=${String(b.version)}`,
      { safeParse: (v: unknown) => ({ success: true as const, data: v }) },
      { method: 'DELETE' },
    );
    setWorking(false);
    if (!res.ok) {
      setSaid({ tone: 'error', text: errorText(res.code) });
      return;
    }
    setSaid({ tone: 'ok', text: t('ended') });
    await reload();
    document.getElementById(field('title'))?.focus();
  }

  const edit = (b: ProductBoost) => {
    setSaid(null);
    setForm({
      id: b.id,
      version: b.version,
      product: { id: b.product.id, name: b.product.name, nameHi: b.product.nameHi },
      cityId: b.city?.id ?? '',
      kind: b.kind,
      weight: String(b.weight),
      sponsored: b.sponsored,
      sponsorNote: b.sponsorNote ?? '',
      startsAt: toLocalInput(new Date(b.startsAt)),
      endsAt: toLocalInput(new Date(b.endsAt)),
      reasonCode: b.reasonCode,
      note: b.note ?? '',
    });
  };

  const groups =
    load.kind === 'ok'
      ? (
          [
            ['active', t('groupActive')],
            ['upcoming', t('groupUpcoming')],
            ['ended', t('groupEnded')],
          ] as const
        ).map(([status, label]) => ({
          status,
          label,
          rows: load.boosts.filter((b) => b.status === status),
        }))
      : [];

  return (
    <section aria-labelledby={field('title')} className={`${adminCard} space-y-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={field('title')} tabIndex={-1} className="font-heading text-lg font-extrabold text-ink">
            {t('title')}
          </h2>
          <p className="mt-1 max-w-prose text-sm text-muted">{t('intro')}</p>
        </div>
        {!form ? (
          <button
            data-disclosure-trigger="boost-new"
            data-track="admin_boost_new"
            type="button"
            onClick={() => {
              setSaid(null);
              setForm(blankForm());
            }}
            className={portalPrimary}
          >
            {t('new')}
          </button>
        ) : null}
      </div>

      {form ? (
        <form onSubmit={(e) => void save(e)} className="space-y-3 rounded-tile border border-line-card p-4">
          <div className="grid gap-3 tab:grid-cols-2">
            <div className="tab:col-span-2">
              <ProductPicker
                id={field('product')}
                invalid={invalid === field('product')}
                picked={form.product}
                onPick={(v) => {
                  setForm({ ...form, product: v });
                }}
              />
            </div>
            <div>
              <label htmlFor={field('city')} className="text-sm font-bold text-ink">
                {t('city')}
              </label>
              <select
                id={field('city')}
                value={form.cityId}
                onChange={(e) => {
                  setForm({ ...form, cityId: e.target.value });
                }}
                className={portalField}
              >
                <option value="">{t('allCities')}</option>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-bold text-ink">{t('kind')}</legend>
              <KindChoice
                name={field('kind')}
                firstField={form.id ? `boost-${form.id}` : 'boost-new'}
                value={form.kind}
                options={[
                  ['boost', t('kindBoost')],
                  ['pin', t('kindPin')],
                ]}
                onChange={(v) => {
                  setForm({ ...form, kind: v });
                }}
              />
            </fieldset>
            {form.kind === 'boost' ? (
              <div>
                <label htmlFor={field('weight')} className="text-sm font-bold text-ink">
                  {t('weight')}
                </label>
                <input
                  id={field('weight')}
                  required
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={BOOST_WEIGHT_MAX}
                  value={form.weight}
                  onChange={(e) => {
                    setForm({ ...form, weight: e.target.value });
                  }}
                  className={portalField}
                />
              </div>
            ) : null}
            <p className="text-[13px] text-muted tab:self-end">{t('weightHelp')}</p>
            <div>
              <label htmlFor={field('startsAt')} className="text-sm font-bold text-ink">
                {t('startsAt')}
              </label>
              <input
                id={field('startsAt')}
                required
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => {
                  setForm({ ...form, startsAt: e.target.value });
                }}
                className={portalField}
              />
            </div>
            <div>
              <label htmlFor={field('endsAt')} className="text-sm font-bold text-ink">
                {t('endsAt')}
              </label>
              <input
                id={field('endsAt')}
                required
                type="datetime-local"
                aria-invalid={invalid === field('endsAt') || undefined}
                value={form.endsAt}
                onChange={(e) => {
                  setForm({ ...form, endsAt: e.target.value });
                }}
                className={portalField}
              />
            </div>
            <label className="flex min-h-11 items-center gap-3 text-sm font-bold text-ink tab:col-span-2">
              <input
                type="checkbox"
                checked={form.sponsored}
                onChange={(e) => {
                  setForm({ ...form, sponsored: e.target.checked });
                }}
                className="size-6 shrink-0 accent-[var(--color-accent-button)]"
              />
              {t('sponsored')}
            </label>
            {form.sponsored ? (
              <div className="tab:col-span-2">
                <label htmlFor={field('sponsorNote')} className="text-sm font-bold text-ink">
                  {t('sponsorNote')}
                </label>
                <input
                  id={field('sponsorNote')}
                  required
                  minLength={2}
                  maxLength={200}
                  aria-invalid={invalid === field('sponsorNote') || undefined}
                  value={form.sponsorNote}
                  onChange={(e) => {
                    setForm({ ...form, sponsorNote: e.target.value });
                  }}
                  className={portalField}
                />
              </div>
            ) : (
              <div>
                <label htmlFor={field('reason')} className="text-sm font-bold text-ink">
                  {t('reason')}
                </label>
                <select
                  id={field('reason')}
                  value={form.reasonCode}
                  onChange={(e) => {
                    setForm({ ...form, reasonCode: e.target.value as BoostReason });
                  }}
                  className={portalField}
                >
                  {BOOST_REASONS.filter((r) => r !== 'sponsored').map((r) => (
                    <option key={r} value={r}>
                      {t(`reason_${r}` as 'reason_other')}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="tab:col-span-2">
              <label htmlFor={field('note')} className="text-sm font-bold text-ink">
                {t('note')}
              </label>
              <input
                id={field('note')}
                maxLength={300}
                value={form.note}
                onChange={(e) => {
                  setForm({ ...form, note: e.target.value });
                }}
                className={portalField}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={working} data-track="admin_boost_save" className={portalPrimary}>
              {t('save')}
            </button>
            <button
              data-panel-cancel={form.id ? `boost-${form.id}` : 'boost-new'}
              data-track="admin_boost_cancel"
              type="button"
              onClick={() => {
                setForm(null);
                setSaid(null);
              }}
              className={portalQuiet}
            >
              {t('cancel')}
            </button>
          </div>
        </form>
      ) : null}

      <p
        role="status"
        aria-live="polite"
        className={`min-h-5 text-sm ${said?.tone === 'error' ? 'font-bold text-error' : 'text-muted'}`}
      >
        {said?.text ?? ''}
      </p>

      {load.kind === 'loading' ? <div className="skeleton h-24 rounded-card" aria-hidden="true" /> : null}
      {load.kind === 'error' ? (
        <p role="alert" className="text-sm font-bold text-error">
          {t('loadError')}
        </p>
      ) : null}
      {load.kind === 'ok' && load.boosts.length === 0 ? (
        <p className="text-sm text-muted">{t('empty')}</p>
      ) : null}
      {groups
        .filter((g) => g.rows.length > 0)
        .map((g) => (
          <div key={g.status}>
            <h3 className="text-sm font-extrabold text-ink">{g.label}</h3>
            <ul className="divide-y divide-line">
              {g.rows.map((b) => {
                const pname = name(b.product);
                return (
                  <li
                    key={b.id}
                    className="flex flex-col gap-2 py-3 tab:flex-row tab:items-center tab:justify-between"
                  >
                    <div className="min-w-0">
                      <p data-user-content lang={locale} className="text-sm font-bold text-ink">
                        {pname}
                        {b.sponsored ? ` · ${t('lineSponsored')}` : ''}
                      </p>
                      <p className="text-[13px] text-muted">
                        {t('line', {
                          kind:
                            b.kind === 'pin' ? t('kindShortPin') : t('kindShortBoost', { weight: b.weight }),
                          city: b.city?.name ?? t('allCities'),
                          from: when(b.startsAt),
                          to: when(b.endsAt),
                        })}
                      </p>
                    </div>
                    {g.status !== 'ended' ? (
                      <div className="flex gap-2">
                        <button
                          data-disclosure-trigger={`boost-${b.id}`}
                          data-track="admin_boost_edit"
                          type="button"
                          aria-label={t('editNamed', { name: pname })}
                          onClick={() => {
                            edit(b);
                          }}
                          className={portalQuiet}
                        >
                          {t('edit')}
                        </button>
                        <button
                          type="button"
                          data-track="admin_boost_end"
                          aria-label={t('endNamed', { name: pname })}
                          disabled={working}
                          onClick={() => void endNow(b)}
                          className={portalQuiet}
                        >
                          {t('end')}
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
    </section>
  );
}
