/** A minimal WebM/Opus container of a stated length, for the voice tests (the length reader sees the real structure). */
const ebmlSize = (n: number) =>
  n < 0x7f
    ? [0x80 | n]
    : n < 0x3fff
      ? [0x40 | (n >> 8), n & 0xff]
      : [0x10 | ((n >>> 24) & 0x0f), (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const el = (id: number[], payload: number[]) => [...id, ...ebmlSize(payload.length), ...payload];
const unknownSize = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
export function webmOf(seconds: number, padBytes = 0): Buffer {
  const header = el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x86], [0x01]));
  const info = el([0x15, 0x49, 0xa9, 0x66], [...el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40])]);
  const tracks = el([0x16, 0x54, 0xae, 0x6b], el([0xae], el([0xd7], [0x01])));
  const block = (ms: number) => el([0xa3], [0x81, (ms >> 8) & 0xff, ms & 0xff, 0x80, 1, 2, 3]);
  const tc = seconds * 1000;
  const cluster = [
    0x1f,
    0x43,
    0xb6,
    0x75,
    ...unknownSize,
    ...el([0xe7], [(tc >>> 24) & 255, (tc >>> 16) & 255, (tc >>> 8) & 255, tc & 255]),
    ...block(0),
    ...(padBytes > 0 ? el([0xec], new Array<number>(padBytes).fill(0)) : []),
  ];
  const body = Buffer.from([
    ...header,
    0x18,
    0x53,
    0x80,
    0x67,
    ...unknownSize,
    ...info,
    ...tracks,
    ...cluster,
  ]);
  return body;
}
