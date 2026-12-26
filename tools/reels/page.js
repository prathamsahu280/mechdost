const $ = (i) => document.getElementById(i),
  pad = (n, k = 2) => String(n).padStart(k, '0');
const Q = new URLSearchParams(location.search),
  NAME = Q.get('ad'),
  MEDIA = Q.get('media') + '/',
  AD = ADS[NAME];
// talking Reels: the talk scenes first, then 3 s of website and the end card
const TALK = (AD.talk || []).reduce((s, x) => s + x.dur, 0);
const CUT = AD.talk
    ? [0, 0, TALK, TALK + 3, TALK + 3, TALK + 3, TALK + 5.5]
    : AD.cut || [0, 3, 4.5, 10.5, 12, 15, 18],
  STEPS = AD.steps || [0, 1, 2, 3];
const show = async (el, src) => {
  if (el.dataset.s !== src) {
    el.dataset.s = src;
    el.src = MEDIA + src;
    await el.decode();
  }
};
const shade = (h = 1) =>
  `<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#00122e" stop-opacity=".9"/><stop offset="1" stop-color="#00122e" stop-opacity="0"/></linearGradient></defs><rect width="1080" height="900" fill="url(#g)" opacity="${h}"/>`;
const chip = (t, d, y, s, f, c, z) =>
  pop(t, d, 540, y, g(-(tw(s, z, 700) + z * 1.4) / 2, z * 0.3, 1, 0, pill(0, 0, s, f, c, z)));
const web = (y) =>
  `<text x="540" y="${y}" text-anchor="middle" font-size="84" font-weight="800" fill="${W}">mech<tspan fill="${N}">dost.com</tspan></text>`;
window.draw = async (t) => {
  let i = 5;
  while (t < CUT[i]) i--;
  const u = t - CUT[i];
  globalThis.T = u;
  let o = '';
  const clip = $('clip'),
    ph = $('ph'),
    tap = $('tap');
  const vid = async (n, from) => {
    clip.style.display = '';
    ph.style.display = 'none';
    await show(clip, `${NAME}/frames/${n}/${pad(Math.min(150, 1 + Math.round((from + u) * 30)), 3)}.jpg`);
    clip.style.transform = 'none';
  };
  $('back').innerHTML = '';
  tap.style.opacity = 0;
  if (t < TALK) {
    let at = 0,
      k = 0;
    while (t >= at + AD.talk[k].dur) at += AD.talk[k++].dur;
    const x = AD.talk[k],
      v = t - at;
    clip.style.display = '';
    ph.style.display = 'none';
    await show(
      clip,
      `${NAME}/frames/talk-${x.id}/${pad(Math.min(x.last, 1 + Math.round((x.from + v) * 30)), 3)}.jpg`,
    );
    clip.style.transform = 'none';
    globalThis.T = v;
    $('s').style.filter = 'drop-shadow(0 4px 10px rgba(0,10,30,.55))';
    $('s').innerHTML =
      shade() +
      x.cap
        .map((l, n) => txt([l], { c: W, c2: Y, z: 136, y: 370 + n * 155, d: x.capAt[n], st: 0.12 }))
        .join('');
    return;
  }
  if (i === 0) {
    await vid('a', 0.2);
    globalThis.T = u + 2 * (u < 1.6);
    o =
      shade() +
      (u < 1.6
        ? txt(AD.a1, { c: W, c2: Y, z: AD.aSize[0] })
        : ((globalThis.T = u - 1.6), txt(AD.a2, { c: W, c2: Y, z: AD.aSize[1], y: 390 })));
  }
  if (i === 1) {
    await vid('b', AD.bFrom ?? 0.6);
    o =
      shade() +
      txt(AD.b || ['Tension mat lo.', '*mechdost.com', '*kholo.'], {
        c: W,
        c2: Y,
        z: 124,
        d: 0.02,
        st: 0.05,
      });
  }
  if (i === 2) {
    clip.style.display = 'none';
    ph.style.display = '';
    const k = eo(u / 0.4);
    ph.style.transform = `translateY(${(1 - k) * 1500}px)`;
    $('back').innerHTML = burst(O, OL, u, 1100);
    const nth = Math.min(STEPS.length - 1, Math.floor(u / 1.5)),
      step = STEPS[nth],
      v = u - nth * 1.5;
    let src,
      at = null;
    if (step === 0) {
      src = `site/type/${pad(Math.floor(cl((v - 0.3) / 0.75) * 6))}.jpg`;
      at = [72, 759, 1.12];
    }
    if (step === 1) {
      src = `site/scroll/${pad(Math.round(30 * cl(v / 0.85)))}.jpg`;
      at = [110, 483, 1.12];
    }
    if (step === 2) {
      src = 'site/prod/' + pad(Math.round(20 * cl((v - 0.95) / 0.5))) + '.jpg';
    }
    if (step === 3) {
      src = v < 0.42 ? 'site/prod/20.jpg' : 'site/prod/added.jpg';
      at = [195, 582, 0.12];
    }
    await show($('scr'), (AD.site || NAME) + '/' + src);
    if (at) {
      const q = cl((v - at[2]) / 0.34);
      tap.style.left = (at[0] * 640) / 390 + 'px';
      tap.style.top = (at[1] * 640) / 390 + 'px';
      tap.style.opacity = q > 0 && q < 1 ? 1 - q * 0.6 : 0;
      tap.style.transform = `scale(${1.5 - q * 0.8})`;
    }
    globalThis.T = v;
    o =
      web(265) +
      txt(
        (AD.stepText || [
          ['Part *search karo'],
          ['Sahi *part chuno'],
          ['*Price dekho'],
          ['*Cart mein daalo'],
        ])[AD.stepText ? nth : step],
        {
          y: 400,
          z: 104,
          c2: W,
          mid: true,
          d: nth ? 0 : 0.15,
          st: 0.05,
        },
      );
    if (step === 3) o += pop(v, 0.5, 860, 640, check(), 1.25);
  }
  if (i === 3) {
    clip.style.display = '';
    ph.style.display = 'none';
    await show(clip, NAME + '/c.jpg');
    clip.style.transform = `scale(${1.02 + u * 0.05})`;
    o =
      shade() +
      txt(AD.c, { c: W, c2: Y, z: AD.cSize, y: 380, d: 0.02, st: 0.06 }) +
      chip(u, 0.45, AD.chipY, 'Raipur mein 24 ghante mein delivery', W, N, 44);
  }
  if (i === 4) {
    await vid('d', AD.dFrom ?? 0.3);
    o = shade() + txt(AD.d, { c: W, c2: Y, z: AD.dSize });
  }
  if (i === 5) {
    clip.style.display = ph.style.display = 'none';
    o =
      bg(W) +
      pop(
        u,
        0.02,
        540,
        430,
        `<svg x="-400" y="-72" width="800" height="145" viewBox="0 0 1087.2 196.7">${LOGO}</svg>`,
      ) +
      txt(['Car aur bike', 'ke *parts, *ghar *tak.'], { y: 700, z: 100, mid: true, d: 0.12, st: 0.05 }) +
      pop(
        u,
        0.55,
        540,
        1060,
        rect(-470, -120, 940, 240, 44, O) +
          `<text text-anchor="middle" y="-32" font-size="46" font-weight="700" fill="${N}">Abhi order karo</text><text text-anchor="middle" y="66" font-size="100" font-weight="800" fill="${N}">mechdost.com</text>`,
        1 + 0.02 * sin(u * 7),
      ) +
      pop(
        u,
        0.8,
        540,
        1310,
        rect(-470, -70, 940, 140, 36, N) +
          `<text text-anchor="middle" y="20" font-size="50" font-weight="700" fill="${W}">WhatsApp: 79787 76551</text>`,
      ) +
      (u > 1
        ? `<text x="540" y="1470" text-anchor="middle" font-size="44" font-weight="700" fill="${N}">Poore Chhattisgarh mein delivery</text>`
        : '');
  }
  if (i && i < 5 && i !== 2 && u < 0.13)
    o += rect(0, 0, 1080, 1920, 0, W, `opacity="${0.75 * (1 - u / 0.13)}"`);
  $('s').style.filter = i < 2 || i === 3 || i === 4 ? 'drop-shadow(0 4px 10px rgba(0,10,30,.55))' : 'none';
  $('s').innerHTML = o;
};
