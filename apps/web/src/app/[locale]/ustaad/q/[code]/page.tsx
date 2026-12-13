import { notFound } from 'next/navigation';
import { USTAAD_QUESTION_CODE_RE } from '@mechdost/shared/ustaad/dto/qa';
import { ClientMessages } from '@/components/ui/client-messages';
import { MemberGate } from '@/components/ustaad/common';
import { QuestionThread } from '@/components/ustaad/qa/question-thread';
import { guardUstaadPage } from '@/lib/ustaad/page-guard';
import { ustaadPageMetadata } from '@/lib/ustaad/page-metadata';

export const generateMetadata = ustaadPageMetadata('question');

interface Props {
  params: Promise<{ code: string }>;
}

/** Question thread (spec 23 § 5 `/ustaad/q/[code]`); a malformed code is a plain 404 before any request. */
export default async function UstaadQuestionPage({ params }: Props) {
  await guardUstaadPage();
  const { code } = await params;
  if (!USTAAD_QUESTION_CODE_RE.test(code)) notFound();
  return (
    <ClientMessages
      namespaces={[
        'ustaad.shell',
        'ustaad.standing',
        'ustaad.qa',
        'ustaad.feed',
        // Staff tools in the network (founder 2026-12-02): rendered for staff sessions only.
        'ustaad.staff',
        'ustaad.media',
        'ustaad.voice',
        'ustaad.labels',
        'ustaad.correction',
        'segments',
        'ustaad.saveControl',
      ]}
    >
      <MemberGate staffRead>
        <QuestionThread code={code} />
      </MemberGate>
    </ClientMessages>
  );
}
