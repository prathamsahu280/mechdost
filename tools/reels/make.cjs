// first unpack the clips: bash unpack.sh <ad>
// AD=car node make.cjs sheet <file> t1,t2,.. | AD=car node make.cjs video <out.mp4>
const fs = require('fs'),
  { execFileSync, spawnSync } = require('child_process'),
  { chromium } = require('module').createRequire(__dirname + '/../../apps/web/package.json')(
    '@playwright/test',
  );
const [, , mode, out, arg] = process.argv,
  TOOLS = __dirname,
  D = process.env.REELS_DIR || require('os').homedir() + '/Downloads/mechdost/new-reels/source/ads',
  FPS = 30,
  N = 4;
// 12 steps of L seconds; the website appears after 3, where the music lifts (config.js)
const AD = process.env.AD,
  CFG = require('./config.js')[AD],
  { L, drop: DROP, music: MUSIC } = CFG,
  TALK = (CFG.talk || []).reduce((s, x) => s + x.dur, 0),
  END = CFG.talk ? TALK + 5.5 : (CFG.cut || [18]).at(-1),
  DUR = Math.round((END / 1.5) * L * FPS) / FPS;
process.chdir(D);
// Sound of a talking Reel: every voice line at its mouth's start, the music low under it and full from the website on.
const talkSound = () => {
  let at = 0;
  const inputs = [],
    parts = [`[1:a]volume='if(lt(t,${TALK}),0.13,0.8)':eval=frame[m]`];
  const voices = [];
  CFG.talk.forEach((x, k) => {
    const file = `${D}/${AD}/${x.id}.mp3`;
    const info = spawnSync('ffmpeg', ['-nostdin', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], {
      encoding: 'utf8',
    }).stderr;
    const gain = -17 - Number(/mean_volume: (-?[\d.]+)/.exec(info)[1]);
    inputs.push('-i', file);
    parts.push(`[${k + 2}:a]asplit=${x.fit.length}${x.fit.map((_, n) => `[s${k}_${n}]`).join('')}`);
    // each phrase [voice start, voice end, mouth start, mouth end] goes to the moment the mouth says it
    x.fit.forEach(([a, b, from, to], n) => {
      const tempo = Math.min(1.25, Math.max(0.85, (b - a) / (to - from)));
      const ms = Math.round((at + from - x.from) * 1000);
      parts.push(
        `[s${k}_${n}]atrim=${Math.max(0, a - 0.03)}:${b + 0.06},asetpts=PTS-STARTPTS,atempo=${tempo.toFixed(3)},volume=${gain.toFixed(1)}dB,aresample=48000,adelay=${ms}:all=1[v${k}_${n}]`,
      );
      voices.push(`[v${k}_${n}]`);
    });
    at += x.dur;
  });
  parts.push(
    `[m]${voices.join('')}amix=inputs=${voices.length + 1}:duration=first:normalize=0,afade=t=out:st=${DUR - 1.2}:d=1.2,loudnorm=I=-14:TP=-2,alimiter=limit=0.8:level=false[a]`,
  );
  return { inputs, filter: parts.join(';') };
};
(async () => {
  const br = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const page = async () => {
    const p = await br.newPage({ viewport: { width: 1080, height: 1920 } });
    p.on('pageerror', (e) => console.log('ERR', e.message));
    await p.goto('file://' + TOOLS + '/page.html?ad=' + AD + '&media=' + encodeURIComponent('file://' + D));
    await p.evaluate(() => Promise.all([600, 700, 800].map((w) => document.fonts.load(w + ' 40px Poppins'))));
    if (!(await p.evaluate(() => document.fonts.check('800 40px Poppins')))) throw Error('font');
    await p.evaluate((l) => setup(l), fs.readFileSync(TOOLS + '/logo.svg', 'utf8'));
    return p;
  };
  const shot = async (p, t, f) => {
    await p.evaluate((t) => draw(t), t);
    await p.screenshot({ path: f, type: 'jpeg', quality: 94 });
  };
  if (mode === 'sheet') {
    const p = await page(),
      ts = arg.split(',').map(Number);
    const d = out + '.d';
    fs.mkdirSync(d, { recursive: true });
    for (let i = 0; i < ts.length; i++) await shot(p, ts[i], `${d}/${i}.jpg`);
    execFileSync('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-i',
      d + '/%d.jpg',
      '-vf',
      `scale=270:-2,tile=${Math.ceil(ts.length / 2)}x2`,
      '-frames:v',
      '1',
      out,
    ]);
  } else {
    const d = D + '/out-' + process.pid;
    fs.rmSync(d, { recursive: true, force: true });
    fs.mkdirSync(d);
    const T = DUR * FPS;
    await Promise.all(
      [...Array(N)].map(async (_, k) => {
        const p = await page();
        for (let f = Math.floor((k * T) / N); f < Math.floor(((k + 1) * T) / N); f++)
          await shot(
            p,
            Math.min(END - 0.01, ((f / FPS) * 1.5) / L),
            `${d}/${String(f).padStart(4, '0')}.jpg`,
          );
      }),
    );
    execFileSync('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-framerate',
      FPS,
      '-i',
      d + '/%04d.jpg',
      '-ss',
      String(DROP - (CFG.talk ? TALK : 3 * L)),
      '-t',
      DUR,
      '-i',
      D + '/../music/' + MUSIC,
      ...(CFG.talk ? talkSound().inputs : []),
      '-vf',
      'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
      '-c:v',
      'libx264',
      '-crf',
      '18',
      '-preset',
      'fast',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      ...(CFG.talk
        ? ['-filter_complex', talkSound().filter, '-map', '0:v', '-map', '[a]']
        : ['-af', `afade=t=out:st=${DUR - 1.2}:d=1.2,loudnorm=I=-14:TP=-2,alimiter=limit=0.8:level=false`]),
      '-ar',
      '48000',
      '-t',
      DUR,
      '-movflags',
      '+faststart',
      out,
    ]);
    fs.rmSync(d, { recursive: true });
  }
  await br.close();
})().catch((e) => {
  console.log(e);
  process.exit(1);
});
