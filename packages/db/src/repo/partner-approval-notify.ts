import { and, eq, isNull } from 'drizzle-orm';
import { EMAIL_SUPPORT_PHONE } from '@mechdost/shared/email-layout';
import { approvalButtonSuffix, isApprovalKind } from '@mechdost/shared/partner-approval';
import { rejectReasonWord } from '@mechdost/shared/partner-decision-words';
import { kindWord } from '@mechdost/shared/staff-wa-words';
import { partnerApplications, users } from '../schema';
import { queueApplicationEmail } from './email-events';
import { queueNotice } from './notices';
import type { Tx } from './orders';
import { getCompany } from './site-config';
import { queueWhatsApp } from './whatsapp-send';

/**
 * Tells an applicant their application was decided (founder 2026-12-10: "u can build the new meta template yes, we would
 * also send them email notification as well"). The one place every approval path calls, inside the transaction of the
 * decision, so a rolled-back decision tells nobody and a retry tells once:
 * - approved seller, workshop or mechanic: WhatsApp `partner.application_approved`, a bell notice of the same kind and the
 *   email `application_approved` (when an address exists; most mechanics have none, so WhatsApp and the bell reach them);
 * - rejected seller, workshop or mechanic (founder 2026-12-22, "Yes, WhatsApp on rejection"; it was email only before):
 *   WhatsApp `partner.application_rejected` (kind word, code, the reason as plain words from the rejection CODE, never the
 *   staff note, the support number, an "Apply again" button), a bell notice of the same kind and the email
 *   `application_rejected`;
 * - delivery agents keep their own message (`delivery.agent_invite`) and are not handled here.
 * WhatsApp goes through `queueWhatsApp`, so the event switch, Meta's approval per language and the person's own WhatsApp
 * switch all apply. Recipient: the applicant's account (the one that applied, the shop owner, or the one holding this
 * verified phone); its verified phone, else the number on the application; its language, else English.
 */
export async function notifyApplicationDecided(
  tx: Tx,
  input: { applicationId: string; decision: 'approved' | 'rejected'; reasonCode?: string | null },
): Promise<{ whatsapp: boolean }> {
  const none = { whatsapp: false };
  const [app] = await tx
    .select({
      kind: partnerApplications.kind,
      code: partnerApplications.code,
      name: partnerApplications.name,
      email: partnerApplications.email,
      phone: partnerApplications.phone,
      applicantUserId: partnerApplications.applicantUserId,
      ownerUserId: partnerApplications.ownerUserId,
      version: partnerApplications.version,
    })
    .from(partnerApplications)
    .where(eq(partnerApplications.id, input.applicationId))
    .limit(1);
  if (!app || app.kind === 'delivery_agent') return none;

  const accountId = app.applicantUserId ?? app.ownerUserId;
  const [account] = await tx
    .select({
      id: users.id,
      phone: users.phone,
      phoneVerifiedAt: users.phoneVerifiedAt,
      language: users.language,
    })
    .from(users)
    .where(
      accountId
        ? and(eq(users.id, accountId), isNull(users.deletedAt))
        : and(eq(users.phone, app.phone), isNull(users.deletedAt)),
    )
    .limit(1);
  // An account found only by the number on the form must have proved that number (OTP); one that applied is trusted.
  const holder = account && (accountId !== null || account.phoneVerifiedAt !== null) ? account : null;
  const locale = holder?.language === 'hi' ? 'hi' : 'en';

  await queueApplicationEmail(tx, {
    template: input.decision === 'approved' ? 'application_approved' : 'application_rejected',
    applicationId: input.applicationId,
    version: app.version,
    name: app.name,
    email: app.email,
    code: app.code,
    reasonCode: input.reasonCode ?? null,
    kind: app.kind,
    locale,
  });

  if (!isApprovalKind(app.kind)) return none;
  const phone = holder?.phoneVerifiedAt && holder.phone ? holder.phone : app.phone;
  if (input.decision === 'rejected') {
    const kind = app.kind;
    const support = (await getCompany(tx)).details.supportPhone || EMAIL_SUPPORT_PHONE;
    await queueWhatsApp(tx, {
      event: 'partner.application_rejected',
      dedupeKey: `partner_application_rejected:${input.applicationId}:whatsapp`,
      to: { userId: holder?.id ?? null, phone, locale },
      payload: {
        kind: kindWord(locale, kind),
        code: app.code,
        reason: rejectReasonWord(locale, input.reasonCode),
        supportPhone: support,
        applyKind: kind,
      },
    });
    if (holder)
      await queueNotice(tx, {
        kind: 'partner.application_rejected',
        userId: holder.id,
        entityId: input.applicationId,
        version: 1,
        params: (l) => ({
          kind: kindWord(l, kind),
          applicationCode: app.code,
          reason: rejectReasonWord(l, input.reasonCode),
        }),
        linkParams: { kindCode: kind },
      });
    return none;
  }
  const whatsapp = await queueWhatsApp(tx, {
    event: 'partner.application_approved',
    dedupeKey: `partner_application_approved:${input.applicationId}:whatsapp`,
    to: { userId: holder?.id ?? null, phone, locale },
    payload: { kind: kindWord(locale, app.kind), code: app.code, dashboard: approvalButtonSuffix(app.kind) },
  });
  if (holder)
    await queueNotice(tx, {
      kind: 'partner.application_approved',
      userId: holder.id,
      entityId: input.applicationId,
      version: 1,
      params: (l) => ({ kind: kindWord(l, app.kind), applicationCode: app.code }),
      linkParams: { kindCode: app.kind },
    });
  return { whatsapp };
}
