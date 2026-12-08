import { describe, expect, it } from 'vitest';
import type { GarageDto, ReminderPrefsDto } from '@mechdost/shared/garage';
import { paiseFromText } from '../src/lib/garage/api';
import { prefsFromApi, rupeesText, vehicleFromApi } from '../src/lib/garage/from-api';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = new Date('2026-11-29T06:00:00Z');
const prefs: ReminderPrefsDto = { channels: ['in_app', 'whatsapp'], leadDaysOverride: null, version: 1 };
const comp = { value: 70, reason: null, weight: 50 } as const;

const api: GarageDto = {
  vehicle: {
    id: ID(1),
    type: '2W',
    fuel: 'petrol',
    make: 'Honda',
    model: 'Activa',
    variant: null,
    year: null,
    registrationLast4: '4821',
    colour: null,
    setupStripHidden: false,
    purchaseMonth: null,
    bodyStyle: 'scooter',
    segment: '2w_scooter',
    odometerKm: null,
    odometerAt: '2026-11-25T08:00:00.000Z',
    isPrimary: true,
    version: 3,
    pictureSource: 'auto',
    ownPhoto: null,
  },
  score: {
    total: 55,
    reason: null,
    parts: comp,
    papers: { value: null, reason: 'no_papers', weight: 25 },
    servicing: { value: null, reason: 'no_history', weight: 25 },
    capped: true,
    capReason: 'safety_part',
    basis: { partsChecked: 2, partsTotal: 10, papersRecorded: 0, papersTotal: 3 },
  },
  parts: [
    {
      code: 'brake_pads',
      nameKey: 'garage.part.brake_pads',
      nameEn: 'Brake pads',
      nameHi: 'ब्रेक पैड',
      safetyCritical: true,
      confidence: 'verified',
      unit: 'mm',
      status: 'due',
      freshness: 'checked',
      lifeLeftPct: 8,
      measurement: { value: 1.8, unit: 'mm', limit: 1.6 },
      bucket: null,
      replaceBy: { km: 45_000, date: null },
      lastCheckedAt: '2026-11-20T10:00:00.000Z',
      source: 'workshop',
      workshopName: 'Raipur Auto',
      workshopNameHi: 'रायपुर ऑटो',
      checkId: ID(2),
    },
    {
      code: 'engine_oil',
      nameKey: 'garage.part.engine_oil',
      nameEn: 'Engine oil',
      nameHi: 'इंजन ऑयल',
      safetyCritical: false,
      confidence: 'verified_secondary',
      unit: 'bucket',
      status: 'good',
      freshness: 'checked',
      lifeLeftPct: 85,
      measurement: null,
      bucket: 'good',
      replaceBy: { km: null, date: null },
      lastCheckedAt: '2026-11-21T10:00:00.000Z',
      source: 'owner',
      workshopName: null,
      checkId: ID(3),
    },
  ],
  papers: [
    {
      id: ID(4),
      kind: 'insurance_tp',
      status: 'watch',
      validUntil: '2026-12-10',
      daysLeft: 11,
      issuer: null,
      last4: null,
      facts: { insuredValuePaise: 48_500_000, ncbPercent: 35, premiumPaise: null },
      hasCopy: true,
      notNeeded: false,
      source: 'owner',
      version: 2,
    },
  ],
  history: [
    {
      id: `sr:${ID(5)}`,
      date: '2026-10-01',
      km: 41_000,
      title: 'Full service',
      titleHi: 'पूरी सर्विस',
      items: [{ name: 'Oil filter', qty: 2 }],
      labourPaise: 100_000,
      partsPaise: 50_000,
      totalPaise: 150_000,
      workshop: 'Raipur Auto',
      workshopHi: 'रायपुर ऑटो',
      source: 'workshop',
      requestCode: 'SR-RPR-2026-ABCDEF',
      version: null,
    },
    {
      id: `log:${ID(6)}`,
      date: '2026-06-01',
      km: null,
      title: 'Chain lube',
      titleHi: null,
      items: [{ name: 'Chain lube', qty: null }],
      labourPaise: null,
      partsPaise: null,
      totalPaise: null,
      workshop: null,
      source: 'owner',
      requestCode: null,
      version: 4,
    },
  ],
  reminders: [
    {
      key: 'paper:insurance_tp',
      kind: 'paper',
      refCode: 'insurance_tp',
      titleKey: 'garage.reminder.paper.due',
      why: { kind: 'insurance_tp', validUntil: '2026-12-10', daysLeft: 11 },
      dueDate: '2026-12-10',
      status: 'due',
      lead: 30,
      snoozedUntil: null,
      doneAt: null,
    },
    {
      key: 'service:next',
      kind: 'service',
      refCode: '45000',
      titleKey: 'garage.reminder.service.due',
      why: { dueKm: 45_000 },
      dueDate: null,
      status: 'due',
      lead: null,
      snoozedUntil: '2026-12-05',
      doneAt: null,
    },
  ],
  odometerTrendKmPerMonth: 500,
  nextService: { dueKm: 45_000, dueDate: null, status: 'due' },
  cost12mPaise: 150_000,
};

describe('vehicleFromApi', () => {
  const v = vehicleFromApi(api, prefs, 'en', NOW);
  const hi = vehicleFromApi(api, prefs, 'hi', NOW);

  it('keeps ids and versions the writes need, and masks the plate', () => {
    expect(v.id).toBe(ID(1));
    expect(v.registration).toBe('•••• 4821');
    expect(v.papers[0]).toMatchObject({ id: ID(4), version: 2, kind: 'insurance_tp' });
    expect(v.parts[0]?.checkId).toBe(ID(2));
  });

  it('uses the Hindi names and titles on /hi', () => {
    expect(v.parts[0]?.name).toBe('Brake pads');
    expect(hi.parts[0]?.name).toBe('ब्रेक पैड');
    expect(hi.services[0]?.note).toBe('पूरी सर्विस');
    // The workshop's own Hindi name on a MechDost job and a workshop check (rule 10, 2026-12-03).
    expect(v.services[0]?.workshopName).toBe('Raipur Auto');
    expect(hi.services[0]?.workshopName).toBe('रायपुर ऑटो');
    expect(hi.parts[0]?.workshopName).toBe('रायपुर ऑटो');
  });

  it('shows paper facts as text and a measurement with the replace-at limit the server sent', () => {
    expect(v.papers[0]?.facts).toEqual([
      { code: 'insured_value', value: '₹4,85,000' },
      { code: 'ncb_pct', value: '35%' },
    ]);
    expect(v.parts[0]?.measurement).toEqual({ value: 1.8, unit: 'mm', limit: 1.6 });
    expect(v.parts[1]?.measurement).toBeNull();
  });

  it('marks a MechDost job as such and drops a note that only repeats the items', () => {
    expect(v.services[0]).toMatchObject({
      source: 'mechdost',
      code: 'SR-RPR-2026-ABCDEF',
      items: ['Oil filter × 2'],
    });
    expect(v.services[1]).toMatchObject({ source: 'owner', note: null });
  });

  it('turns reminders into ids, reasons and states', () => {
    expect(v.reminders[0]).toMatchObject({
      id: 'paper:insurance_tp',
      why: 'paper_expiry',
      whyValue: 11,
      status: 'open',
    });
    expect(v.reminders[1]).toMatchObject({
      id: 'service:next',
      why: 'service_km',
      status: 'snoozed',
      subject: 'service',
    });
    expect(v.nextService).toEqual({ dueKm: 45_000, dueDate: null });
  });

  it('shows the next service from the answer even when it is not yet a reminder (simulation B1)', () => {
    const fresh = vehicleFromApi(
      { ...api, reminders: [], nextService: { dueKm: 15_450, dueDate: '2027-05-29', status: 'upcoming' } },
      prefs,
      'en',
      NOW,
    );
    expect(fresh.nextService).toEqual({ dueKm: 15_450, dueDate: '2027-05-29' });
    expect(
      vehicleFromApi({ ...api, reminders: [], nextService: null }, prefs, 'en', NOW).nextService,
    ).toBeNull();
  });

  it('names the part that capped the score and splits spend by what the bills say', () => {
    expect(v.score.cap).toEqual({ limit: 60, partCode: 'brake_pads' });
    expect(v.score.papers.reason).toBe('no_papers');
    expect(v.cost).toEqual({ labourPaise: 100_000, partsPaise: 50_000, insurancePaise: 0, km12m: 6_000 });
  });

  it('carries the odometer time and the entry version a delete needs', () => {
    expect(v.odometerUpdatedAt).toBe('2026-11-25T08:00:00.000Z');
    expect(v.services[0]?.version).toBeNull();
    expect(v.services[1]).toMatchObject({ id: `log:${ID(6)}`, version: 4 });
  });

  it('never makes up a year', () => {
    expect(v.year).toBeNull();
  });
});

describe('small helpers', () => {
  it('maps channel choices both ways', () => {
    expect(prefsFromApi(prefs)).toEqual({ inApp: true, push: false, email: false, leadDays: 'standard' });
    expect(prefsFromApi({ ...prefs, leadDaysOverride: [60, 30] }).leadDays).toBe('early');
  });
  it('writes and reads rupees with Indian grouping', () => {
    expect(rupeesText(48_500_000)).toBe('₹4,85,000');
    expect(paiseFromText('₹4,85,000')).toBe(48_500_000);
    expect(paiseFromText('35%')).toBe(3_500);
    expect(paiseFromText('')).toBeNull();
  });
});

describe('service log body (I1, 2026-11-29)', () => {
  it('sends the parts done with the entry', async () => {
    const { serviceLogBody } = await import('../src/lib/garage/api');
    const body = serviceLogBody({
      date: '2026-11-20',
      km: 12_400,
      workshopName: '',
      labourPaise: null,
      partsPaise: null,
      items: ['Engine oil'],
      partsDone: ['engine_oil'],
      note: '',
    });
    expect(body).toMatchObject({
      title: 'Engine oil',
      items: [{ name: 'Engine oil', qty: null }],
      partsDone: ['engine_oil'],
      workshopName: null,
    });
  });
});
