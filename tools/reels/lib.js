const N = '#00122e',
  N2 = '#0d2650',
  O = '#f7760e',
  OL = '#ff9335',
  W = '#f7f7f7',
  P = '#ffe3cb',
  R = '#e5342b',
  Y = '#ffc93c',
  GR = '#1fae74',
  GY = '#9fb0c6';
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  eo = (x) => 1 - (1 - cl(x)) ** 3,
  back = (x) => {
    x = cl(x);
    return 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
  };
const p = (t, d, l = 0.4) => cl((t - d) / l),
  sin = Math.sin;
const g = (x, y, s, r, i, o = 1) =>
  `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})" opacity="${o}">${i}</g>`;
const pop = (t, d, x, y, i, s = 1, r = 0) => (t < d ? '' : g(x, y, Math.max(0.001, s * back(p(t, d))), r, i));
const rect = (x, y, w, h, r, f, e = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" ${e}/>`;
const cir = (x, y, r, f, e = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${e}/>`;
const path = (d, f = 'none', e = '') => `<path d="${d}" fill="${f}" ${e}/>`;
const line = (d, c, w, e = '') =>
  path(d, 'none', `stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${e}`);
const cx = document.createElement('canvas').getContext('2d');
const tw = (s, z, w = 800) => {
  cx.font = `${w} ${z}px Poppins`;
  return cx.measureText(s).width;
};
// words starting with * take the second colour
function txt(
  lines,
  { x = 80, y = 360, z = 124, c = N, c2 = O, d = 0.12, st = 0.07, w = 800, max = 920, mid = false } = {},
) {
  let o = '',
    n = 0,
    yy = y;
  for (const l of lines) {
    let s = z;
    const plain = l.replace(/\*/g, '');
    while (tw(plain, s, w) > max) s -= 2;
    const T = globalThis.T;
    let xx = mid ? 540 - tw(plain, s, w) / 2 : x;
    for (const q of l.split(' ')) {
      const k = q.replace('*', ''),
        a = p(T, d + n++ * st, 0.3);
      if (a > 0)
        o += `<text x="${xx}" y="${yy + (1 - back(a)) * 60}" font-size="${s}" font-weight="${w}" fill="${q[0] === '*' ? c2 : c}" opacity="${eo(a * 1.6)}">${k.replace('&', '&amp;')}</text>`;
      xx += tw(k + ' ', s, w);
    }
    yy += Math.max(s, z * 0.96) * 1.16;
  }
  return o;
}
const pill = (x, y, s, f, c, z = 46) =>
  rect(x, y - z * 1.05, tw(s, z, 700) + z * 1.4, z * 1.55, z * 0.78, f) +
  `<text x="${x + z * 0.7}" y="${y}" font-size="${z}" font-weight="700" fill="${c}">${s}</text>`;
const bg = (c) => rect(0, 0, 1080, 1920, 0, c);
const burst = (a, b, t, y = 1200) => {
  let o = bg(a);
  for (let i = 0; i < 18; i++) {
    const k = (i * Math.PI) / 9 + t * 0.12,
      q = k + Math.PI / 18;
    o += path(
      `M540 ${y}L${540 + 2200 * Math.cos(k)} ${y + 2200 * sin(k)}L${540 + 2200 * Math.cos(q)} ${y + 2200 * sin(q)}Z`,
      b,
    );
  }
  return o;
};
const wheel = (x, y, r, a) =>
  g(
    x,
    y,
    r / 100,
    a,
    cir(0, 0, 100, N) +
      cir(0, 0, 62, '#cfd8e4') +
      [0, 72, 144, 216, 288]
        .map((k) => `<rect x="-9" y="-58" width="18" height="50" fill="${N}" transform="rotate(${k})"/>`)
        .join('') +
      cir(0, 0, 16, N),
  );
const eyes = (x, y, k, sad) =>
  [-1, 1].map((i) => cir(x + i * k, y, k * 0.3, W) + cir(x + i * k, y + k * 0.05, k * 0.16, N)).join('') +
  line(
    sad
      ? `M${x - k * 0.5} ${y + k * 0.95}Q${x} ${y + k * 0.5} ${x + k * 0.5} ${y + k * 0.95}`
      : `M${x - k * 0.55} ${y + k * 0.6}Q${x} ${y + k * 1.15} ${x + k * 0.55} ${y + k * 0.6}`,
    W,
    k * 0.16,
  );
const battery = (lv, sad, col = lv > 0.35 ? GR : R) =>
  rect(-170, -190, 70, 50, 8, '#5b6b83') +
  rect(100, -190, 70, 50, 8, R) +
  rect(-250, -150, 500, 330, 30, N2, `stroke="${W}" stroke-width="8"`) +
  rect(-250, -150, 500, 60, 30, '#1c3a6e') +
  rect(-205, 70, 410, 72, 16, '#000a1c') +
  rect(-197, 78, Math.max(20, 394 * lv), 56, 12, col) +
  eyes(0, -40, 62, sad) +
  `<text x="-155" y="-102" font-size="52" font-weight="800" fill="${W}" text-anchor="middle">–</text><text x="150" y="-100" font-size="52" font-weight="800" fill="${W}" text-anchor="middle">+</text>`;
const car = (c, a, sad) =>
  path(
    'M-380 40Q-390 -50 -280 -65L-190 -75L-105 -180Q-90 -198 -60 -198H110Q140 -198 160 -178L245 -75L330 -55Q390 -40 385 40Q385 70 350 70H-350Q-380 70 -380 40Z',
    c,
  ) +
  path('M-150 -78L-85 -160H15V-78Z', '#cfe6fb') +
  path('M40 -78V-160H110L190 -78Z', '#cfe6fb') +
  rect(-375, -30, 46, 34, 10, Y) +
  rect(345, -30, 38, 34, 10, R) +
  rect(30, -45, 60, 12, 6, N) +
  wheel(-215, 75, 82, a) +
  wheel(215, 75, 82, a);
const road = (t, v, y = 1500) =>
  rect(0, y, 1080, 1920 - y, 0, N2) +
  [0, 1, 2, 3, 4, 5, 6]
    .map((i) => rect(((((i * 220 - t * v) % 1540) + 1540) % 1540) - 220, y + 120, 130, 18, 9, W))
    .join('');
const bike = (a, st = 0) =>
  wheel(-230, 120, 125, a) +
  wheel(240, 120, 125, a) +
  line('M-230 120L-60 60L60 130M240 120L150 -110', N, 26) +
  line('M150 -110L120 -165L70 -175', N, 22) +
  path('M-70 -70Q0 -130 130 -100L150 -40Q60 0 -60 -20Z', O) +
  path('M-290 -80Q-200 -95 -60 -75L-70 -35H-250Z', N) +
  rect(-70, 0, 150, 120, 26, '#5b6b83') +
  line('M-60 30H70M-60 60H70M-60 90H70', N, 8) +
  cir(178, -70, 36, Y) +
  line('M-60 125H-250', GY, 20) +
  g(-10, 120, 1, st, line('M0 0L-45 125L-75 125', R, 18));
const mech = (t, wave = 1) => {
  const a = sin(t * 7) * 8 * wave;
  return (
    g(
      -150,
      70,
      1,
      a - 18,
      line('M0 0L-95 -110L-60 -240', '#2351a8', 74) +
        line('M-68 -210L-55 -265', '#b87345', 60) +
        cir(-50, -290, 46, '#b87345'),
    ) +
    g(
      150,
      70,
      1,
      18 - a,
      line('M0 0L95 -110L60 -240', '#2351a8', 74) +
        line('M68 -210L55 -265', '#b87345', 60) +
        g(
          52,
          -330,
          1,
          12,
          rect(-14, -150, 28, 200, 10, '#dfe5ec') +
            path('M-44 -215L-44 -160L-14 -130H14L44 -160V-215L18 -185V-160H-18V-185Z', '#dfe5ec'),
        ) +
        cir(50, -290, 46, '#b87345'),
    ) +
    path('M-190 420V120Q-185 20 -80 5H80Q185 20 190 120V420Z', '#2351a8') +
    path('M-105 420V60H105V420Z', '#173b80') +
    rect(20, 170, 100, 66, 10, O) +
    rect(36, 198, 68, 10, 5, W) +
    rect(-42, -50, 84, 80, 20, '#a3622f') +
    path('M-120 -230H120V-110Q110 10 0 15Q-110 10 -120 -110Z', '#b87345') +
    cir(-124, -130, 24, '#b87345') +
    cir(124, -130, 24, '#b87345') +
    cir(-48, -145, 17, W) +
    cir(48, -145, 17, W) +
    cir(-46, -143, 10, N) +
    cir(50, -143, 10, N) +
    line('M-72 -182Q-48 -196 -26 -182M26 -182Q48 -196 72 -182', N, 10) +
    path('M-58 -88Q-30 -118 0 -98Q30 -118 58 -88Q30 -72 0 -80Q-30 -72 -58 -88Z', N) +
    path('M-45 -62Q0 -50 45 -62Q35 -12 0 -12Q-35 -12 -45 -62Z', W) +
    path('M-135 -205Q-130 -330 0 -335Q130 -330 135 -205Z', O) +
    path('M-165 -200Q0 -250 165 -200Q0 -178 -165 -200Z', '#c95504') +
    rect(-40, -290, 80, 46, 10, W) +
    rect(-24, -272, 48, 10, 5, N)
  );
};
const check = (c = GR) => cir(0, 0, 80, c) + line('M-36 2L-10 30L38 -26', W, 20),
  cross = () => cir(0, 0, 80, R) + line('M-30 -30L30 30M30 -30L-30 30', W, 20);
let LOGO = '';
const end = (l1, l2) => ({
  d: 4,
  bg: (t) =>
    bg(W) +
    [...Array(16)]
      .map((_, i) =>
        g(
          (i * 197 + 60) % 1080,
          ((i * 331 + t * 90) % 2000) - 40,
          1,
          i * 40 + t * 60,
          rect(-14, -8, 28, 16, 4, [O, Y, GR, '#e6457a', N2][i % 5]),
        ),
      )
      .join(''),
  draw: (t) =>
    pop(
      t,
      0.05,
      540,
      430,
      `<svg x="-380" y="-69" width="760" height="138" viewBox="0 0 1087.2 196.7">${LOGO}</svg>`,
    ) +
    txt(l1, { y: 720, z: 92, d: 0.25 }) +
    pop(
      t,
      0.9,
      540,
      1130,
      rect(-460, -95, 920, 190, 36, O) +
        `<text text-anchor="middle" y="-18" font-size="42" font-weight="600" fill="${N}">${l2}</text><text text-anchor="middle" y="54" font-size="66" font-weight="800" fill="${N}">@mech.dost</text>`,
    ) +
    pop(
      t,
      1.2,
      540,
      1330,
      rect(-460, -70, 920, 140, 36, N) +
        `<text text-anchor="middle" y="22" font-size="60" font-weight="700" fill="${W}">mechdost.com</text>`,
    ),
});
window.setup = (l) => {
  LOGO = l.replace(/<\/?svg[^>]*>/g, '').replace(/<title>.*?<\/title>/, '');
};
window.info = (n) => {
  let s = 0;
  return { dur: REELS[n].reduce((a, q) => a + q.d, 0), cuts: REELS[n].map((q) => (s += q.d) - q.d) };
};
window.render = (n, t) => {
  const S = REELS[n];
  let i = 0,
    s = 0;
  while (i < S.length - 1 && t >= s + S[i].d) s += S[i++].d;
  const one = (q, u) => {
    u *= S.spd || 1;
    globalThis.T = u;
    return q.bg(u) + q.draw(u);
  };
  const u = t - s,
    k = i ? eo(u / 0.32) : 1;
  let o = k < 1 ? one(S[i - 1], S[i - 1].d) : '';
  o += `<g transform="translate(0 ${(1 - k) * 1920})">${one(S[i], u)}</g>`;
  document.getElementById('s').innerHTML = o;
};
