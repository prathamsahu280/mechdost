import type { useTranslations } from 'next-intl';

/**
 * Every string the bell and its dropdown show, resolved on the server (the header is a Server Component) and passed
 * down as props, so no i18n runtime ships to the browser (spec 16). `{count}` is replaced client-side.
 */
export interface BellCopy {
  label: string;
  labelUnread: string;
  liveOne: string;
  liveOther: string;
  more: string;
  seeAll: string;
  markAllRead: string;
  loading: string;
  loadError: string;
  retry: string;
  unread: string;
  done: string;
  emptyTitle: string;
  emptyBody: string;
  emptyActionShop: string;
  emptyActionPortal: string;
  close: string;
  priorityUrgent: string;
  priorityAction: string;
  priorityInfo: string;
  prioritySuccess: string;
  /** "Remove notification: {title}". */
  removeNamed: string;
  clearRead: string;
  /** "Cleared {count} read notifications". */
  clearedToast: string;
  removedToast: string;
  undo: string;
  undoFailed: string;
  removeFailed: string;
  dismissToast: string;
}

/** The bell's texts from the `bell` messages: the site header and the admin's top bar show the same bell. */
export function bellCopyOf(bell: ReturnType<typeof useTranslations<'bell'>>): BellCopy {
  return {
    label: bell('label'),
    labelUnread: bell('labelUnread', { count: '{count}' }),
    liveOne: bell('liveOne'),
    liveOther: bell('liveOther', { count: '{count}' }),
    more: bell('more'),
    seeAll: bell('seeAll'),
    markAllRead: bell('markAllRead'),
    loading: bell('loading'),
    loadError: bell('loadError'),
    retry: bell('retry'),
    unread: bell('unread'),
    done: bell('done'),
    emptyTitle: bell('emptyTitle'),
    emptyBody: bell('emptyBody'),
    emptyActionShop: bell('emptyActionShop'),
    emptyActionPortal: bell('emptyActionPortal'),
    close: bell('close'),
    priorityUrgent: bell('priorityUrgent'),
    priorityAction: bell('priorityAction'),
    priorityInfo: bell('priorityInfo'),
    prioritySuccess: bell('prioritySuccess'),
    removeNamed: bell('removeNamed', { title: '{title}' }),
    clearRead: bell('clearRead'),
    clearedToast: bell('clearedToast', { count: '{count}' }),
    removedToast: bell('removedToast'),
    undo: bell('undo'),
    undoFailed: bell('undoFailed'),
    removeFailed: bell('removeFailed'),
    dismissToast: bell('dismissToast'),
  };
}
