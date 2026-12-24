import { CODE_ATTEMPT_MARKS, CODE_ATTEMPT_STATES, type CodeAttemptState } from '../code-attempts';
import { defineMachine } from './machine';

/**
 * How far a code attempt got (spec 01 "Who asked for a code"). It only moves forward: reports of one browser may arrive in any
 * order, and a second code asked for after a wrong one is the same attempt. The browser reports (`customer`); only our own
 * sign-in finishes it (`system`).
 */
export const codeAttemptMachine = /* @__PURE__ */ defineMachine(
  'code_attempt',
  CODE_ATTEMPT_STATES,
  ['finished'],
  [
    { from: 'requested', to: 'sent', by: ['customer'] },
    { from: 'requested', to: 'send_failed', by: ['customer'] },
    { from: 'requested', to: 'confirm_failed', by: ['customer'] },
    { from: 'requested', to: 'confirmed', by: ['customer'] },
    { from: 'send_failed', to: 'sent', by: ['customer'] },
    { from: 'send_failed', to: 'confirm_failed', by: ['customer'] },
    { from: 'send_failed', to: 'confirmed', by: ['customer'] },
    { from: 'sent', to: 'confirm_failed', by: ['customer'] },
    { from: 'sent', to: 'confirmed', by: ['customer'] },
    { from: 'confirm_failed', to: 'confirmed', by: ['customer'] },
    { from: 'requested', to: 'finished', by: ['system'] },
    { from: 'send_failed', to: 'finished', by: ['system'] },
    { from: 'sent', to: 'finished', by: ['system'] },
    { from: 'confirm_failed', to: 'finished', by: ['system'] },
    { from: 'confirmed', to: 'finished', by: ['system'] },
  ],
);

/** The states a step may move an attempt from; in any other state the step is noted and the state stays. */
export const codeAttemptFrom = (to: CodeAttemptState): CodeAttemptState[] =>
  CODE_ATTEMPT_STATES.filter((from) => codeAttemptMachine.can(from, to));

/** Staff follow-up. `sorted` can be taken back (a wrong press), and someone may be called more than once. */
export const codeAttemptMarkMachine = /* @__PURE__ */ defineMachine(
  'code_attempt_mark',
  ['none', ...CODE_ATTEMPT_MARKS],
  [],
  [
    { from: 'none', to: 'called', by: ['admin'] },
    { from: 'none', to: 'sorted', by: ['admin'] },
    { from: 'called', to: 'called', by: ['admin'] },
    { from: 'called', to: 'sorted', by: ['admin'] },
    { from: 'sorted', to: 'called', by: ['admin'] },
  ],
);
