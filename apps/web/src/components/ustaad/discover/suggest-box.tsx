'use client';

import { BadgeCheck, Hash, Search, Wrench } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useId,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { track } from '@/lib/analytics';
import { localePath } from '@/lib/locale-path';
import { socialClient, type DiscoverSuggest } from '@/lib/ustaad/messages-api';
import {
  SUGGEST_DEBOUNCE_MS,
  SUGGEST_MIN_CHARS,
  buildOptions,
  comboReducer,
  comboStart,
  splitMatch,
  type SuggestOption,
} from '@/lib/ustaad/suggest';
import { fieldClass, useCodeLabel } from '../common';
import { Avatar, useMemberName } from '../messages/shared';
import { DictateButton } from '../media/dictate-button';

type Answer =
  | { state: 'idle' }
  | { state: 'loading'; previous: DiscoverSuggest | null }
  | { state: 'ok'; q: string; data: DiscoverSuggest }
  | { state: 'error' };

const row =
  'flex min-h-12 w-full cursor-pointer items-center gap-3 overflow-hidden px-3 py-2 text-left text-[15px] text-ink aria-selected:bg-surface-alt';

/** The typed part of a name, marked (a sound-alike or typo match shows the name plain). */
function Marked({ text, typed }: { text: string; typed: string }) {
  const { before, match, after } = splitMatch(text, typed);
  return (
    <>
      {before}
      {match ? <mark className="rounded-lg bg-accent-soft px-0.5 text-accent-soft-text">{match}</mark> : null}
      {after}
    </>
  );
}

/**
 * The Discover search field as a WAI-ARIA combobox (founder 2026-12-01: "the discover section search for mechanics
 * should have autocomplete too"). From two characters, after a 200 ms pause, up to 6 mechanics (name, level, area, top
 * speciality) plus matching work words and tags appear in a list that floats over the page (so nothing below moves);
 * the last row, "See all results", runs the full search the form already does. Up/Down/Enter/Escape and tap work; the
 * field is still a plain search input inside the form, so Enter without a highlighted row and the Search button submit
 * as before. The typed text is never sent to analytics.
 */
export function SuggestInput({
  id,
  hintId,
  defaultValue,
  placeholder,
  label,
  children,
}: {
  id: string;
  hintId: string;
  defaultValue: string;
  placeholder: string;
  /** The field's visible label (names the Speak button). */
  label: string;
  /** The submit button, beside the field. */
  children: ReactNode;
}) {
  const t = useTranslations('ustaad.discover');
  const locale = useLocale();
  const router = useRouter();
  const [value, setValue] = useState(defaultValue);
  const [combo, dispatch] = useReducer(comboReducer, comboStart);
  const [answer, setAnswer] = useState<Answer>({ state: 'idle' });
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shown = useRef(false);
  const typed = value.trim();
  const long = typed.length >= SUGGEST_MIN_CHARS;
  const data =
    answer.state === 'ok' && answer.q === typed
      ? answer.data
      : answer.state === 'loading'
        ? answer.previous
        : null;
  const options = buildOptions(data);
  const optionId = (i: number) => `${listId}-o${String(i)}`;
  const active = combo.active >= 0 && combo.active < options.length ? combo.active : -1;
  const expanded = combo.open && long;

  const ask = useCallback(
    (q: string) => {
      seq.current += 1;
      const mine = seq.current;
      setAnswer((a) => ({
        state: 'loading',
        previous: a.state === 'ok' ? a.data : a.state === 'loading' ? a.previous : null,
      }));
      socialClient(locale)
        .then((c) => c.suggest(q.slice(0, 40)))
        .then((r) => {
          if (mine !== seq.current) return;
          setAnswer(r.ok ? { state: 'ok', q, data: r.data } : { state: 'error' });
        })
        .catch(() => {
          if (mine === seq.current) setAnswer({ state: 'error' });
        });
    },
    [locale],
  );

  useEffect(
    () => () => {
      seq.current += 1;
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // A drop of the highlight when the list gets shorter.
  useEffect(() => {
    dispatch({ type: 'results', count: options.length });
  }, [options.length]);

  // One `ustaad_discover_suggest_shown` each time the list opens with an answer (counts only, never the text).
  useEffect(() => {
    if (!expanded) {
      shown.current = false;
      return;
    }
    if (answer.state !== 'ok' || shown.current) return;
    shown.current = true;
    track('ustaad_discover_suggest_shown', {
      members: answer.data.members.length,
      works: answer.data.works.length,
      tags: answer.data.tags.length,
    });
  }, [expanded, answer]);

  function onChange(next: string) {
    setValue(next);
    const q = next.trim();
    const isLong = q.length >= SUGGEST_MIN_CHARS;
    dispatch({ type: 'typed', long: isLong });
    if (timer.current) clearTimeout(timer.current);
    if (!isLong) {
      seq.current += 1;
      setAnswer({ state: 'idle' });
      return;
    }
    timer.current = setTimeout(() => {
      ask(q);
    }, SUGGEST_DEBOUNCE_MS);
  }

  function pick(i: number) {
    const o: SuggestOption | undefined = options[i];
    if (!o) return;
    track('ustaad_discover_suggest_picked', { kind: o.kind, position: i + 1 });
    dispatch({ type: 'close' });
    if (o.kind === 'all') {
      inputRef.current?.form?.requestSubmit();
    } else if (o.kind === 'member') {
      router.push(localePath(`/ustaad/u/${encodeURIComponent(o.member.handle)}`, locale));
    } else if (o.kind === 'work') {
      router.push(localePath(`/ustaad/discover?work=${encodeURIComponent(o.code)}`, locale));
    } else {
      router.push(localePath(`/ustaad/tags/${encodeURIComponent(o.tag.slug)}`, locale));
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' && long) {
      e.preventDefault();
      if (!combo.open && answer.state === 'idle') ask(typed);
      dispatch({ type: 'down', count: options.length });
    } else if (e.key === 'ArrowUp' && long) {
      e.preventDefault();
      dispatch({ type: 'up', count: options.length });
    } else if (e.key === 'Enter' && expanded && active >= 0) {
      e.preventDefault();
      pick(active);
    } else if (e.key === 'Escape' && combo.open) {
      e.preventDefault();
      dispatch({ type: 'escape' });
    }
  }

  const capped = data?.capped === true;
  const empty = data !== null && !capped && data.members.length + data.works.length + data.tags.length === 0;
  const status = !expanded
    ? ''
    : answer.state === 'error'
      ? t('suggestError')
      : data === null
        ? t('suggestLoading')
        : capped
          ? t('suggestCapped')
          : empty
            ? t('suggestNone')
            : t('suggestCount', { n: options.length - 1 });

  return (
    <div className="relative flex flex-wrap gap-2">
      <input
        ref={inputRef}
        id={id}
        name="q"
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        aria-describedby={hintId}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={60}
        enterKeyHint="search"
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          dispatch({ type: 'close' });
        }}
        onFocus={() => {
          if (long && data !== null) dispatch({ type: 'typed', long: true });
        }}
        // w-0: the field takes the row left by the button and adds no width of its own (audit 2026-11-29: its
        // built-in width pushed the page 24 px sideways at 320 px).
        className={`${fieldClass} w-0 min-w-0 flex-1`}
      />
      {/* Voice first (founder 2026-12-08): say the name or area; the words fill the box and the list opens. */}
      <DictateButton
        variant="round"
        value={value}
        onChange={onChange}
        fieldRef={inputRef}
        fieldId={id}
        fieldLabel={label}
        screen="search"
        maxLength={60}
      />
      {children}
      <p role="status" className="sr-only">
        {status}
      </p>
      {expanded ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={t('suggestLabel')}
          // The list floats over the page, so opening, loading or closing it never moves anything below the field.
          className="absolute top-full right-0 left-0 z-30 mt-1 max-h-[min(24rem,60vh)] overflow-y-auto rounded-2xl border border-line-card bg-surface py-1 shadow-card"
          // Pressing a row must not take focus from the field (it would close the list before the tap lands).
          onMouseDown={(e) => {
            e.preventDefault();
          }}
        >
          {data === null && answer.state !== 'error' ? (
            <li role="presentation" className="min-h-12 px-3 py-3 text-[15px] text-muted">
              {t('suggestLoading')}
            </li>
          ) : null}
          {answer.state === 'error' ? (
            <li role="presentation" className="min-h-12 px-3 py-3 text-[15px] text-ink">
              {t('suggestError')}
            </li>
          ) : null}
          {capped ? (
            <li role="presentation" className="grid min-h-12 gap-1 px-3 py-3">
              <span className="text-[15px] font-bold text-ink">{t('suggestCapped')}</span>
              <span className="text-sm text-muted">{t('suggestCappedHint')}</span>
            </li>
          ) : null}
          {empty ? (
            <li role="presentation" className="grid min-h-12 gap-1 px-3 py-3">
              <span className="text-[15px] font-bold text-ink">{t('suggestNone')}</span>
              <span className="text-sm text-muted">{t('suggestNoneHint')}</span>
            </li>
          ) : null}
          {options.map((o, i) => (
            <li
              key={o.key}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              className={row}
              onMouseMove={() => {
                if (i !== active) dispatch({ type: 'hover', index: i });
              }}
              onClick={() => {
                pick(i);
              }}
            >
              <Option o={o} typed={typed} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Option({ o, typed }: { o: SuggestOption; typed: string }) {
  const t = useTranslations('ustaad.discover');
  const l = useTranslations('ustaad.labels');
  const msg = useTranslations('ustaad.messages');
  const locale = useLocale();
  const label = useCodeLabel();
  const memberName = useMemberName();
  if (o.kind === 'all')
    return (
      <>
        <Search aria-hidden="true" className="size-5 shrink-0 text-accent-soft-text" />
        <span className="min-w-0 font-bold break-words">{t('suggestAll', { q: typed })}</span>
      </>
    );
  if (o.kind === 'work')
    return (
      <>
        <Wrench aria-hidden="true" className="size-5 shrink-0 text-accent-soft-text" />
        <span className="min-w-0 flex-1 break-words">
          {t('suggestWork', { work: label(o.code) ?? o.code })}
        </span>
        <span className="shrink-0 text-sm text-muted">{t('suggestKindWork')}</span>
      </>
    );
  if (o.kind === 'tag')
    return (
      <>
        <Hash aria-hidden="true" className="size-5 shrink-0 text-accent-soft-text" />
        <span className="min-w-0 flex-1 break-words">
          {t('suggestTag', { tag: locale === 'hi' ? o.tag.nameHi : o.tag.nameEn })}
        </span>
        <span className="shrink-0 text-sm text-muted">{t('suggestKindTag')}</span>
      </>
    );
  const m = o.member;
  const name = memberName(m);
  const area = locale === 'hi' && m.areaLabelHi ? m.areaLabelHi : m.areaLabel;
  const work = label(m.topSpeciality);
  return (
    <>
      <Avatar name={name} />
      <span className="grid min-w-0 flex-1 gap-1">
        <span className="flex flex-wrap items-center gap-x-2">
          <span data-user-content className="font-heading font-extrabold break-words">
            <Marked text={name} typed={typed} />
          </span>
          {m.verified ? (
            <BadgeCheck aria-label={msg('verified')} role="img" className="size-4 shrink-0 text-success" />
          ) : null}
          <span className="rounded-full bg-accent-soft px-2 text-xs font-bold text-accent-soft-text">
            {l(`lvl_${m.level}`)}
          </span>
        </span>
        <span className="text-sm break-words text-muted">
          <span data-user-content>{area}</span>
          {work ? ` · ${work}` : ''}
        </span>
      </span>
    </>
  );
}
