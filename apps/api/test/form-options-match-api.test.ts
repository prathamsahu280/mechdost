/**
 * Gate (audit 2026-12-09): every option a web form offers must be accepted by the API enum, so a form can never
 * offer a choice the server refuses (the support form offered "Account deletion", a 400).
 */
import { describe, expect, it } from 'vitest';
import { TICKET_KINDS } from '@mechdost/db/repo';
import { supportFormKinds } from '@mechdost/shared/support-api';
import { MechanicApplicationSchema } from '@mechdost/shared/partners';
import { USTAAD_SEGMENT_CODES, USTAAD_WORK_CODES } from '@mechdost/shared/ustaad/codes';

describe('web form options match the API enums', () => {
  it('support form kinds are all creatable through POST /support/tickets', () => {
    for (const presetRedo of [true, false])
      for (const k of supportFormKinds(presetRedo)) expect(TICKET_KINDS as readonly string[]).toContain(k);
    expect(supportFormKinds(false)).not.toContain('deletion_request');
    expect(supportFormKinds(true)).toContain('labour_redo');
    expect(supportFormKinds(false)).not.toContain('labour_redo');
  });

  it('mechanic specialities the form can pick are accepted by the application schema', () => {
    for (const segment of USTAAD_SEGMENT_CODES)
      for (const work of USTAAD_WORK_CODES) {
        const r = MechanicApplicationSchema.safeParse({
          name: 'Raju Sahu',
          pincode: '492001',
          specialities: [segment, work],
          yearsClaimed: 5,
          serviceRadiusKm: 5,
        });
        expect(r.success, `${segment}+${work}`).toBe(true);
      }
  });
});
