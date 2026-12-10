/** Pure helpers for the list filter bar (admin IA proposal): which rows to hide for a typed text. */
export function matchesFilter(text: string, query: string): boolean {
  const words = query.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = text.normalize('NFC').toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** The outermost list rows of the section (cards, table rows, templates), not the rows inside a card. */
export function listRows(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('li')].filter(
    (li) =>
      !li.parentElement?.closest('li') &&
      !li.closest('nav, header, dialog, [role=tablist], [role=listbox]') &&
      !hiddenByPanel(li),
  );
}

/** A row inside a part (tab) that is not the shown one. Rows the filter hid itself carry `data-ia-filtered`. */
function hiddenByPanel(el: HTMLElement): boolean {
  for (let n: HTMLElement | null = el.parentElement; n; n = n.parentElement) {
    if (n.style.display === 'none') return true;
    if (n.hasAttribute('data-portal-section')) return false;
  }
  return false;
}
