'use client';

import { Camera, Mic, Send, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import type { SendMessage } from '@mechdost/shared/ustaad/dto/messages';
import { useAutoGrow } from '@/lib/use-auto-grow';
import { useVoicePrefs } from '@/lib/ustaad/voice-prefs';
import { btnPrimary, btnQuiet } from '../common';
import type { PreparedImage } from '../media/image-picker';
import { UploadProgress } from '../media/upload-progress';
import type { Recording } from '../media/voice-recorder';
import { useDraft } from '../use-draft';
import { useAct, useDmErrorText } from './shared';

// The recorder and the photo code load only when the member uses them (spec 23 § 17: storefront bundles never
// carry them, and a text-only chat never downloads them).
const VoiceRecorder = dynamic(() => import('../media/voice-recorder').then((m) => m.VoiceRecorder), {
  ssr: false,
  loading: () => <div className="skeleton h-[76px] rounded-2xl" aria-hidden="true" />,
});
const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif';
/** Under both the media API's `media.voice_max_s` (default 120) and the Q&A voice limit used on C screens. */
const VOICE_MAX_S = 90;

type Panel = 'text' | 'voice' | 'photo';

// WhatsApp-style bar (founder 2026-12-01: the Photo and Voice buttons "doesn't look proper"): a rounded-lg text pill and
// round 48 px icon buttons; every button's name comes from aria-label, not from a squeezed caption.
const ROUND =
  'press inline-flex size-12 shrink-0 items-center justify-center rounded-full focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus aria-disabled:opacity-60';
const ROUND_QUIET = `${ROUND} border border-input-border bg-surface text-ink hover:bg-pill`;
const ROUND_PRIMARY = `${ROUND} bg-accent-button text-white hover:bg-accent-button-hover`;
/**
 * Voice first (founder 2026-12-08): the mic/send slot is the biggest control in the bar, 56 px; admin switch
 * `ustaad.media.voice_first` off = the 48 px slot of before.
 */
const SLOT_FIRST =
  'press inline-flex size-14 shrink-0 items-center justify-center rounded-full bg-accent-button text-white shadow-float hover:bg-accent-button-hover focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-focus aria-disabled:opacity-60';
const PILL_FIELD =
  'min-h-12 w-full resize-none overflow-y-auto rounded-3xl border border-input-border bg-surface px-4 py-[11px] text-base leading-6 text-ink placeholder:text-muted focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus';

/**
 * The message composer of an open conversation (WhatsApp habit): a text line with Send, a Voice button that starts
 * recording on the first tap (tap the big mic to stop), and a Photo button that opens the phone's picker on the first
 * tap (camera or gallery, cleaned on the phone). Voice and photo upload on send with progress; errors come back as
 * words beside the composer. Sweep 2026-12-01: no intermediate panel with a second button to press first.
 */
export function Composer({
  threadId,
  onSent,
  onNote,
  focusOnMount = false,
}: {
  threadId: string;
  onSent: () => void;
  /** The screen's polite status: "Message sent". */
  onNote: (s: string | null) => void;
  /** Take focus when the composer replaces the focused control (after Accept). */
  focusOnMount?: boolean;
}) {
  const t = useTranslations('ustaad.messages');
  const m = useTranslations('ustaad.media');
  const errorText = useDmErrorText();
  const fieldId = useId();
  const errId = useId();
  const hintId = useId();
  const [panel, setPanel] = useState<Panel>('text');
  const [text, setText] = useState('');
  const [rec, setRec] = useState<Recording | null>(null);
  const [img, setImg] = useState<PreparedImage | null>(null);
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [photoState, setPhotoState] = useState<'preparing' | 'failed' | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [pct, setPct] = useState<number | null>(null);
  // QA F-R14: one local draft per thread; cleared once the message is sent.
  const clearMessageDraft = useDraft(`dm:${threadId}`, text, setText);
  const field = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const firstPanel = useRef(true);
  const { act, busy, error, setError } = useAct();
  const slot = useVoicePrefs().first ? SLOT_FIRST : ROUND_PRIMARY;
  // One comfortable line that grows to about five, then scrolls (sweep 2026-12-01: a fixed one-row box clipped text).
  useAutoGrow(field, text, panel);
  useEffect(
    () => () => {
      if (imgUrl) URL.revokeObjectURL(imgUrl);
    },
    [imgUrl],
  );

  const errorWords = (code: string) => {
    const key = `err_${code}` as 'err_MEDIA_TYPE';
    return m.has(key) ? m(key) : errorText(code);
  };

  useEffect(() => {
    if (focusOnMount) field.current?.focus();
  }, [focusOnMount]);
  // Opening Voice or Photo replaces the button that was pressed: focus the panel that opened (unless the recorder
  // already put focus on its Stop button inside it); closing it focuses the message field again (never on first render).
  useEffect(() => {
    if (firstPanel.current) {
      firstPanel.current = false;
      return;
    }
    if (panel === 'text') field.current?.focus();
    else if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus();
  }, [panel]);

  async function send(body: SendMessage) {
    onNote(null);
    const r = await act('send', (c) => c.send(threadId, body));
    if (!r) return false;
    clearMessageDraft();
    onNote(t('sentNote'));
    onSent();
    return true;
  }

  async function sendText(e: React.SyntheticEvent) {
    e.preventDefault();
    const v = text.trim();
    if (!v || busy) return;
    if (await send({ kind: 'text', text: v })) {
      setText('');
      field.current?.focus();
    }
  }

  async function sendMedia() {
    if (busy) return;
    const blob = panel === 'voice' ? rec : img;
    if (!blob) {
      setError(panel === 'voice' ? 'NO_VOICE' : 'NO_PHOTO');
      return;
    }
    const up = await act('upload', (c) =>
      c.upload(
        blob.blob,
        panel === 'voice' && rec
          ? { kind: 'audio', mime: rec.mime, durationMs: rec.durationMs, summary: rec.summary }
          : { kind: 'image', mime: img?.mime ?? 'image/jpeg', width: img?.width, height: img?.height },
        setPct,
      ),
    );
    setPct(null);
    if (!up) return;
    const caption = text.trim();
    const ok = await send(
      panel === 'voice'
        ? { kind: 'voice', mediaId: up.mediaId }
        : { kind: 'photo', mediaId: up.mediaId, ...(caption ? { text: caption } : {}) },
    );
    if (ok) {
      setRec(null);
      clearPhoto();
      setText('');
      setPanel('text');
    }
  }

  async function sendMediaForm(e: React.SyntheticEvent) {
    e.preventDefault();
    await sendMedia();
  }

  function open(p: Panel) {
    setError(null);
    setRec(null);
    clearPhoto();
    setPanel(p);
  }

  /**
   * The Photo button opens the phone's picker straight away: `click()` runs inside the tap itself, so mobile browsers
   * allow it (sweep 2026-12-01: it used to open a panel with an "Add a photo" button to tap again).
   */
  function openPhotoPicker() {
    setError(null);
    photoInput.current?.click();
  }

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setPhotoState('preparing');
    try {
      const { prepareImage } = await import('../media/image-picker');
      const prepared = await prepareImage(file);
      setImg(prepared);
      setImgUrl(URL.createObjectURL(prepared.blob));
      setPhotoState(null);
      setRec(null);
      setPanel('photo');
    } catch {
      setPhotoState('failed');
    }
  }

  function clearPhoto() {
    setImg(null);
    setImgUrl(null);
    setPhotoState(null);
    if (photoInput.current) photoInput.current.value = '';
  }

  return (
    <div className="grid gap-3">
      {panel === 'voice' ? (
        <div
          ref={panelRef}
          tabIndex={-1}
          role="group"
          aria-label={t('voiceLabel')}
          className="grid gap-3 rounded-xl focus-visible:outline-3 focus-visible:outline-focus"
        >
          {/* The Voice button starts the take itself (autoStart): no second mic to press first. */}
          <VoiceRecorder
            screen="message"
            autoStart
            maxSeconds={VOICE_MAX_S}
            onChange={setRec}
            label={t('voiceLabel')}
            hint={t('voiceHint')}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btnPrimary}
              onClick={() => void sendMedia()}
              aria-disabled={!rec || busy !== null}
              data-track="ustaad_message_voice_send"
            >
              <Send aria-hidden="true" className="size-5" />
              {busy ? t('working') : t('sendVoice')}
            </button>
            <button
              type="button"
              className={btnQuiet}
              onClick={() => {
                open('text');
              }}
              data-panel-cancel="message-voice"
              data-track="ustaad_message_voice_close"
            >
              <X aria-hidden="true" className="size-5" />
              {t('closeVoice')}
            </button>
          </div>
        </div>
      ) : null}
      {panel === 'photo' && img && imgUrl ? (
        <div
          ref={panelRef}
          tabIndex={-1}
          role="group"
          aria-label={t('pickPhoto')}
          className="flex flex-wrap items-center gap-3 rounded-xl focus-visible:outline-3 focus-visible:outline-focus"
        >
          <Image
            src={imgUrl}
            alt={m('photoAlt')}
            width={img.width}
            height={img.height}
            unoptimized
            className="size-20 rounded-xl border border-line-card object-cover"
          />
          <button type="button" className={btnQuiet} onClick={openPhotoPicker} data-track="ustaad_photo_pick">
            <Camera aria-hidden="true" className="size-5" />
            {m('photoChange')}
          </button>
        </div>
      ) : null}
      {/* Hidden picker, opened by the Photo button's own click (the same user gesture). */}
      <input
        ref={photoInput}
        type="file"
        accept={PHOTO_ACCEPT}
        tabIndex={-1}
        aria-hidden="true"
        className="hidden"
        onChange={(e) => void pickPhoto(e.target.files?.[0])}
      />
      <p role="status" className="text-sm text-muted empty:sr-only">
        {photoState === 'preparing' ? m('photoPreparing') : photoState === 'failed' ? m('photoFailed') : ''}
      </p>
      {pct !== null ? <UploadProgress pct={pct} /> : null}

      {panel === 'voice' ? null : (
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => void (panel === 'photo' ? sendMediaForm(e) : sendText(e))}
        >
          <div className="grid min-w-0 flex-1 gap-1">
            <label htmlFor={fieldId} className="sr-only">
              {panel === 'photo' ? t('caption') : t('messageLabel')}
            </label>
            <span id={hintId} className="sr-only">
              {t('enterHint')}
            </span>
            <textarea
              ref={field}
              id={fieldId}
              rows={1}
              data-user-content
              maxLength={1000}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
              }}
              onKeyDown={(e) => {
                // Enter sends on a keyboard (as in WhatsApp Web); Shift+Enter makes a new line.
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder={panel === 'photo' ? t('captionPh') : t('messagePh')}
              aria-describedby={`${hintId} ${errId}`}
              aria-keyshortcuts="Enter"
              enterKeyHint="send"
              aria-invalid={error ? true : undefined}
              className={PILL_FIELD}
            />
          </div>
          {panel === 'photo' ? (
            <>
              <button
                type="button"
                className={ROUND_QUIET}
                onClick={() => {
                  open('text');
                }}
                aria-label={t('closePhoto')}
                data-panel-cancel="message-photo"
                data-track="ustaad_message_photo_close"
              >
                <X aria-hidden="true" className="size-6" />
              </button>
              <button
                type="submit"
                className={ROUND_PRIMARY}
                aria-label={busy ? t('working') : t('send')}
                aria-disabled={busy !== null}
                data-track="ustaad_message_photo_send"
              >
                <Send aria-hidden="true" className="size-6" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={ROUND_QUIET}
                onClick={openPhotoPicker}
                aria-label={t('photo')}
                data-track="ustaad_message_photo_open"
              >
                <Camera aria-hidden="true" className="size-6" />
              </button>
              {/* One slot for the main action, so nothing jumps while typing: Voice when empty, Send with text. */}
              {text.trim() ? (
                <button
                  type="submit"
                  className={slot}
                  aria-label={t('send')}
                  aria-disabled={busy !== null}
                  data-track="ustaad_message_text_send"
                >
                  <Send aria-hidden="true" className="size-6" />
                </button>
              ) : (
                <button
                  type="button"
                  className={slot}
                  onClick={() => {
                    open('voice');
                  }}
                  aria-label={t('voice')}
                  data-disclosure-trigger="message-voice"
                  data-track="ustaad_message_voice_open"
                >
                  <Mic aria-hidden="true" className="size-7" />
                </button>
              )}
            </>
          )}
        </form>
      )}
      <p id={errId} role="alert" className="text-sm font-bold text-error empty:sr-only">
        {error ? errorWords(error) : ''}
      </p>
    </div>
  );
}
