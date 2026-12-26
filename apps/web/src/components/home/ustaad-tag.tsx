import { formatPrice } from '@/lib/format';

/**
 * The Ustaad with the price tag on his moustache (the founder's pick for the launch offer, 2026-12-25: "I like the A and D"), drawn
 * from the same sources as the WhatsApp picture (`docs/design/wa-launch-offer-2026-12-25/source/d-ustaad.html`, `flat.mjs`; the
 * face is `docs/design/wa-mechanic-invite-2026-12-25/source/art.mjs`). One inline picture: no request, no script. The amount and the
 * words are text, so they follow the coupon and the language; `aria-hidden`, because the heading beside it says the same.
 */
const C = {
  navy: '#101f34',
  orange: 'var(--color-accent)',
  burnt: 'var(--color-campaign-burnt)',
  yellow: 'var(--color-campaign)',
  gold: 'var(--color-campaign-shade)',
  skin: '#c98448',
  skinDark: '#a8652f',
  shine: '#5d7ba3',
} as const;
const FONT = { fontFamily: 'var(--font-heading)', fontWeight: 800 } as const;

const GEAR =
  'M-31 -244L-22 -275L22 -275L31 -244L65 -237L85 -262L125 -246L122 -214L151 -194L179 -210L210 -179L194 -151L214 -122L246 -125L263 -85L237 -65L244 -31L275 -22L275 22L244 31L237 65L263 85L246 125L214 122L194 151L210 179L179 210L151 194L122 214L125 246L85 263L65 237L31 244L22 275L-22 275L-31 244L-65 237L-85 263L-125 246L-122 214L-151 194L-179 210L-210 179L-194 151L-214 122L-246 125L-262 85L-237 65L-244 31L-275 22L-275 -22L-244 -31L-237 -65L-262 -85L-246 -125L-214 -122L-194 -151L-210 -179L-179 -210L-151 -194L-122 -214L-125 -246L-85 -262L-65 -237Z';
/** The mark on the cap: `/brand/mechdost-mark.svg`. */
const MARK_NAVY =
  'M43.1 0.8 5.8 1.6 3.1 1.8 1.2 2.7 0.4 4 0.1 6.8 0 33.8 0.3 40.8 1.3 42.9 3.5 43.7 5.9 43.8 46.8 43.9 51.9 43.6 55.3 42.8 58.7 41.3 61.6 39.1 69.8 31.4 72.8 29.4 75.5 28.2 80.1 26.7 84.8 26.2 89.8 26.4 93.9 27.1 99.9 29.2 104.8 32.3 108.4 35.7 109.6 37.4 109.9 38.7 109.3 39.8 107.8 40.3 90.4 41.9 88.2 42.8 86.5 44 85.1 46.6 84.7 49 86.5 65.5 88 68 91.2 69.8 94.8 70 109.8 69.1 111.3 69.6 111.9 70.8 111.8 71.4 110.5 74.1 108.3 76.9 105.7 79.3 101.1 82.6 95.4 85 90.6 86.1 86.8 86.5 81 86 75.5 84.5 71.6 82.5 61.6 75.4 58 74.1 53.8 73.3 42.8 72.9 5.8 73.1 2 73.5 0.8 74.4 0.1 77.8 0 147.8 0.1 191.8 0.8 195.2 2.8 196.4 8.8 196.7 121.8 196.7 134.3 195.8 145.5 194 153.5 192.1 166.1 187.6 172.9 184.4 178 181.6 185.8 176.4 190.8 172.4 196 167.7 204.2 158.8 210.2 149.8 213.8 143.4 216.3 137.9 219.9 127.4 221.9 118.5 223.2 109.8 223.4 99.8 222.8 89.3 221.5 81.7 218.7 70.4 215.7 62.4 212.1 55 205.2 43.9 202.2 39.9 191.6 28.5 183.4 21.7 175.6 16.5 169.9 13.2 161.7 9.3 150.6 5.4 143.5 3.6 128.4 0.7 116.8 0.1ZM121.1 69.8 120 70.6 119.2 71.8 117.6 76.2 115 81.5 110.3 87.8 107.2 90.8 103.8 93.4 100.1 95.6 96 97.5 91.3 98.8 84.8 99.7 45.8 100 42.9 100.4 41.1 101.7 40.3 105.8 40.5 115.8 41 119.1 42.8 125.3 45.1 131 48.4 136.7 51.1 140 56.6 145.6 63 150 67.5 152.5 75.2 155.9 83.1 158 87.3 158.8 95.8 159.6 110.8 159.3 117.8 158.5 127.6 156.2 137.1 152.6 143.6 149.2 147.9 146.5 154.5 141 158.9 136.6 163.3 130.9 167.3 123.9 169.9 117.5 171.9 109.5 172.4 100.8 171.6 93.5 169.8 87.3 166.5 80.5 164.1 76.9 159.8 72.3 157.5 70.5 155.5 69.7 125.8 69.4Z';
const MARK_SMILE =
  'M149.1 102.7 145.4 104 143 105.6 140.7 109.2 137 113.7 130.1 120.7 124 124.5 116.7 127.3 112.8 128.2 105.8 129 99.4 128.8 92.5 127.6 86 125.2 77.8 120.2 71 113.1 68.9 110.2 67.8 109.3 65.6 108.5 60.8 108.3 58.2 108.8 56.9 109.5 55.5 111 53.5 114.2 52.8 116.3 52.8 118.3 53.5 120.5 56.5 125.6 62 132 68.6 137.5 74.7 141.4 87 146.2 93.4 147.7 106.8 148.4 115.1 147.7 125.5 145.2 135.7 140.3 141.9 136.5 146.7 132.3 153.4 125 157.4 119 158.4 116.9 159.2 112.8 159 109.1 158.3 106.9 157 105.1 152.2 102.9Z';
const CAP = 'M-132 -74C-140 -186 -78 -238 0 -238C78 -238 140 -186 132 -74Z';
const BRIM =
  'M-158 -58C-124 -112 124 -112 158 -58C166 -40 148 -26 128 -34C62 -60 -62 -60 -128 -34C-148 -26 -166 -40 -158 -58Z';
const LOBE =
  'M0 74C18 52 58 46 88 66C116 85 142 82 156 44L210 60C196 118 148 148 98 138C58 130 26 122 0 106Z';
const SPANNER = 'M-27 -45A52 52 0 1 0 27 -45L27 -4L14 14H-14L-27 -4Z';
const TAG = 'M34 0H518L616 146a42 42 0 0 1 0 84L518 376H34a34 34 0 0 1 -34 -34V34a34 34 0 0 1 34 -34Z';

/** One half of the moustache; the other half is the same, mirrored. */
function Moustache() {
  return (
    <>
      <path d={LOBE} />
      <path d={SPANNER} transform="translate(192 14) rotate(24)" />
    </>
  );
}
const mirrored = 'scale(-1 1)';

function Ustaad() {
  return (
    <g transform="translate(918 284) scale(.9)">
      <path
        d={GEAR}
        transform="translate(0 14)"
        fill={C.burnt}
        stroke={C.burnt}
        strokeWidth="10"
        strokeLinejoin="round"
      />
      <path d={GEAR} fill={C.orange} stroke={C.orange} strokeWidth="10" strokeLinejoin="round" />
      <circle r="222" fill={C.navy} />
      <circle r="208" fill="#fff" />
      <clipPath id="ustaad-disc">
        <circle r="212" />
      </clipPath>
      <g clipPath="url(#ustaad-disc)">
        <path d="M-52 120H52V214H-52Z" fill={C.skinDark} />
        <path d="M-226 300C-222 196 -150 172 -62 156L0 216L62 156C150 172 222 196 226 300Z" fill={C.navy} />
        <path d="M-66 150L0 214L-40 262L-108 166ZM66 150L0 214L40 262L108 166Z" fill={C.orange} />
        <ellipse cx="-116" cy="6" rx="24" ry="34" fill={C.skinDark} />
        <ellipse cx="116" cy="6" rx="24" ry="34" fill={C.skinDark} />
        <path d="M-112 -84H112V48C112 140 62 190 0 190C-62 190 -112 140 -112 48Z" fill={C.skin} />
        <path d="M-112 -84H112V-36C60 -58 -60 -58 -112 -36Z" fill={C.skinDark} />
      </g>
      <g fill="#fff" stroke="#fff" strokeWidth="16" strokeLinejoin="round">
        <path d={CAP} />
        <rect x="-17" y="-252" width="34" height="20" rx="10" />
        <path d={BRIM} />
      </g>
      <path d={CAP} fill={C.orange} />
      <path d="M44 -233C104 -218 138 -168 132 -74H88C94 -150 82 -204 44 -233Z" fill={C.burnt} />
      <rect x="-17" y="-252" width="34" height="20" rx="10" fill={C.burnt} />
      <circle cy="-150" r="54" fill="#fff" />
      <g transform="translate(-34 -180) scale(.305)" fillRule="evenodd">
        <path d={MARK_NAVY} fill="#092349" />
        <path d={MARK_SMILE} fill="#f67411" />
      </g>
      <path d={BRIM} fill={C.navy} />
      <path
        d="M-84 -8Q-54 -30 -24 -12M84 -8Q54 -30 24 -12"
        fill="none"
        stroke={C.navy}
        strokeWidth="15"
        strokeLinecap="round"
      />
      <circle cx="-50" cy="19" r="13" fill={C.navy} />
      <circle cx="50" cy="19" r="13" fill={C.navy} />
      <circle cx="-45" cy="14" r="4.5" fill="#fff" />
      <circle cx="55" cy="14" r="4.5" fill="#fff" />
      <path d="M-14 6C-16 34 -36 42 -34 62C-32 82 32 82 34 62C36 42 16 34 14 6Z" fill={C.skinDark} />
      <path d="M-42 128C-20 140 20 140 42 128C36 172 -36 172 -42 128Z" fill="#fff" />
      <g fill="#fff" stroke="#fff" strokeWidth="14" strokeLinejoin="round">
        <Moustache />
        <g transform={mirrored}>
          <Moustache />
        </g>
      </g>
      <g fill={C.navy}>
        <Moustache />
        <g transform={mirrored}>
          <Moustache />
        </g>
      </g>
      <g fill="none" stroke={C.shine} strokeWidth="8" strokeLinecap="round">
        <path d="M30 72C54 62 72 70 92 82C122 100 154 98 171 62" />
        <path d="M30 72C54 62 72 70 92 82C122 100 154 98 171 62" transform={mirrored} />
      </g>
    </g>
  );
}

/** The string of the tag: white with a navy edge, so it shows on the tag and on the moustache alike. */
const STRINGS = ['M671 311Q704 338 733 331', 'M729 321Q752 344 781 325'] as const;

/** The widest the amount may be on the tag, and how wide its signs are, in parts of the letter size (Manrope 800). */
const AMOUNT_WIDTH = 500;
const amountSize = (text: string): number => {
  const narrow = text.match(/[.,]/g)?.length ?? 0;
  const ems = (text.length - narrow) * 0.6 + narrow * 0.28;
  return Math.min(224, Math.round(AMOUNT_WIDTH / ems));
};

/** A name of this many letters fits the corner over the tag ("Launch offer"). */
const SHORT_NAME = 13;
export const nameFitsTheCorner = (name: string): boolean => name.length <= SHORT_NAME;
/** How deep the solid shade under the name is, one line of type per step. */
const SHADE = [5, 4, 3, 2, 1] as const;

/** The coupon's name in the free corner over the tag, clear of the gear beside it. */
function CornerName({ name, hindi }: { name: string; hindi: boolean }) {
  const text = name.toLocaleUpperCase('en-IN');
  const type = {
    fontSize: Math.min(hindi ? 78 : 72, Math.round(560 / (text.length * 0.62))),
    letterSpacing: hindi ? 0 : -0.5,
  };
  return (
    <g style={FONT}>
      {SHADE.map((d) => (
        <text key={d} x={62 + d} y={98 + d} fill={C.orange} {...type}>
          {text}
        </text>
      ))}
      <text x="62" y="98" fill={C.yellow} data-corner-name {...type}>
        {text}
      </text>
    </g>
  );
}

/** The tag itself: its shade, its white edge, the hole for the string. */
function Tag() {
  return (
    <>
      <path
        d={TAG}
        transform="translate(9 12)"
        fill={C.gold}
        stroke={C.gold}
        strokeWidth="18"
        strokeLinejoin="round"
      />
      <path
        d={TAG}
        fill={C.yellow}
        stroke="#fff"
        strokeWidth="18"
        strokeLinejoin="round"
        paintOrder="stroke"
      />
      <circle cx="602" cy="188" r="24" fill="#fff" />
      <circle cx="602" cy="188" r="14.4" fill={C.navy} />
    </>
  );
}

function Strings() {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {STRINGS.map((d) => (
        <g key={d}>
          <path d={d} stroke={C.navy} strokeWidth="22" />
          <path d={d} stroke="#fff" strokeWidth="11" />
        </g>
      ))}
    </g>
  );
}

/**
 * The same picture for a small place (the shop's band, the cart's card): only the amount and "OFF" on the tag, big enough to read at
 * 90 px wide. The words beside it say the rest.
 */
export function UstaadTagSmall({
  amountPaise,
  off,
  hindi,
  className,
}: {
  amountPaise: number;
  off: string;
  hindi: boolean;
  className?: string | undefined;
}) {
  const amount = formatPrice(amountPaise);
  const size = amountSize(amount);
  return (
    <svg viewBox="44 30 1132 520" aria-hidden="true" className={className}>
      <Ustaad />
      <g transform="translate(60 154) rotate(-3)" data-tag>
        <Tag />
        <g style={FONT} fill={C.navy}>
          <text x="28" y="194" fontSize={size} letterSpacing={-Math.round(size / 28)}>
            {amount}
          </text>
          <text
            x="30"
            y={hindi ? 320 : 338}
            fontSize={hindi ? 118 : 146}
            letterSpacing={hindi ? 0 : -4}
            fill={C.burnt}
          >
            {off}
          </text>
        </g>
      </g>
      <Strings />
    </svg>
  );
}

export function UstaadTag({
  name,
  amountPaise,
  off,
  first,
  hindi,
  className,
}: {
  /** The coupon's name when it is short enough for the corner, else null (it then stands above the picture). */
  name: string | null;
  amountPaise: number;
  /** "OFF" */
  off: string;
  /** "your first order", in the two lines the tag has room for. */
  first: readonly [string, string];
  hindi: boolean;
  className?: string | undefined;
}) {
  const amount = formatPrice(amountPaise);
  const size = amountSize(amount);
  return (
    <svg viewBox="40 20 1140 540" aria-hidden="true" className={className}>
      {name === null ? null : <CornerName name={name} hindi={hindi} />}
      <Ustaad />
      <g transform="translate(60 154) rotate(-3)" data-tag>
        <Tag />
        <g style={FONT} fill={C.navy}>
          <text x="28" y="194" fontSize={size} letterSpacing={-Math.round(size / 28)}>
            {amount}
          </text>
          <text
            x="30"
            y={hindi ? 312 : 332}
            fontSize={hindi ? 86 : 106}
            letterSpacing={hindi ? 0 : -4}
            fill={C.burnt}
          >
            {off}
          </text>
          {/* The Hindi line is long and ends near the slanted edge: 64 leaves it 15 % of room (Linux draws letters wider). */}
          <g fontSize={hindi ? 64 : 70} letterSpacing={hindi ? 0 : -2}>
            <text x={hindi ? 284 : 240} y={hindi ? 270 : 274}>
              {first[0]}
            </text>
            <text x={hindi ? 284 : 240} y={hindi ? 344 : 340}>
              {first[1]}
            </text>
          </g>
        </g>
      </g>
      <Strings />
    </svg>
  );
}
