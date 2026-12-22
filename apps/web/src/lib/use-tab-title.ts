import { useEffect } from 'react';

/**
 * Keeps the tab title at `title` while mounted. Next writes its own `<title>` during a navigation, sometimes after this
 * effect, so the head is watched instead of the title being set once.
 */
export function useTabTitle(title: string): void {
  useEffect(() => {
    const full = `${title} · MechDost`;
    const apply = () => {
      if (document.title !== full) document.title = full;
    };
    apply();
    const watch = new MutationObserver(apply);
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      watch.disconnect();
    };
  }, [title]);
}
