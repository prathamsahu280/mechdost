import { describe, expect, it } from 'vitest';
import {
  ALL_MOTION_ON,
  MOTION_SWITCHES,
  MOTION_SWITCH_NAMES,
  isMotionSwitchKey,
  motionListedOff,
  motionOffAttr,
  readMotionSwitches,
} from '../src/motion-switches';
import { OPERATIONAL_SETTINGS } from '../src/settings';

describe('motion switches (decision 2026-12-04)', () => {
  it('every switch is a global boolean setting that defaults to on', () => {
    for (const name of MOTION_SWITCH_NAMES) {
      const spec = OPERATIONAL_SETTINGS[MOTION_SWITCHES[name]];
      expect(spec).toEqual({ kind: 'boolean', default: true, globalOnly: true });
    }
  });

  it('only a literal false switches an animation off; anything else keeps it on', () => {
    expect(readMotionSwitches(null)).toEqual(ALL_MOTION_ON);
    expect(readMotionSwitches('x')).toEqual(ALL_MOTION_ON);
    expect(readMotionSwitches({ wrongCodeShake: 'false', accountMenuGrow: 0 })).toEqual(ALL_MOTION_ON);
    expect(readMotionSwitches({ accountMenuGrow: false })).toEqual({
      ...ALL_MOTION_ON,
      accountMenuGrow: false,
    });
  });

  it('writes and reads the data-motion-off list', () => {
    expect(motionOffAttr(ALL_MOTION_ON)).toBe('');
    const attr = motionOffAttr({ ...ALL_MOTION_ON, wrongCodeShake: false, accountMenuGrow: false });
    expect(attr).toBe('wrongCodeShake accountMenuGrow');
    expect(motionListedOff(attr, 'accountMenuGrow')).toBe(true);
    expect(motionListedOff('wrongCodeShake', 'accountMenuGrow')).toBe(false);
    expect(motionListedOff(null, 'wrongCodeShake')).toBe(false);
  });

  it('recognises its setting keys only', () => {
    expect(isMotionSwitchKey('motion.account_menu_grow')).toBe(true);
    expect(isMotionSwitchKey('catalogue.add_to_cart_animation')).toBe(true);
    expect(isMotionSwitchKey('cart.count_animation')).toBe(true);
    expect(isMotionSwitchKey('motion.other')).toBe(false);
    expect(isMotionSwitchKey('orders.coins_earned_animation')).toBe(false);
  });
});
