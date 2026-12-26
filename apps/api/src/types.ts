import type { CampaignHealth } from '@mechdost/db/repo';
import type { FixedAlertCode } from '@mechdost/shared/ops-copy';
import type { CacheTag } from './cache/public-cache-rules';
import type { DbHealth } from './ops/db-health';
import type { Keyring } from '@mechdost/db/crypto';
import type { SignInThrottle } from './auth/signin-throttle';
import type { Tx, UserRecord } from '@mechdost/db/repo';
import type { Grant } from '@mechdost/shared/rbac';
import type { MemberView } from '@mechdost/shared/ustaad/dto/members';
import type { UstaadStaffViewer, UstaadVisitorViewer } from '@mechdost/db/repo';
import type { AssistantModel } from './assistant/provider';
import type { AssistantData } from './assistant/tools';
import type { AiMeter } from './ai-usage/meter';
import type { AssistantRuntime } from './assistant/runtime';
import type { GarageAiProvider } from './garage-ai/provider';
import type { GarageAiTools } from './garage-ai/provider-tools';
import type { PdfReader } from './garage-ai/pdf-reader';
import type { SpeechToText } from './garage-ai/stt';
import type { GarageRecords } from './garage-ai/records';
import type { EmailActionLinks } from './auth/email-actions';
import type { GeoIpLookup } from './auth/geoip';
import type { PasswordAuthority } from './auth/password-authority';
import type { TokenVerifier, VerifiedToken } from './auth/token-verifier';
import type { TurnstileVerifier } from './auth/turnstile';
import type { AuthHttp } from './auth/keepalive-http';
import type { Config } from './config';
import type { SentryIssuesClient } from './monitoring/sentry-issues';
import type { ProductPhotoStore } from './photos/product-photo-store';
import type { CutoutProvider } from './photos/cutout';
import type { PhotoStorage } from './photos/storage';
import type { PhotoByteCache } from './photos/byte-cache';
import type { RazorpayGateway } from './payments/razorpay';
import type { RateLimiter } from './rate-limit/limiter';
import type { Revalidator } from './revalidate';
import type { PublicCache } from './cache/public-cache';
import type { CorrectionCache } from './ustaad/correction/cache';
import type { SmartCorrectionEngine } from './ustaad/correction/engine';
import type { FeedSnapshotStore } from './ustaad/feed/snapshot';
import type { PreviewDeps } from './ustaad/link-preview';
import type { OEmbedDeps } from './ustaad/video-oembed';
import type { ChatLink } from './notify/wa-chat-link';
import type { MediaHost } from './ustaad/media/host';
import type { Limiter } from './concurrency-limit';
import type { ImageSafetyClassifier } from './ustaad/safety/classifier';
import type { UsageSources } from './usage/check';

/** Everything the app needs from the outside world — injected so tests use PGlite and fakes. */
export interface AppDeps {
  config: Config;
  db: Tx;
  verifier: TokenVerifier;
  rateLimiter: RateLimiter;
  /** Failed password attempts per account with growing waits (Q-SEC-3); fails closed like the sign-in limits. */
  signInThrottle: SignInThrottle;
  /** Startup self-test of the sign-in wait script on the real Redis; `/ready` is 503 until it is `ok` (absent = none). */
  signInThrottleSelfTest?: () => 'pending' | 'ok' | 'failed';
  /** Limit on heavy list reads running at once (concurrency-limit.ts); absent = one built where it is used. */
  heavyReads?: Limiter;
  /** Deep database check through the request pool (ops/db-health.ts); without it /ready pings directly. */
  dbHealth?: DbHealth;
  /** Customer assistant model (spec 18); null unless ASSISTANT_ENABLED=true and the key is set → 503, the web falls back. */
  assistant?: AssistantModel | null;
  /** The assistant tools' read-only data access; absent = the repositories (tests inject a fake). */
  assistantData?: AssistantData;
  /** Records every model call in the AI cost log (founder 2026-12-01); absent = one built on `db`. */
  aiMeter?: AiMeter;
  /** The assistant's process state (caches, caps, log writers); absent = one built in `createApp` (tests may inject). */
  assistantRuntime?: AssistantRuntime;
  /** My Garage AI model (decision 2026-11-29); null/absent = off (routes answer 503 GARAGE_AI_DISABLED). */
  garageAi?: GarageAiProvider | null;
  /** My Garage AI second batch (quote check, upsell guard, message draft, photo check, voice card); null/absent = off. */
  garageAiTools?: GarageAiTools | null;
  /** Speech vendor for the voice job card (Sarvam or OpenAI); null/absent = voice off. */
  speechToText?: SpeechToText | null;
  /** Poppler-based PDF reader for the quote check (pages 1 to 3 as text or images); null/absent = PDFs refused. */
  pdfReader?: PdfReader | null;
  /** The caller's own vehicles and records for My Garage AI (actor-scoped); null/absent = off. */
  garageRecords?: GarageRecords | null;
  /** Field-encryption keyring (delivery codes); null when not configured (development only). */
  keyring?: Keyring | null;
  /** Password checks + custom tokens (spec 01); null when not configured → sign-in answers 503. */
  passwordAuth?: PasswordAuthority | null;
  /** The link to our own WhatsApp chat (`notify/wa-chat-link.ts`), for texts that offer it; absent = they name the website only. */
  chatLink?: ChatLink;
  /** Rough place of a sign-in's address for the device list (DB-IP City Lite); null/absent = no places (decision 2026-11-28). */
  geoip?: GeoIpLookup | null;
  /** One-time codes for the reset and verification emails we send ourselves (decision 2026-11-24); null → those routes answer 503. */
  emailActions?: EmailActionLinks | null;
  /** Kept-alive connections for the sign-in path; `POST /v1/auth/warm` opens them early. Null/absent = nothing to warm. */
  authHttp?: Pick<AuthHttp, 'warm'> | null;
  /** Sends an ops alert with fixed phrases (`ops/fixed-alert.ts`) and says whether it reached somebody; absent = nobody is told. */
  opsAlert?: (code: FixedAlertCode) => Promise<boolean>;
  /** WhatsApp campaigns: Meta's answer about our number, and whether a picture is on the site; absent = the real ones (tests inject). */
  campaigns?: {
    health?: () => Promise<CampaignHealth | null>;
    pictureReady?: (url: string) => Promise<boolean>;
  };
  /** Bot check on sign-in; null when not configured → sign-in answers 503 (fails closed). */
  turnstile?: TurnstileVerifier | null;
  /** Razorpay gateway; null when not configured → online payment answers PAYMENT_METHOD_UNAVAILABLE. */
  razorpay?: RazorpayGateway | null;
  /** Private Storage for job photos; null when not configured → photo routes answer 503 PHOTOS_UNAVAILABLE. */
  photoStorage?: PhotoStorage | null;
  /**
   * Product photos (decision 2026-12-08): Supabase Storage and/or Cloudflare R2 behind `PRODUCT_PHOTO_STORE`; absent =
   * Supabase only through `photoStorage` (tests and older wiring).
   */
  productPhotoStore?: ProductPhotoStore | null;
  /**
   * Owner vehicle photos (My Vehicles, 2026-12-08): the private R2 bucket, or the private Supabase bucket when R2 is
   * not configured; absent → falls back to `photoStorage`; neither → photo routes answer 503 PHOTOS_UNAVAILABLE.
   */
  vehiclePhotoStorage?: PhotoStorage | null;
  /** Cut-out engine for owner vehicle photos; absent = none (`off`, photos are framed). */
  cutoutProvider?: CutoutProvider;
  /** In-process cache of public product-photo bytes (saves Storage egress); absent = no caching. */
  photoCache?: PhotoByteCache | null;
  /** Read-only Sentry issues for Admin → Errors; null when no read token is configured → "not connected". */
  sentryIssues?: SentryIssuesClient | null;
  /** Refreshes the website's cache by tag after a publish; absent = the configured one (tests inject a spy). */
  revalidate?: Revalidator;
  /**
   * Shared cache of public anonymous GET answers with tag invalidation on writes (egress pass 3, decision 2026-12-08);
   * null/absent = off (tests that do not exercise it, development without Redis still gets it from server.ts).
   */
  publicCache?: PublicCache | null;
  /** Ustaad smart-correction LLM (spec 23 § 11); null/absent = the word list only. */
  smartCorrection?: SmartCorrectionEngine | null;
  /** Cache for LLM corrections (masked text only); absent = a per-instance memory cache. */
  correctionCache?: CorrectionCache;
  /** Ustaad Network media store (R2 or Supabase, spec 23 § 10); null → media routes answer 503 MEDIA_UNAVAILABLE. */
  mediaHost?: MediaHost | null;
  /** Ustaad image-safety classifier (spec 23 § 10 step 4, Q-U6); null/absent = none (pre-moderation applies). */
  safetyClassifier?: ImageSafetyClassifier | null;
  /** For you snapshots (spec 23 § 9.5); absent = a per-instance memory store. */
  feedSnapshots?: FeedSnapshotStore;
  /** SSRF-safe link-preview fetcher (spec 23 § 10a); null/absent = no previews (tests, development). */
  linkPreview?: PreviewDeps | null;
  /** YouTube oEmbed for video-link posts (spec 23 § 10b; fixed host only); null/absent = id-only cards. */
  videoOEmbed?: OEmbedDeps | null;
  /** Where Usage & limits reads R2, the disk and email counts (founder 2026-11-26); absent = from `config`. */
  usageSources?: UsageSources;
}

export interface AuthContext {
  user: UserRecord;
  grants: Grant[];
  /** Seconds since epoch when the user last proved possession of their phone (token auth_time). */
  authTime: number;
  /** Staff grants left out because this session was not made by both staff steps (or is older than a day). */
  staffWithheld: Grant[];
  /** The device-list row of this sign-in (token claim `mds`); null for sessions without one (earlier sign-ins). */
  sessionId: string | null;
}

export interface AppEnv {
  Variables: {
    requestId: string;
    clientIp: string;
    /** The request carried the website server's trusted header (`api-rate-limit`): per-IP route limits do not count it. */
    ssrTrusted?: boolean;
    auth: AuthContext;
    /** The bearer token the global API limit already verified (no revocation check); `authenticate` reuses it. */
    verifiedToken?: { token: string; identity: VerifiedToken };
    /** The Ustaad member making the request (set by `requireUstaadMember`, spec 23). */
    ustaadMember?: MemberView;
    /** A staff reader of the network without a membership (Q-U-STAFF1; set by `requireUstaadMember` on GETs only). */
    ustaadStaffViewer?: UstaadStaffViewer;
    /** An approved mechanic reading before joining (spec 23 § 4a-quinquies). */
    ustaadVisitor?: UstaadVisitorViewer;
    /** Extra public-cache tags a write cleared by what it actually did (a route whose rule clears none; 2026-12-10). */
    cacheWriteTags?: readonly CacheTag[];
  };
}
