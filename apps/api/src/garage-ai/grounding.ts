import { createHash } from 'node:crypto';
import type { GarageAiAnswerDto, GarageAiLocaleCode, GarageAiSummaryDto } from '@mechdost/shared/garage-ai';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { maskNumbers } from './mask';
import type { RawAnswerDto, RawSummaryDto } from './provider';
import type { PromptRecord } from './prompts';
import type { GarageRecord } from './records';

/** Most records sent to the model; newest first. Keeps the prompt (and its cost) bounded. */
export const MAX_PROMPT_RECORDS = 60;

/** Records as the model sees them (short refs, numbers masked) and the map back to the real ids. */
export interface GroundingSet {
  prompt: PromptRecord[];
  byRef: Map<string, GarageRecord>;
}

export function groundingSet(records: readonly GarageRecord[]): GroundingSet {
  const sorted = [...records].sort(
    (a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id),
  );
  const used = sorted.slice(0, MAX_PROMPT_RECORDS);
  const byRef = new Map<string, GarageRecord>();
  const prompt = used.map((r, i): PromptRecord => {
    const ref = `R${i + 1}`;
    byRef.set(ref, r);
    return { ref, kind: r.kind, date: r.date, text: maskNumbers(r.text).slice(0, 300) };
  });
  return { prompt, byRef };
}

/** Same records, same hash: the summary cache key (a changed record changes it, so nothing is ever stale). */
export function recordsHash(records: readonly GarageRecord[]): string {
  const canonical = [...records]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((r) => [r.id, r.kind, r.date, r.text]);
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex').slice(0, 32);
}

/** The real ids behind the refs the model cited; refs that do not exist are dropped, duplicates collapse. */
export function citedIds(refs: readonly string[], set: GroundingSet): string[] {
  const out = new Set<string>();
  for (const ref of refs) {
    const record = set.byRef.get(ref.trim().toUpperCase());
    if (record) out.add(record.id);
  }
  return [...out].slice(0, 8);
}

/**
 * Keep only sentences that cite at least one real record. A sentence without a valid citation is dropped by the
 * server, whatever the model did (the guarantee is here, not in the prompt).
 */
export function groundSummary(
  raw: RawSummaryDto,
  set: GroundingSet,
  locale: GarageAiLocaleCode,
): Omit<GarageAiSummaryDto, 'cached'> {
  const sentences = raw.sentences
    .map((s) => ({ text: maskNumbers(s.text.trim()).slice(0, 280), recordIds: citedIds(s.record_ids, set) }))
    .filter((s) => s.text.length > 0 && s.recordIds.length > 0)
    .slice(0, 8);
  return {
    aiGenerated: true,
    status: sentences.length > 0 ? 'ok' : 'not_grounded',
    locale,
    sentences,
  };
}

const FIXED = { en: en.garageAi, hi: hi.garageAi } as const;

export const fixedAnswer = {
  notInRecords: (locale: GarageAiLocaleCode): GarageAiAnswerDto => ({
    aiGenerated: true,
    status: 'not_in_records',
    answer: FIXED[locale].notFound,
    citedRecordIds: [],
    suggestInspection: false,
  }),
  diagnosis: (locale: GarageAiLocaleCode): GarageAiAnswerDto => ({
    aiGenerated: true,
    status: 'refused_diagnosis',
    answer: FIXED[locale].refusedDiagnosis,
    citedRecordIds: [],
    suggestInspection: true,
  }),
};

/**
 * Accept the model's answer only when it says it is answerable AND cites a record that exists. Anything else is the
 * fixed "I can't find that in your records" answer; a diagnosis question gets the fixed inspection suggestion.
 */
export function groundAnswer(
  raw: RawAnswerDto,
  set: GroundingSet,
  locale: GarageAiLocaleCode,
): GarageAiAnswerDto {
  if (raw.refusal === 'diagnosis') return fixedAnswer.diagnosis(locale);
  const ids = citedIds(raw.cited_record_ids, set);
  const text = maskNumbers(raw.answer.trim()).slice(0, 600);
  if (raw.refusal !== 'none' || !raw.answerable || ids.length === 0 || text.length === 0) {
    return fixedAnswer.notInRecords(locale);
  }
  return {
    aiGenerated: true,
    status: 'answered',
    answer: text,
    citedRecordIds: ids,
    suggestInspection: false,
  };
}
