/**
 * Server analytics events of My Garage (spec 12, spec 01 "My Garage"; hard rules 9 and 16): ids, codes, enums, km and
 * integer paise only; never a registration number, a paper number, a note or a workshop name. Merged into
 * `ServerEventProps` (`../analytics.ts`).
 */
export interface GarageServerEventProps {
  garage_paper_saved: {
    vehicleId: string;
    kind: string;
    action: 'created' | 'updated' | 'deleted' | 'photo_added';
    status: string;
  };
  garage_part_checked: {
    vehicleId: string;
    partCode: string;
    source: 'owner' | 'workshop';
    unit: string;
    lifeLeftPct: number;
    workshopId: string | null;
    requestId: string | null;
  };
  garage_inspection_recorded: {
    vehicleId: string;
    workshopId: string;
    requestId: string;
    checks: number;
    odometerRecorded: boolean;
  };
  garage_service_logged: { vehicleId: string; hasKm: boolean; items: number; totalPaise: number };
  garage_service_log_deleted: { vehicleId: string };
  garage_odometer_logged: { vehicleId: string; source: 'owner' | 'workshop'; km: number };
  garage_record_flagged: { vehicleId: string; target: string; reason: string };
  garage_reminder_prefs_saved: { channels: string[]; hasLeadOverride: boolean };
  garage_reminder_actioned: { vehicleId: string; key: string; action: 'done' | 'snooze' };
  garage_reminder_sent: {
    vehicleId: string;
    kind: string;
    refCode: string;
    lead: number | null;
    channels: string[];
  };
}
