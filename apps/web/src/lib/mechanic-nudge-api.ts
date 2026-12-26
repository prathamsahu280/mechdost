import {
  MechanicNudgeResultDto,
  MechanicNudgeViewDto,
  type MechanicNudgeKind,
} from '@mechdost/shared/ustaad/nudge';
import { authed } from './orders-api';

/** `GET/POST /v1/me/mechanic-nudge` (spec 23 § 4a-sexies). Loaded with `import()` only for signed-in people. */
export const mechanicNudge = (locale: string) => authed(locale, '/me/mechanic-nudge', MechanicNudgeViewDto);

export const mechanicNudgeShown = (locale: string, kind: MechanicNudgeKind) =>
  authed(locale, '/me/mechanic-nudge', MechanicNudgeResultDto, { method: 'POST', body: { kind } });
