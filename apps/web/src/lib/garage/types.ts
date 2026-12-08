import type { OwnVehiclePhotoDto, PictureSource } from '@mechdost/shared/garage';
/**
 * My Garage data shapes the screens read (design 2026-11-29): the view model. The codes (paper kinds, statuses,
 * sources, vehicle type and fuel) are the shared ones; the server answer is checked with the shared Zod schemas and
 * turned into this shape by `from-api.ts`. Types only, no logic.
 */
import type { VehicleFuel } from '@mechdost/shared/account';
import type { PaperKind, PaperStatus, PartSource, PartStatus } from '@mechdost/shared/garage';
import type { VehicleType } from '@mechdost/shared/vehicles';

export type { PaperKind, PaperStatus, PartStatus };
export type GarageVehicleType = VehicleType;
export type GarageFuel = VehicleFuel;
export type EntrySource = PartSource;

/** One measurement taken at a check: value in `unit`, with the limit at which the part must go. */
export interface PartMeasurementDto {
  value: number;
  unit: 'mm' | 'v' | 'pct';
  /** The replace-at value in the same unit, when the part has one. */
  limit: number | null;
}

export interface PartHealthDto {
  /** Stable part code, e.g. `brake_pads_front`; the label comes from `garage.part_<code>` or `name`. */
  code: string;
  /** Name in the request locale (the API sends it; the label keys are the fallback). */
  name: string;
  safetyCritical: boolean;
  status: PartStatus;
  /** 0-100, null when never checked (the screen says "Not checked yet", never a made-up number). */
  lifeLeftPct: number | null;
  measurement: PartMeasurementDto | null;
  /** Replace by this km and/or date. */
  replaceBy: { km: number | null; date: string | null } | null;
  lastCheckedAt: string | null;
  source: EntrySource | null;
  workshopName: string | null;
  /** True once the owner has flagged this workshop entry. */
  flagged: boolean;
  /** The check this card shows (what a flag points at); null when never checked. */
  checkId: string | null;
}

export interface PaperFactDto {
  /** `insured_value`, `ncb_pct`, `premium`, `cover`, `class`, `fuel` ... label from `garage.fact_<code>`. */
  code: string;
  value: string;
}

export interface PaperDto {
  /** Null for a paper the owner has not added yet (an "add" card). */
  id: string | null;
  /** Row version to send back when editing; null for an "add" card. */
  version: number | null;
  kind: PaperKind;
  status: PaperStatus;
  /** The printed valid-until date (YYYY-MM-DD); never computed. */
  validUntil: string | null;
  /** Days to valid-until (negative when expired), null when there is no date. */
  daysLeft: number | null;
  issuer: string | null;
  /** Last 4 characters of the number only. */
  last4: string | null;
  facts: PaperFactDto[];
  hasCopy: boolean;
}

export interface ServiceLogDto {
  id: string;
  date: string;
  km: number | null;
  workshopName: string | null;
  /** `mechdost` = a MechDost job with a bill (verified); `owner` = logged by the owner. */
  source: 'mechdost' | 'owner';
  /** Public code of the MechDost job (SR-...), when there is one. */
  code: string | null;
  totalPaise: number | null;
  labourPaise: number | null;
  partsPaise: number | null;
  items: string[];
  note: string | null;
  /** Row version an owner entry is deleted with; null for a MechDost job (not deletable). */
  version: number | null;
}

/** `km`: the monthly "update your km" (founder 2026-11-30). */
export type ReminderKind = 'paper' | 'part' | 'service' | 'km';
export type ReminderWhy = 'paper_expiry' | 'part_due' | 'service_km' | 'service_time' | 'km_update';

export interface ReminderDto {
  id: string;
  kind: ReminderKind;
  /** Paper kind, part code or `service`. */
  subject: string;
  why: ReminderWhy;
  /** The number the reason quotes (days, km). */
  whyValue: number | null;
  dueDate: string | null;
  daysLeft: number | null;
  status: 'open' | 'done' | 'snoozed';
  snoozedUntil: string | null;
}

export interface ReminderPrefsDto {
  inApp: boolean;
  push: boolean;
  email: boolean;
  /** `standard` = the paper's own lead days; `early` = one step earlier. */
  leadDays: 'standard' | 'early';
}

export type ScoreComponentReason = 'not_enough_checked' | 'no_papers' | 'no_history';

export interface ScoreComponentDto {
  /** 0-100, null when this part could not be worked out (and is then left out of the total). */
  score: number | null;
  /** The founder's weight: parts 50, papers 25, servicing 25. */
  weight: number;
  reason: ScoreComponentReason | null;
}

export interface HealthScoreDto {
  /** 0-100, null when fewer than two components could be worked out. */
  total: number | null;
  parts: ScoreComponentDto;
  papers: ScoreComponentDto;
  servicing: ScoreComponentDto;
  /** Set when a safety part at 10% or less capped the total at 60. */
  cap: { limit: number; partCode: string } | null;
}

export interface GarageCostDto {
  labourPaise: number;
  partsPaise: number;
  insurancePaise: number;
  /** Kilometres driven in the 12 months, for the "per km" figure; null when not enough readings. */
  km12m: number | null;
}

export interface GarageVehicleDto {
  id: string;
  version: number;
  type: GarageVehicleType;
  make: string;
  model: string;
  year: number | null;
  fuel: GarageFuel;
  registration: string;
  colour: string | null;
  /** The owner hid the "Finish setting up" strip on their account (absent in the browser demo: per device only). */
  setupStripHidden?: boolean;
  /** The maker's variant ("VXi"), shown in the bay title; absent in the browser demo. */
  variant?: string | null;
  /** Two-wheelers: scooter or motorcycle as saved (the drawing follows it); absent = guessed from the model. */
  bodyStyle?: 'scooter' | 'motorcycle' | null;
  odometerKm: number;
  odometerUpdatedAt: string | null;
  /** The next service by km and/or date; null when there is nothing to base it on. */
  nextService: { dueKm: number | null; dueDate: string | null } | null;
  score: HealthScoreDto;
  parts: PartHealthDto[];
  papers: PaperDto[];
  services: ServiceLogDto[];
  reminders: ReminderDto[];
  cost: GarageCostDto;
  reminderPrefs: ReminderPrefsDto;
  /** The owner's picture choice (founder 2026-12-08); absent in the browser demo = `auto`. */
  pictureSource?: PictureSource;
  /** The owner's own photo (signed 10-minute links); absent or null when there is none. */
  ownPhoto?: OwnVehiclePhotoDto | null;
}

export interface GarageDto {
  vehicles: GarageVehicleDto[];
  /** True only when the AI features are switched on by the admin and configured. */
  aiEnabled: boolean;
  /** The owner's separate "use AI on my vehicle records" consent (false until given, withdrawable). */
  aiConsent: boolean;
  /** Admin switch `garage.vehicle_photos_enabled` (2026-12-02): real photos in the bay, else the drawings. */
  vehiclePhotos: boolean;
  /** Admin switch `garage.bay_light_cord` (2026-12-04, pull cord 8A): the bay lamp is pulled by its cord. */
  bayLightCord: boolean;
  /** Admin switch `garage.own_photos_enabled` (2026-12-08): owners may add their own vehicle photo (API mode only). */
  ownPhotos?: boolean;
}

/** What the Add/edit paper form sends. */
export interface PaperInput {
  /** The saved paper (id and version) when editing one; null when adding. */
  id: string | null;
  version: number | null;
  kind: PaperKind;
  validUntil: string;
  issuer: string;
  last4: string;
  facts: PaperFactDto[];
  /** A photo file chosen in the form; the API stores it privately and strips EXIF. */
  photo: File | null;
}

export interface ServiceLogInput {
  date: string;
  km: number | null;
  workshopName: string;
  labourPaise: number | null;
  partsPaise: number | null;
  items: string[];
  /** Part codes done at this visit: each resets that part (owner check, condition good). */
  partsDone: string[];
  note: string;
}
