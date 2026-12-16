/**
 * Site-wide motion switches (founder 2026-12-04 picks, "small touches"; hard rule 8): small animations that live on
 * many pages (the header, sign-in) get one admin on/off each, default ON. Off = the page behaves exactly as before
 * the animation existed. The API answers them in one public read (`GET /v1/site/motion`); the website writes the
 * switched-off ones on `<html data-motion-off="…">` so CSS and lazy code can read them without extra JS.
 *
 * Adding a switch: one entry here (the setting key need not start with `motion.`: it keeps the prefix of the admin
 * category it belongs to), its boolean key in `OPERATIONAL_SETTINGS` (globalOnly, default true), its admin
 * label/help in en + hi, and the demo copy (`apps/web/src/demo/motion-switches.ts`) follows by itself.
 */
export const MOTION_SWITCHES = {
  /** 5B: a wrong sign-in / sign-up / staff code shakes the code field; a failed online payment shakes its note. */
  wrongCodeShake: 'motion.wrong_code_shake',
  /** 6B: the header account menu grows from the avatar (scale + fade), closes a little faster. */
  accountMenuGrow: 'motion.account_menu_grow',
  /** 1B: the first add of a product flies a copy of its photo into the header cart, which squashes on landing. */
  addToCartFlight: 'catalogue.add_to_cart_animation',
  /** 2B: the header cart badge pops in when the count leaves 0 and bumps on every later change. */
  cartCountBump: 'cart.count_animation',
  /** 4A: an everyday Save button turns into a tick and "Saved" for a moment after a successful save. */
  saveTick: 'ui.save_tick_animation',
  /** 4C: adding a vehicle in My Garage gets a short "Vehicle added" moment before the bay. */
  vehicleAdded: 'garage.vehicle_added_animation',
  /** The wishlist heart: a pop with one ring when a product is saved; on the wishlist page the heart empties, the item slides away and the empty page's heart beats once. */
  wishlistHeart: 'catalogue.wishlist_heart_animation',
  /** 7C: a toast with Undo rises in and a thin bar shows how long Undo stays. */
  undoBar: 'ui.undo_toast_timer_bar',
} as const;

export type MotionSwitchName = keyof typeof MOTION_SWITCHES;
export type MotionSwitchKey = (typeof MOTION_SWITCHES)[MotionSwitchName];
export type MotionSwitches = Record<MotionSwitchName, boolean>;

export const MOTION_SWITCH_NAMES = Object.keys(MOTION_SWITCHES) as MotionSwitchName[];

/**
 * Switches that start OFF. 4A (tick and "Saved" on Save buttons) is off since founder 2026-12-10: "when i click on
 * the wishlist heart why the fuck does it show a right tick over that, i never told u to do that". The admin can
 * still turn it on for the text Save buttons (profile, account).
 */
export const MOTION_DEFAULT_OFF: readonly MotionSwitchName[] = ['saveTick'];

/** Every switch on (what the admin sees when everything is turned on). */
export const ALL_MOTION_ON: MotionSwitches = Object.fromEntries(
  MOTION_SWITCH_NAMES.map((n) => [n, true]),
) as MotionSwitches;

/** The default value of every switch (all on except {@link MOTION_DEFAULT_OFF}). */
export const DEFAULT_MOTION_SWITCHES: MotionSwitches = Object.fromEntries(
  MOTION_SWITCH_NAMES.map((n) => [n, !MOTION_DEFAULT_OFF.includes(n)]),
) as MotionSwitches;

export function isMotionSwitchKey(key: string): key is MotionSwitchKey {
  return (Object.values(MOTION_SWITCHES) as string[]).includes(key);
}

/**
 * Reads an untrusted answer (API body, browser storage): only a literal `false` switches an animation off (a literal
 * `true` switches a default-off one on), so a missing, malformed or older answer keeps the defaults.
 */
export function readMotionSwitches(raw: unknown): MotionSwitches {
  const src = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(
    MOTION_SWITCH_NAMES.map((n) => [n, MOTION_DEFAULT_OFF.includes(n) ? src[n] === true : src[n] !== false]),
  ) as MotionSwitches;
}

/** The `data-motion-off` value: the names switched off, space-separated ('' when every animation is on). */
export function motionOffAttr(s: MotionSwitches): string {
  return MOTION_SWITCH_NAMES.filter((n) => !s[n]).join(' ');
}

/** Is `name` listed in a `data-motion-off` value? */
export function motionListedOff(attr: string | null | undefined, name: MotionSwitchName): boolean {
  return (attr ?? '').split(/\s+/).includes(name);
}
