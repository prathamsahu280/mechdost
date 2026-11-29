'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { VOICE_RECORDER_BITS_PER_SECOND } from '@mechdost/shared/garage-ai-tools';
import type {
  GarageAiMessageDraftDto,
  GarageAiPhotoCheckDto,
  GarageAiUpsellResultDto,
  GarageAiVoiceCardDto,
} from '@mechdost/shared/garage-ai-tools';
import { workshopAiApi } from './api';
import { PhotoForm, PhotoResult, UpsellNotes } from './customer-tools';
import { AiBadge, aiField, aiPrimary, aiQuiet, CopyButton, RunStatus, Section, useRun } from './ui';

type Locale = 'en' | 'hi';
interface Props {
  code: string;
  locale: Locale;
}

function UpsellGuard({ code, locale }: Props) {
  const t = useTranslations('garageAiTools');
  const { state, run } = useRun<GarageAiUpsellResultDto>();
  return (
    <Section id="wa-upsell" title={t('wsUpsellTitle')}>
      <button
        type="button"
        className={aiPrimary}
        disabled={state.phase === 'busy'}
        data-track="ws_ai_upsell_check"
        onClick={() => {
          void run(() => workshopAiApi.upsell(locale, code));
        }}
      >
        {t('wsUpsellRun')}
      </button>
      <RunStatus state={state} working={t('working')} />
      {state.phase === 'done' ? (
        <div className="mt-3">
          <AiBadge />
          {state.data.status === 'no_vehicle' ? <p className="mt-3 text-sm">{t('wsNoVehicle')}</p> : null}
          {state.data.status === 'no_lines' ? <p className="mt-3 text-sm">{t('wsNoLines')}</p> : null}
          {state.data.status === 'ok' && state.data.lines.every((l) => l.upsell.length === 0) ? (
            <p className="mt-3 text-sm">{t('wsUpsellNone')}</p>
          ) : null}
          <ul className="mt-2 space-y-3">
            {state.data.lines
              .filter((l) => l.upsell.length > 0)
              .map((l, i) => (
                <li key={`${l.description}-${String(i)}`}>
                  <p className="font-bold text-ink">{l.description}</p>
                  <UpsellNotes notes={l.upsell} />
                </li>
              ))}
          </ul>
        </div>
      ) : null}
    </Section>
  );
}

function MessageDraft({ code, locale }: Props) {
  const t = useTranslations('garageAiTools');
  const { state, run } = useRun<GarageAiMessageDraftDto>();
  const [channel, setChannel] = useState('whatsapp');
  const [language, setLanguage] = useState(locale === 'hi' ? 'hi' : 'en');
  return (
    <Section id="wa-message" title={t('msgTitle')}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-bold text-ink" htmlFor="wa-msg-ch">
            {t('msgChannel')}
          </label>
          <select
            id="wa-msg-ch"
            className={aiField}
            value={channel}
            onChange={(e) => {
              setChannel(e.target.value);
            }}
          >
            <option value="whatsapp">{t('chWhatsapp')}</option>
            <option value="sms">{t('chSms')}</option>
            <option value="email">{t('chEmail')}</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-bold text-ink" htmlFor="wa-msg-lang">
            {t('msgLanguage')}
          </label>
          <select
            id="wa-msg-lang"
            className={aiField}
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value);
            }}
          >
            <option value="en" lang="en">
              {t('langEn')}
            </option>
            <option value="hi">{t('langHi')}</option>
            <option value="hinglish" lang="en">
              {t('langHinglish')}
            </option>
          </select>
        </div>
      </div>
      <button
        type="button"
        className={`${aiPrimary} mt-4`}
        disabled={state.phase === 'busy'}
        data-track="ws_ai_message_draft"
        onClick={() => {
          void run(() => workshopAiApi.draft(locale, code, channel, language));
        }}
      >
        {t('msgRun')}
      </button>
      <RunStatus state={state} working={t('working')} />
      {state.phase === 'done' ? (
        <div className="mt-3">
          <AiBadge />
          {state.data.status === 'nothing_due' ? (
            <p className="mt-3 text-sm">{t('msgNothing')}</p>
          ) : (
            <>
              <p className="mt-3 whitespace-pre-wrap rounded-input bg-pill p-3 text-sm text-ink">
                {state.data.text}
              </p>
              <p className="mt-2 text-xs text-muted">
                {state.data.reworded ? t('msgReworded') : t('msgPlain')}
              </p>
              <p className="text-xs text-muted">{t('msgNoSend')}</p>
              <div className="mt-2">
                <CopyButton text={state.data.text} trackId="ws_ai_message_copy" />
              </div>
            </>
          )}
        </div>
      ) : null}
    </Section>
  );
}

function PhotoCheckWorkshop({ code, locale }: Props) {
  const t = useTranslations('garageAiTools');
  const { state, run } = useRun<GarageAiPhotoCheckDto>();
  const [family, setFamily] = useState('tyre');
  const [file, setFile] = useState<File | null>(null);
  return (
    <Section id="wa-photo" title={t('photoTitle')} intro={t('photoIntro')}>
      <PhotoForm
        idPrefix="wa-photo"
        family={family}
        onFamily={setFamily}
        onFile={setFile}
        busy={state.phase === 'busy'}
        canRun={file !== null}
        onRun={() => {
          if (file) void run(() => workshopAiApi.photo(locale, code, family, file));
        }}
      />
      <RunStatus state={state} working={t('working')} />
      {state.phase === 'done' ? <PhotoResult result={state.data} /> : null}
    </Section>
  );
}

const MAX_SECONDS = 30;

/** Feature 5: hold a short note, get lines, confirm each one. Prices are never taken from speech. */
function VoiceCard({ code, locale }: Props) {
  const t = useTranslations('garageAiTools');
  const loose = t as unknown as (key: string) => string;
  const { state, run } = useRun<GarageAiVoiceCardDto>();
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [noMic, setNoMic] = useState(false);
  const [confirmed, setConfirmed] = useState<Set<number>>(new Set());
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      recorder.current?.stream.getTracks().forEach((tr) => {
        tr.stop();
      });
    },
    [],
  );

  async function start() {
    setNoMic(false);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setNoMic(true);
      return;
    }
    const mime = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m));
    const bits = { audioBitsPerSecond: VOICE_RECORDER_BITS_PER_SECOND };
    const rec = mime
      ? new MediaRecorder(stream, { mimeType: mime, ...bits })
      : new MediaRecorder(stream, bits);
    chunks.current = [];
    const startedAt = Date.now();
    rec.ondataavailable = (e) => {
      chunks.current.push(e.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((tr) => {
        tr.stop();
      });
      if (timer.current) clearInterval(timer.current);
      setRecording(false);
      const length = Math.min(MAX_SECONDS, Math.max(1, Math.round((Date.now() - startedAt) / 1000)));
      const blob = new Blob(chunks.current, { type: rec.mimeType });
      setConfirmed(new Set());
      void run(() => workshopAiApi.voice(locale, code, blob, length));
    };
    recorder.current = rec;
    rec.start();
    setSeconds(0);
    setRecording(true);
    timer.current = setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_SECONDS) rec.stop();
        return s + 1;
      });
    }, 1000);
  }

  const lines = state.phase === 'done' ? state.data.lines : [];
  const copyText = lines
    .filter((_, i) => confirmed.has(i))
    .map((l) => `${loose(`action_${l.action}`)}: ${l.text} x ${String(l.qty)}`)
    .join('\n');

  return (
    <Section id="wa-voice" title={t('voiceTitle')} intro={t('voiceIntro')}>
      <button
        type="button"
        className={recording ? aiQuiet : aiPrimary}
        disabled={state.phase === 'busy'}
        data-track="ws_ai_voice_record"
        onClick={() => {
          if (recording) recorder.current?.stop();
          else void start();
        }}
      >
        {recording ? t('voiceStop') : t('voiceRecord')}
      </button>
      {recording ? (
        <p role="status" className="mt-3 text-sm text-ink">
          {t('voiceRecording', { seconds })}
        </p>
      ) : null}
      {noMic ? (
        <p role="alert" className="mt-3 text-sm font-bold text-error">
          {t('voiceNoMic')}
        </p>
      ) : null}
      <RunStatus state={state} working={t('working')} />
      {state.phase === 'done' ? (
        <div className="mt-3">
          <AiBadge />
          {state.data.status === 'nothing_heard' ? (
            <p className="mt-3 text-sm">{t('voiceNothing')}</p>
          ) : (
            <>
              <p className="mt-3 text-sm text-muted">
                {t('voiceHeard')}: {state.data.transcript}
              </p>
              <ul className="mt-3 space-y-2">
                {lines.map((l, i) => (
                  <li
                    key={`${l.text}-${String(i)}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-input border border-line p-3"
                  >
                    <span className="text-sm text-ink">
                      <strong>{loose(`action_${l.action}`)}</strong>: {l.text} x {l.qty}
                      {l.partCode === null ? (
                        <span className="block text-xs text-muted">{t('voiceNotMatched')}</span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      className={aiQuiet}
                      aria-pressed={confirmed.has(i)}
                      data-track="ws_ai_voice_confirm"
                      onClick={() => {
                        setConfirmed((prev) => {
                          const next = new Set(prev);
                          if (next.has(i)) next.delete(i);
                          else next.add(i);
                          return next;
                        });
                      }}
                    >
                      {confirmed.has(i) ? t('voiceConfirmed') : t('voiceConfirm')}
                    </button>
                  </li>
                ))}
              </ul>
              {copyText ? (
                <div className="mt-3">
                  <CopyButton text={copyText} trackId="ws_ai_voice_copy" />
                </div>
              ) : (
                <p className="mt-3 text-xs text-muted">{t('voiceNoneConfirmed')}</p>
              )}
            </>
          )}
        </div>
      ) : null}
    </Section>
  );
}

/**
 * The AI helpers on a workshop job card: estimate check against the records, message draft, photo check and the
 * voice card. A closed `<details>` by default (one primary action per screen); everything is a suggestion.
 */
export function WorkshopAiPanel({ code, locale }: Props) {
  const t = useTranslations('garageAiTools');
  return (
    <details className="mt-6 rounded-card border border-line-card bg-surface p-4" data-workshop-ai>
      <summary className="min-h-11 cursor-pointer font-heading text-lg font-extrabold text-ink">
        {t('wsTitle')}
      </summary>
      <p className="mt-2 text-sm text-muted">{t('wsIntro')}</p>
      <div className="mt-4 space-y-5">
        <VoiceCard code={code} locale={locale} />
        <MessageDraft code={code} locale={locale} />
        <UpsellGuard code={code} locale={locale} />
        <PhotoCheckWorkshop code={code} locale={locale} />
      </div>
    </details>
  );
}
