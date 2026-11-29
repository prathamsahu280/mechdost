const COLOURS = ['#ff6a2b', '#ffb347', '#3ddc97', '#eef3fa'];

/**
 * A short burst of confetti on the page's canvas (milestone, new vehicle). Does nothing when motion is reduced. The
 * canvas is `hidden` outside the burst, so an idle full-screen overlay never sits over the page.
 */
export function confetti(canvas: HTMLCanvasElement | null): void {
  if (!canvas || globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.hidden = false;
  canvas.width = globalThis.innerWidth;
  canvas.height = globalThis.innerHeight;
  const bits = Array.from({ length: 90 }, () => ({
    x: canvas.width / 2,
    y: canvas.height * 0.35,
    vx: (Math.random() - 0.5) * 12,
    vy: -Math.random() * 12 - 4,
    r: Math.random() * 6 + 3,
    c: COLOURS[Math.floor(Math.random() * COLOURS.length)] ?? '#ff6a2b',
    a: Math.random() * 6,
  }));
  let frame = 0;
  const step = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of bits) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.35;
      p.a += 0.2;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      ctx.restore();
    }
    frame += 1;
    if (frame < 90) requestAnimationFrame(step);
    else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.hidden = true;
    }
  };
  requestAnimationFrame(step);
}
