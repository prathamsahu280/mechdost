'use client';

import { Check, Hourglass, Volume2, VolumeX } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { track } from '@/lib/analytics';
import { formatDate } from '@/lib/format';
import {
  claimCoinsMoment,
  coinsMomentPlays,
  coinsMomentShown,
  markCoinsMomentShown,
  releaseCoinsMoment,
} from '@/lib/coins-moment/arm';
import { setSoundOn, soundOn } from '@/lib/receipt/arm';
import type { CoinsEngine } from './coins-engine';
import s from './coins-moment.module.css';

type Phase = 'waiting' | 'rolling' | 'settled';

/**
 * What a delivered part earned in MechDost Coins (spec 20; founder-approved Coins moment, 2026-12-04, coins v3
 * variant 4; admin switch `orders.coins_earned_animation`). Coins are never money: no rupee amount here, and the usable balance
 * does not change until the unlock date ("On the way +N · usable from …"). The first time the customer sees it the
 * tick in the Delivered pill becomes a coin that rolls into the On the way row (once per part, remembered on the
 * device); with sound only right after their own tap that delivered it. Reload, reduced motion, Save-Data, a 2 GB
 * phone or the switch off: the settled card. The motion and sound load as their own chunk.
 */
export function CoinsEarnedCard({
  code,
  coins,
  pendingCoins,
  availableAt,
  balance,
  switchOn,
}: {
  /** The delivered part's code (one moment per part). */
  code: string;
  coins: number;
  pendingCoins: number;
  availableAt: string;
  balance: number;
  switchOn: boolean;
}) {
  const t = useTranslations('coinsMoment');
  // The shared rule line (spec 20 coinsRule3); the page sends only this one message, not the account namespace.
  const tr = useTranslations();
  const locale = useLocale();
  const num = (n: number) => new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN').format(n);
  // Decided once when the card appears; the 30-second refresh never restarts or cancels it.
  const [plays] = useState(() => coinsMomentPlays({ switchOn, pendingCoins, shown: coinsMomentShown(code) }));
  const [claim] = useState(() => (plays ? claimCoinsMoment(code) : { ctx: null }));
  const [phase, setPhase] = useState<Phase>(plays ? 'waiting' : 'settled');
  const [landed, setLanded] = useState(false);
  const [sound, setSound] = useState<boolean>(() => soundOn());
  const soundRef = useRef(sound);
  const [status, setStatus] = useState('');
  const engine = useRef<CoinsEngine | null>(null);
  /** Ends the roll at once (a tap on the card): the settled card, silent from here. */
  const finish = useRef<(() => void) | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const tick = useRef<HTMLSpanElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLElement>(null);
  const coin = useRef<HTMLSpanElement>(null);
  const rot = useRef<HTMLSpanElement>(null);
  const trackEl = useRef<HTMLSpanElement>(null);
  const chip = useRef<HTMLSpanElement>(null);
  const date = formatDate(availableAt, locale);
  const added = pendingCoins === 0;
  const live = added
    ? t('liveAdded', { earned: coins, balance: num(balance) })
    : t('livePending', { earned: coins, pending: pendingCoins, date, balance: num(balance) });

  const liveRef = useRef(live);
  useEffect(() => {
    liveRef.current = live;
  }, [live]);
  /** One polite message; cleared first so the same words are read again. */
  const timer = useRef<number | null>(null);
  const announce = useCallback(() => {
    setStatus('');
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setStatus(liveRef.current);
    }, 400);
  }, []);
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  // Once per card: the event; when nothing rolls, the announcement only the first time (a revisit stays quiet).
  const reported = useRef(false);
  useEffect(() => {
    if (reported.current) return;
    reported.current = true;
    track('coins_moment_shown', { code, coins, animated: plays, sound: plays && claim.ctx !== null });
    if (!plays && !coinsMomentShown(code)) {
      markCoinsMomentShown(code);
      announce();
    }
  }, [announce, claim.ctx, code, coins, plays]);

  // The customer's own tap just delivered it (demo control further down): bring the card into view for the roll.
  useEffect(() => {
    if (claim.ctx && phase === 'waiting')
      root.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [claim.ctx, phase]);

  // Wait until the card is on screen, then roll once (remembered at the start, so a reload mid-roll is settled).
  useEffect(() => {
    if (phase !== 'waiting' || !root.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        // 60% of the card, or half the screen when the card is taller than that (zoom, small landscape phones).
        const seen = entries.some(
          (e) =>
            e.isIntersecting &&
            (e.intersectionRatio >= 0.6 || e.intersectionRect.height >= window.innerHeight * 0.5),
        );
        if (!seen) return;
        io.disconnect();
        markCoinsMomentShown(code);
        setPhase('rolling');
      },
      { threshold: [0, 0.25, 0.6] },
    );
    io.observe(root.current);
    return () => {
      io.disconnect();
    };
  }, [code, phase]);

  useEffect(() => {
    if (phase !== 'rolling') return;
    let cancelled = false;
    const settle = () => {
      setLanded(true);
      setPhase('settled');
      announce();
      releaseCoinsMoment(code);
    };
    finish.current = () => {
      engine.current?.stop();
      engine.current = null;
      settle();
    };
    import('./coins-engine')
      .then(({ playCoins }) => {
        if (cancelled) return;
        const [stage, tk, ln, tg, cn, rt, tr, ch] = [
          root.current,
          tick.current,
          line.current,
          target.current,
          coin.current,
          rot.current,
          trackEl.current,
          chip.current,
        ];
        if (!stage || !tk || !ln || !tg || !cn || !rt || !tr || !ch) {
          settle();
          return;
        }
        engine.current = playCoins(
          { stage, tick: tk, line: ln, target: tg, coin: cn, rot: rt, track: tr, chip: ch },
          {
            ctx: claim.ctx,
            soundOn: () => soundRef.current,
            onLand: () => {
              setLanded(true);
            },
            onDone: settle,
          },
        );
      })
      .catch(() => {
        if (!cancelled) settle(); // the motion chunk failed to load: the card is complete without it
      });
    return () => {
      cancelled = true;
      finish.current = null;
      engine.current?.stop();
      engine.current = null;
    };
  }, [announce, phase, claim.ctx, code]);

  function toggleSound() {
    const next = !sound;
    setSound(next);
    soundRef.current = next;
    setSoundOn(next);
    if (!next) engine.current?.mute();
    track('coins_moment_sound_toggled', { on: next });
  }

  const before = plays && !landed;
  return (
    <div
      ref={root}
      data-coins-card={code}
      // A tap on the card (not on the Sound switch) while the coin rolls ends it at once: interruptible. A click, not
      // a pointer-down, so a thumb that lands on the card to scroll does not end it.
      onClick={(e) => {
        if (!(e.target instanceof Element && e.target.closest('button'))) finish.current?.();
      }}
      className={`${s.card} mt-5 rounded-tile border border-line-card bg-surface p-4`}
    >
      <p className={s.pill}>
        <span ref={tick} className={s.tick} aria-hidden="true">
          <Check className="size-3.5" strokeWidth={3} />
        </span>
        {t('delivered')}
      </p>
      <div ref={line} className={`${s.coins} mt-4 grid gap-2 pt-3`}>
        <h3 className="font-heading text-base font-extrabold text-ink">{t('title', { coins })}</h3>
        <dl className={`${s.rows} text-sm`}>
          <dt className="text-muted">{t('balance')}</dt>
          <dd className={`${s.value} font-heading text-lg font-extrabold text-ink`}>{num(balance)}</dd>
          {added ? (
            <>
              <dt className="text-muted">{t('usableNow')}</dt>
              <dd className={`${s.value} font-heading text-lg font-extrabold text-success`}>
                <span aria-hidden="true">+{num(coins)}</span>
                <span className="sr-only">{t('count', { coins })}</span>
              </dd>
            </>
          ) : (
            <>
              <dt className={`text-muted ${before ? s.wait : ''}`}>
                <Hourglass aria-hidden="true" className="mr-1 inline size-4 shrink-0 align-[-0.2em]" />
                {t('onTheWay')}
                <small className="block text-xs">{t('usableFrom', { date })}</small>
              </dt>
              <dd
                ref={target}
                className={`${s.value} font-heading text-lg font-extrabold text-accent-soft-text ${before ? s.wait : ''}`}
              >
                <span aria-hidden="true" className={landed ? s.landed : undefined}>
                  +{num(before ? 0 : pendingCoins)}
                </span>
                <span className="sr-only">{t('count', { coins: pendingCoins })}</span>
              </dd>
            </>
          )}
        </dl>
        <p className="text-xs text-muted">{tr('account.coinsRule3')}</p>
      </div>
      {claim.ctx ? (
        <button
          type="button"
          aria-pressed={sound}
          onClick={toggleSound}
          className="press mt-3 inline-flex min-h-11 items-center gap-2 rounded-button border border-line-input bg-surface px-4 text-sm font-bold text-ink hover:border-ink"
        >
          {sound ? (
            <Volume2 aria-hidden="true" className="size-4 shrink-0" />
          ) : (
            <VolumeX aria-hidden="true" className="size-4 shrink-0" />
          )}
          {t('sound')}
        </button>
      ) : null}
      <p role="status" className="sr-only">
        {status}
      </p>
      {plays && phase !== 'settled' ? (
        <>
          <span ref={chip} className={s.chip} aria-hidden="true">
            +{num(pendingCoins)}
          </span>
          <span ref={trackEl} className={s.track} aria-hidden="true" />
          <span ref={coin} className={s.coin} aria-hidden="true">
            <span ref={rot} className={s.rim}>
              <span className={s.face}>
                <span className={`${s.mark} ${s.markShadow}`} />
                <span className={`${s.mark} ${s.markHigh}`} />
                <span className={`${s.mark} ${s.markBody}`} />
              </span>
            </span>
            <span className={s.gloss} />
          </span>
        </>
      ) : null}
    </div>
  );
}
