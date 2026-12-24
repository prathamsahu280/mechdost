/**
 * Wire shapes of "who asked for a code" (spec 01): the browser's reports (`POST /v1/auth/code-attempts`) and the staff list
 * (`/v1/admin/code-attempts`, spec 08 "Sign-ups that did not finish").
 */
import { z } from 'zod';
import {
  CODE_ATTEMPT_FAIL_PATTERN,
  CODE_ATTEMPT_KINDS,
  CODE_ATTEMPT_MARKS,
  CODE_ATTEMPT_NOTES,
  CODE_ATTEMPT_STATES,
  CODE_ATTEMPT_STEPS,
} from './code-attempts';
import { DEVICE_KINDS } from './devices';
import { INT4_MAX } from './version';

const FailCode = z.string().max(80).regex(new RegExp(CODE_ATTEMPT_FAIL_PATTERN));

export const CodeStepReportDto = z
  .object({
    /** An Indian mobile, E.164. */
    phone: z.string().regex(/^\+91[6-9]\d{9}$/),
    kind: z.enum(CODE_ATTEMPT_KINDS),
    step: z.enum(CODE_ATTEMPT_STEPS),
    /** Why, for the two failed steps only. */
    code: FailCode.optional(),
    locale: z.enum(['en', 'hi']),
  })
  .strict()
  .refine((r) => (r.code !== undefined) === (r.step === 'send_failed' || r.step === 'confirm_failed'), {
    path: ['code'],
    message: 'A failed step has a code, the others have none',
  });
export type CodeStepReport = z.infer<typeof CodeStepReportDto>;

export const CodeAttemptDto = z.object({
  id: z.string(),
  /** Masked (`••••••1234`) when `phoneMasked`: a finished account's number, for a viewer without `customers:read_pii`. */
  phone: z.string().nullable(),
  phoneMasked: z.boolean(),
  kind: z.enum(CODE_ATTEMPT_KINDS),
  status: z.enum(CODE_ATTEMPT_STATES),
  language: z.enum(['en', 'hi']),
  deviceKind: z.enum(DEVICE_KINDS),
  failStep: z.enum(['send', 'confirm']).nullable(),
  failCode: z.string().nullable(),
  requestCount: z.number().int(),
  wrongCodeCount: z.number().int(),
  requestedAt: z.string(),
  lastEventAt: z.string(),
  account: z.enum(['none', 'started', 'ready']),
  mark: z.enum(CODE_ATTEMPT_MARKS).nullable(),
  markNote: z.enum(CODE_ATTEMPT_NOTES).nullable(),
  markedAt: z.string().nullable(),
  markedBy: z.string().nullable(),
  markVersion: z.number().int(),
  earlierMark: z
    .object({
      mark: z.enum(CODE_ATTEMPT_MARKS),
      note: z.enum(CODE_ATTEMPT_NOTES),
      at: z.string(),
      by: z.string().nullable(),
    })
    .nullable(),
});
export type CodeAttempt = z.infer<typeof CodeAttemptDto>;

export const CodeAttemptListDto = z.object({
  items: z.array(CodeAttemptDto),
  nextCursor: z.string().nullable(),
});

export const CodeAttemptMarkBody = z
  .object({
    markVersion: z.number().int().min(0).max(INT4_MAX),
    mark: z.enum(CODE_ATTEMPT_MARKS),
    note: z.enum(CODE_ATTEMPT_NOTES),
  })
  .strict();
export const CodeAttemptMarkedDto = z.object({
  mark: z.enum(CODE_ATTEMPT_MARKS),
  note: z.enum(CODE_ATTEMPT_NOTES),
  markVersion: z.number().int(),
});
export type CodeAttemptMarked = z.infer<typeof CodeAttemptMarkedDto>;
