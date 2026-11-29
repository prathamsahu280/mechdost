'use client';

import Link from 'next/link';

type Action = { label: string; href: string } | { label: string; onClick: () => void };

/**
 * A calm full-width card for the states without a garage: signed out, not a customer, could not load (with a retry),
 * and "no vehicle yet". One title, one line, one action. A failed load never says "sign in again".
 */
export function GGate({
  title,
  body,
  action,
  alert = false,
}: {
  title: string;
  body: string | null;
  action: Action;
  alert?: boolean;
}) {
  return (
    <div className="g-wrap">
      <section
        className="g-card grid justify-items-center gap-3 py-10 text-center"
        role={alert ? 'alert' : undefined}
      >
        <h2 className="font-heading text-xl font-extrabold">{title}</h2>
        {body ? <p className="max-w-md text-sm text-(--g-soft)">{body}</p> : null}
        {'href' in action ? (
          <Link href={action.href} className="g-btn g-btn-go g-press max-w-xs">
            {action.label}
          </Link>
        ) : (
          <button type="button" onClick={action.onClick} className="g-btn g-btn-go g-press max-w-xs">
            {action.label}
          </button>
        )}
      </section>
    </div>
  );
}
