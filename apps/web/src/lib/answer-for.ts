import { useCallback, useState } from 'react';

/** What a report answered (or why not), kept together with the question it belongs to. */
export interface AnswerFor<T, E> {
  key: string;
  data: T | null;
  error: E | null;
}

/** Only the answer to the question asked now: numbers of other days are no answer to these (review 2026-12-25). */
export const answerFor = <T, E>(answer: AnswerFor<T, E> | null, key: string): AnswerFor<T, E> | null =>
  answer?.key === key ? answer : null;

/** The question of a report as one word: its days, and the city or the step where it has one. */
export const askedKey = (q: {
  from: string;
  to: string;
  city?: string | null;
  granularity?: string;
}): string => [q.from, q.to, q.city ?? '', q.granularity ?? ''].join('|');

/**
 * The state of a report that follows the dates of the page. Pressing "7 days" while the 30 days stand there never leaves the old
 * numbers under the new dates: they are gone with the press, also when the new ones fail to come.
 */
export function useAnswerFor<T, E>(key: string) {
  const [answer, setAnswer] = useState<AnswerFor<T, E> | null>(null);
  /** The last good answer whatever its question: for what does not depend on the dates (the cities one may choose). */
  const [last, setLast] = useState<T | null>(null);
  const answered = useCallback((of: string, data: T | null, error: E | null = null) => {
    setAnswer({ key: of, data, error });
    if (data !== null) setLast(data);
  }, []);
  const current = answerFor(answer, key);
  return { data: current?.data ?? null, error: current?.error ?? null, last, answered };
}
