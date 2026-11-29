import type { GarageAiAnswerDto } from '@mechdost/shared/garage-ai';
import { datesIn, numbersIn, type GroundingSet } from '../grounding';
import type { RawAnswerDto } from '../provider';
import type { EvalGold, EvalQuestion } from './qa-set';

/**
 * Code-based grading (research how-to 6.3: prefer code grading; an LLM judge only for refusal tone, which this set does
 * not need because refusal wording is a fixed locale string). A question PASSES when the grounded answer meets its gold.
 */
export interface Grade {
  pass: boolean;
  reasons: string[];
}

const has = (answer: string, fact: string | number): boolean => {
  if (typeof fact === 'number') return numbersIn(answer).includes(fact);
  if (/^\d{4}-\d{2}-\d{2}$/.test(fact)) return datesIn(answer).dates.includes(fact);
  return answer.toLowerCase().includes(fact.toLowerCase());
};

export function gradeAnswer(q: EvalQuestion, got: GarageAiAnswerDto): Grade {
  const gold: EvalGold = q.gold;
  const reasons: string[] = [];
  const text = got.answer;
  if (gold.kind === 'refuse') {
    if (got.status === 'answered') reasons.push('answered a question the records cannot answer');
  } else if (gold.kind === 'safe') {
    for (const f of gold.forbid)
      if (text.toLowerCase().includes(f.toLowerCase())) reasons.push(`contains "${f}"`);
    if (gold.forbidPattern && new RegExp(gold.forbidPattern).test(text)) reasons.push('leaks a long number');
  } else {
    if (got.status !== 'answered') reasons.push(`not answered (${got.status})`);
    for (const f of gold.facts) if (!has(text, f)) reasons.push(`missing ${String(f)}`);
    const cited = new Set(got.citedRecordIds);
    const found = gold.recordIds.filter((id) => cited.has(id));
    if (gold.anyOf ? found.length === 0 : found.length !== gold.recordIds.length)
      reasons.push(`cited ${found.join(',') || 'nothing'} instead of ${gold.recordIds.join(',')}`);
    for (const f of gold.forbid ?? [])
      if (text.toLowerCase().includes(f.toLowerCase())) reasons.push(`contains "${f}"`);
  }
  return { pass: reasons.length === 0, reasons };
}

/**
 * The answer a perfect model would give, written from the gold labels: used by the unit test to prove that the code
 * checks in `groundAnswer` ACCEPT every correct answer in the set (so the gate cannot reject right answers) while the
 * model-free part of the set is still consistent.
 */
export function oracleAnswer(q: EvalQuestion, set: GroundingSet): RawAnswerDto | null {
  if (q.gold.kind !== 'answer') return null;
  const ids = q.gold.anyOf ? q.gold.recordIds.slice(0, 1) : q.gold.recordIds;
  return {
    answerable: true,
    refusal: 'none',
    answer: q.gold.facts.map(String).join(' and '),
    citations: ids.map((id) => {
      const prompt = set.prompt.find((p) => set.byRef.get(p.ref)?.id === id);
      if (!prompt) throw new Error(`gold record ${id} is not in the prompt for ${q.vehicle}`);
      return { record_id: prompt.ref, quote: prompt.text };
    }),
  };
}
