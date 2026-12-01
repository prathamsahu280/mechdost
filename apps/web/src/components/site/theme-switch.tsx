'use client';

import { Moon, Sun } from 'lucide-react';
import { useEffect } from 'react';
import { applySavedTheme, toggleTheme, useTheme } from '@/lib/theme-client';

/**
 * The light/dark switch for screens that have no site footer (Mechanic Network, My Garage; founder 2026-12-01). It
 * is the footer toggle's logic (`theme-client.ts`: `<html data-theme>` + the saved choice the pre-paint script
 * reads), in two shapes: a labelled settings row (`ThemeRow`) and a compact icon button (`ThemeIconButton`).
 */

/** Settings row for My choices: label, one-line hint and a real switch. */
export function ThemeRow({ label, hint, track }: { label: string; hint: string; track: string }) {
  const theme = useTheme();
  useEffect(() => {
    applySavedTheme();
  }, []);
  return (
    <label className="u-switch-row">
      <span>
        {label}
        <small>{hint}</small>
      </span>
      <input
        type="checkbox"
        role="switch"
        name="theme"
        className="u-switch"
        checked={theme === 'dark'}
        onChange={toggleTheme}
        data-track={track}
      />
    </label>
  );
}

/** Compact icon button (44 px minimum): moon in light, sun in dark (CSS-swapped, so hydration always matches). */
export function ThemeIconButton({
  label,
  track,
  className,
}: {
  label: string;
  track: string;
  className: string;
}) {
  const theme = useTheme();
  useEffect(() => {
    applySavedTheme();
  }, []);
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={theme === null ? undefined : theme === 'dark'}
      data-track={track}
      className={className}
    >
      <Moon aria-hidden="true" className="theme-icon-moon size-5" />
      <Sun aria-hidden="true" className="theme-icon-sun size-5" />
    </button>
  );
}
