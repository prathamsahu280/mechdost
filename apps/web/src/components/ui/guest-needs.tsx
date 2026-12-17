/**
 * "What you'll need" for a signed-out visitor, shown above a sign-in button (founder 2026-12-18: three sign-in walls
 * showed nothing but "Sign in", so a guest could not see what would be asked). A short factual list taken from the
 * real form and flow; the caller passes already-translated text. No hooks, so it adds no client code of its own.
 */
export function GuestNeeds({
  title,
  items,
  tone = 'light',
}: {
  title: string;
  items: readonly string[];
  /** `dark` for the garage's night-bay look (its soft text token), else the storefront's muted text. */
  tone?: 'light' | 'dark';
}) {
  const soft = tone === 'dark' ? 'text-(--g-soft)' : 'text-muted';
  return (
    <div data-guest-needs className="mt-4 text-left">
      <p className="text-sm font-bold">{title}</p>
      <ul className={`mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed ${soft}`}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
