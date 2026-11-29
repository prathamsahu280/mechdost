import {
  GARAGE_AI_REVIEW_THRESHOLD,
  type GarageAiPaperField,
  type GarageAiPaperSuggestionDto,
} from '@mechdost/shared/garage-ai';
import { last4, looksLikeAadhaar, maskNumbers, normaliseDigits, validIsoDate } from './mask';
import { normaliseRegistration, numberPlausible, spanPlausible } from './paper-rules';
import type { RawPaperReadDto } from './provider';

export type PaperSuggestionBody = Omit<GarageAiPaperSuggestionDto, 'model' | 'retried'>;

export type PaperInterpretation =
  | { outcome: 'aadhaar_rejected' }
  | { outcome: 'unreadable' }
  | {
      outcome: 'read' | 'needs_review';
      suggestion: PaperSuggestionBody;
      /** A stronger model may do better: a field the user needs (kind, validity end) failed. */
      retryWorthwhile: boolean;
    };

const clamp = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/**
 * Turn the model's raw reading into what the user is shown. All rules live here, in code:
 *  - an Aadhaar number anywhere (the model's flag, or a 12-digit shape in a text field) rejects the photo;
 *  - full numbers are cut to their last four characters (the full number is never returned);
 *  - a field below the confidence threshold, or one that fails a check (real date, sane year, end after start), is
 *    returned as `null` and listed in `needsReview`, so the form shows it empty and highlighted;
 *  - the result is only ever a suggestion; nothing is saved by the API.
 */
export function interpretPaperRead(raw: RawPaperReadDto, now: Date): PaperInterpretation {
  const freeText = [raw.issuer, raw.registration, raw.number];
  if (raw.contains_aadhaar || freeText.slice(0, 2).some((t) => looksLikeAadhaar(t))) {
    return { outcome: 'aadhaar_rejected' };
  }
  if (!raw.legible) return { outcome: 'unreadable' };
  const kind = raw.kind === 'unknown' ? null : raw.kind;
  if (kind === null && !raw.valid_until && !raw.valid_from && !raw.number && !raw.issuer) {
    return { outcome: 'unreadable' };
  }

  const conf = {
    kind: clamp(raw.confidence.kind),
    validFrom: clamp(raw.confidence.valid_from),
    validUntil: clamp(raw.confidence.valid_until),
    issuer: clamp(raw.confidence.issuer),
    numberLast4: clamp(raw.confidence.number),
  };
  const review = new Set<GarageAiPaperField>();

  // Devanagari digits are read as ASCII before the date is parsed (a Hindi slip may print १२-०३-२०२६).
  let validFrom = validIsoDate(raw.valid_from ? normaliseDigits(raw.valid_from) : null, now);
  let validUntil = validIsoDate(raw.valid_until ? normaliseDigits(raw.valid_until) : null, now);
  if (raw.valid_from && !validFrom) review.add('validFrom');
  if (raw.valid_until && !validUntil) review.add('validUntil');
  if (validFrom && validUntil && validUntil < validFrom) {
    review.add('validFrom');
    review.add('validUntil');
    validFrom = null;
    validUntil = null;
  }
  // An unusual span for this kind of paper (long-term cover, a PUC of a few days) is for the person to confirm.
  if (kind !== null && validFrom && validUntil && !spanPlausible(kind, validFrom, validUntil))
    review.add('validUntil');

  const issuerClean = raw.issuer ? maskNumbers(raw.issuer).trim().slice(0, 80) : null;
  let issuer = issuerClean && issuerClean.length > 0 ? issuerClean : null;
  let numberLast4 = last4(raw.number);
  if (kind !== null && numberLast4 !== null && !numberPlausible(kind, raw.number)) review.add('numberLast4');
  // A registration must be a real shape with a real state / UT code (BH series included); else it is not returned.
  const registration = normaliseRegistration(raw.registration);

  const lowConfidence = (field: GarageAiPaperField, present: boolean) => {
    if (present && conf[field] < GARAGE_AI_REVIEW_THRESHOLD) review.add(field);
  };
  lowConfidence('kind', kind !== null);
  lowConfidence('validFrom', validFrom !== null);
  lowConfidence('validUntil', validUntil !== null);
  lowConfidence('issuer', issuer !== null);
  lowConfidence('numberLast4', numberLast4 !== null);
  // The two fields a reminder needs: always ask the user when they are missing.
  if (kind === null) review.add('kind');
  if (validUntil === null) review.add('validUntil');

  const finalKind = review.has('kind') ? null : kind;
  if (review.has('validFrom')) validFrom = null;
  if (review.has('validUntil')) validUntil = null;
  if (review.has('issuer')) issuer = null;
  if (review.has('numberLast4')) numberLast4 = null;

  const needsReview = [...review];
  const suggestion: PaperSuggestionBody = {
    aiGenerated: true,
    kind: finalKind,
    validFrom,
    validUntil,
    issuer,
    numberLast4,
    facts: {
      policyType: raw.policy_type,
      fuel: raw.fuel,
      registrationLast4: registration === null ? null : last4(registration),
    },
    confidence: conf,
    needsReview,
  };
  return {
    outcome: needsReview.length === 0 ? 'read' : 'needs_review',
    suggestion,
    retryWorthwhile: review.has('kind') || review.has('validUntil'),
  };
}
