import { Star } from 'lucide-react';
import { pehchaanTone } from '@/components/ustaad/common/pehchaan-tones';

/**
 * The level emblem of mechanic mode (spec 23 § 4c, polish 2026-12-09): a round metal disc in the member's level finish
 * (the Pehchaan tag tones: steel, brass, copper, blackened steel) with a star. Decorative: the level is always written
 * next to it, so colour is never the only cue. `sizeClass` sets the diameter (`size-7`, `size-11` …).
 */
export function LevelEmblem({ level, sizeClass }: { level: string; sizeClass: string }) {
  const tone = pehchaanTone(level);
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 rounded-full p-px ${tone.cls.edge} ${sizeClass}`}
    >
      <span
        className={`grid size-full place-items-center rounded-full shadow-[inset_0_1px_0_rgb(255_255_255/0.35)] ${tone.cls.fill}`}
      >
        <Star className="size-1/2" strokeWidth={2.4} fill="currentColor" />
      </span>
    </span>
  );
}
