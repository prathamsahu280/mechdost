'use client';

import Link from 'next/link';
import { INTENT } from '@/lib/intent-link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type RefObject,
} from 'react';
import { avatarMark, sessionSnapshot, useSession, type DemoRole } from '@/demo/session-state';
import { partnerKindsOf } from '@/lib/partner-space';
import { mechanicModeFor, mechanicModeOn } from '@/lib/mechanic-mode';

/** Strings of the account menu, translated on the server (no i18n runtime in the browser). */
export interface AccountMenuCopy {
  signIn: string;
  /** The menu's accessible name and the avatar button's. */
  account: string;
  profile: string;
  orders: string;
  refunds: string;
  garage: string;
  saved: string;
  portal: string;
  /** Staff: Admin → My account, next to the console link (founder 2026-12-08). */
  myAccount: string;
  /** Staff whose staff session ended: the portal row becomes this (founder 2026-12-02). */
  staffExpired: string;
  /** The Mechanic Network's public page (founder 2026-11-30); in mechanic mode the network itself. */
  mechanics: string;
  /** Mechanic mode (founder 2026-12-08, PROPOSED): My card, Jobs, the level line under the name and its level names. */
  mxMyCard: string;
  mxJobs: string;
  /** Roadside jobs for a mechanic (spec 22), shown while the admin switch is on. */
  mxRoadside: string;
  /** "{level} · {hunar} Hunar Points". */
  mxLevel: string;
  mxLevels: Record<string, string>;
  dark: string;
  /** The other language, written in that language ("हिंदी में देखें" / "View in English"). */
  language: string;
  signOut: string;
  signedOut: string;
}

interface PanelProps {
  /** Mounted once loaded; `open` says whether it shows (it plays its own close, pick 6B). */
  open: boolean;
  name: string;
  phone: string;
  role: DemoRole;
  /** Holds the Mechanic Network `mechanic` grant, whatever the landing role (founder 2026-12-06). */
  networkMember: boolean;
  mechanicMode: boolean;
  initial: string | null;
  prefix: string;
  copy: AccountMenuCopy;
  trigger: RefObject<HTMLElement | null>;
  onClose: (refocus: boolean) => void;
  onSignOut: () => void;
}

/**
 * Header account entry (v4, decision 2026-11-23): "Sign in" when signed out; signed in, an avatar button that opens the
 * account menu (profile, orders, My Garage, saved items, dark mode, language, Sign out; portal roles get their portal
 * link instead). This part stays tiny; the menu itself is a lazy chunk (`account-menu-panel.tsx`) fetched on hover,
 * focus or the first tap (JS budget, spec 16). Signing out loads its own code on the click, goes home and says so in a
 * short status. Labels and the locale prefix come from the server.
 */
export function AccountMenu({
  prefix,
  copy,
  signInIcon,
}: {
  prefix: string;
  copy: AccountMenuCopy;
  /** The person icon of the "Sign in" button and of an avatar without a name, rendered by the server. */
  signInIcon: ReactNode;
}) {
  const session = useSession();
  const [Panel, setPanel] = useState<ComponentType<PanelProps> | null>(null);
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const loading = useRef(false);

  useEffect(() => {
    if (!said) return undefined;
    const id = window.setTimeout(() => {
      setSaid(false);
    }, 6000);
    return () => {
      window.clearTimeout(id);
    };
  }, [said]);

  // Mechanic mode (founder 2026-12-08, PROPOSED): an approved mechanic who has not joined yet gets the mechanic site
  // too. One existing account-scoped read per tab, only while the admin switch is on (`lib/mechanic-approval.ts`).
  const accountId = session?.id ?? null;
  useEffect(() => {
    if (accountId === null || !mechanicModeOn()) return;
    void import('@/lib/mechanic-approval').then(({ checkMechanicApproval }) =>
      checkMechanicApproval(prefix === '/hi' ? 'hi' : 'en', sessionSnapshot(), true),
    );
  }, [accountId, prefix]);

  const load = useCallback(() => {
    if (loading.current) return;
    loading.current = true;
    void import('./account-menu-panel').then((m) => {
      setPanel(() => m.default);
    });
  }, []);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  }, []);

  // The status region exists before the text does, so screen readers announce it (and it hangs under the header).
  const status = (
    <span
      role="status"
      aria-live="polite"
      className={
        said
          ? 'absolute top-full right-4 mt-2 rounded-button border border-success bg-success-bg px-4 py-2 text-sm font-bold text-success shadow-card'
          : 'sr-only'
      }
    >
      {said ? copy.signedOut : ''}
    </span>
  );

  if (!session) {
    return (
      <>
        <Link
          {...INTENT}
          href={`${prefix}/login`}
          data-track="header_sign_in"
          title={copy.signIn}
          className="press inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-xl bg-pill px-2.5 text-[13.5px] font-bold whitespace-nowrap text-ink hover:bg-line min-[400px]:px-3.5"
        >
          <span aria-hidden="true" className="flex">
            {signInIcon}
          </span>
          <span className="sr-only min-[400px]:not-sr-only min-[400px]:whitespace-nowrap">{copy.signIn}</span>
        </Link>
        {status}
      </>
    );
  }

  const { first, initial } = avatarMark(session.name);
  return (
    <div className="sm:relative">
      <button
        ref={button}
        type="button"
        aria-label={`${copy.account}${first ? `, ${first}` : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-track="header_account"
        data-user-content
        title={first || copy.account}
        onPointerEnter={load}
        onFocus={load}
        onClick={() => {
          load();
          setOpen((o) => !o);
        }}
        className="press grid size-10 place-items-center rounded-xl bg-linear-to-br from-navy-sidebar-active to-navy font-heading text-sm font-extrabold text-white shadow-[inset_0_0_0_2px_rgb(255_255_255/0.12)]"
      >
        <span aria-hidden="true" className="flex">
          {initial ?? signInIcon}
        </span>
      </button>
      {Panel ? (
        <Panel
          open={open}
          name={session.name}
          phone={session.phone}
          role={session.role}
          networkMember={partnerKindsOf(session).includes('mechanic')}
          mechanicMode={mechanicModeFor(partnerKindsOf(session), mechanicModeOn())}
          initial={initial}
          prefix={prefix}
          copy={copy}
          trigger={button}
          onClose={close}
          onSignOut={() => {
            setOpen(false);
            setSaid(true);
          }}
        />
      ) : null}
      {status}
    </div>
  );
}
