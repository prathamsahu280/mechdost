import { describe, expect, it } from 'vitest';
import { USTAAD_SETTINGS } from '@mechdost/shared/ustaad/settings';
import { USTAAD_RATE_RULES } from '../src/rate-limit/ustaad-rules';

/**
 * Q-AUDIT-1 item 5 (audit 2026-12-09): `ustaad.media.uploads_per_day` (admin max 200) is the real daily cap, enforced as a
 * conditional counter in the repository. The route's rate rule is only a flood guard, so it must never sit below the
 * highest value an admin can set (it was a fixed 40), and the unused `mediaVideos` rule is gone (`videos_per_day` is
 * enforced by the same counter).
 */
describe('Ustaad media rate rules follow the admin settings', () => {
  it('the upload flood guard is above the largest uploads_per_day an admin can set', () => {
    const spec = USTAAD_SETTINGS['ustaad.media.uploads_per_day'];
    expect(USTAAD_RATE_RULES.mediaUploads.limit).toBeGreaterThanOrEqual(spec.max);
    expect(USTAAD_RATE_RULES.mediaUploads.limit).toBeLessThanOrEqual(spec.max * 2);
  });

  it('has no unused mediaVideos rule', () => {
    expect(Object.keys(USTAAD_RATE_RULES)).not.toContain('mediaVideos');
  });
});
