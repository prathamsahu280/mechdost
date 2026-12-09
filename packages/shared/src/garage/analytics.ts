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
  garage_service_logged: {
    vehicleId: string;
    hasKm: boolean;
    items: number;
    totalPaise: number;
    /** Parts reset by this entry (I1, 2026-11-29). */
    partsDone: number;
  };
  garage_service_log_deleted: { vehicleId: string };
  garage_odometer_logged: { vehicleId: string; source: 'owner' | 'workshop'; km: number };
  garage_record_flagged: { vehicleId: string; target: string; reason: string };
  garage_reminder_prefs_saved: { channels: string[]; hasLeadOverride: boolean };
  garage_reminder_actioned: { vehicleId: string; key: string; action: 'done' | 'snooze' };
  /** A vehicle paint saved on the account (founder 2026-11-30), from the paint picker or moved once from a device. */
  garage_paint_saved: { vehicleId: string; paint: string };
  /** Admin → My Garage (2026-11-29): staff edits and decisions; codes and ids only, never a note or a plate. */
  admin_garage_part_saved: {
    partId: string;
    segment: string;
    code: string;
    confidence: string;
    active: boolean;
  };
  admin_garage_paper_rule_saved: { kind: string; steps: number; commercialOnly: boolean };
  admin_garage_flag_resolved: {
    flagId: string;
    vehicleId: string;
    target: string;
    action: 'keep' | 'void';
    reason: string;
  };
  admin_garage_odometer_reviewed: {
    readingId: string;
    vehicleId: string;
    decision: 'void' | 'confirm';
    reason: string;
  };
  garage_reminder_sent: {
    vehicleId: string;
    kind: string;
    refCode: string;
    lead: number | null;
    channels: string[];
  };
  /** My Vehicles own photo (founder 2026-12-08). `kb` = stored large copy in whole kilobytes (no image, no URL). */
  vehicle_photo_uploaded: {
    vehicleId: string;
    photoId: string;
    status: string;
    provider: string;
    replaced: boolean;
    kb: number;
  };
  vehicle_photo_deleted: { vehicleId: string; photoId: string };
  vehicle_photo_face_set: { vehicleId: string; photoId: string; face: string };
  vehicle_photo_cutout_done: {
    vehicleId: string;
    photoId: string;
    provider: string;
    ms: number;
    outcome: string;
  };
  vehicle_picture_chosen: { vehicleId: string; source: string };
  admin_vehicle_photo_hidden: { photoId: string; vehicleId: string; reason: string };
}
