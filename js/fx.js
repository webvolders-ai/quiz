// Short animations. Everything is gone within three seconds.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function confetti({ amount = 140, from = [.5, .4], colors = ['#c8102e', '#1d7a46', '#f2b632', '#245a86', '#ffffff'], spread = 1 } = {}) {
  if (calm()) return;
  document.querySelector('#confetti')?.remove();
  const c = Object.assign(document.createElement('canvas'), { id: 'confetti' }), d = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight;
  c.width = W * d; c.height = H * d; c.setAttribute('aria-hidden', 'true'); document.body.append(c);
  const x = c.getContext('2d'); x.scale(d, d);
  const k = Math.max(W, H) / 1000, bits = Array.from({ length: amount }, (_, i) => { const a = Math.random() * Math.PI * 2, v = (250 + Math.random() * 750) * k * spread; return { x: W * from[0], y: H * from[1], vx: Math.cos(a) * v, vy: Math.sin(a) * v - 420 * k, w: (7 + Math.random() * 9) * k + 2, r: Math.random() * 6, s: (Math.random() - .5) * 14, c: colors[i % colors.length] }; });
  const t0 = performance.now(); let last = t0;
  (function step(t) {
    const dt = Math.min(.04, Math.max(0, t - last) / 1000), age = (t - t0) / 1000; last = t;
    if (age > 2.4 || !c.isConnected) return c.remove();
    x.clearRect(0, 0, W, H); x.globalAlpha = Math.min(1, (2.4 - age) * 2);
    for (const b of bits) { b.vx *= 1 - 1.8 * dt; b.vy = b.vy * (1 - 1.2 * dt) + 1150 * k * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.s * dt; x.save(); x.translate(b.x, b.y); x.rotate(b.r); x.scale(1, Math.abs(Math.cos(b.r * 1.7)) + .15); x.fillStyle = b.c; x.fillRect(-b.w / 2, -b.w / 3, b.w, b.w * .66); x.restore(); }
    requestAnimationFrame(step);
  })(t0);
}
export function mascot(src, mood) {
  document.querySelector('#mascot')?.remove(); if (!src || calm()) return;
  const i = Object.assign(new Image(), { id: 'mascot', src, alt: '' }); i.className = mood; i.onanimationend = () => i.remove(); i.onerror = () => i.remove(); document.body.append(i);
}
export const clearFx = () => document.querySelectorAll('#mascot, #confetti').forEach(e => e.remove());
export const TICK = '<svg class="mark tick" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54"/><path d="M34 62l18 18 35-40"/></svg>';
export const CROSS = '<svg class="mark cross" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54"/><path d="M41 41l38 38"/><path d="M79 41l-38 38"/></svg>';
export const GLASS = '<svg class="mark glass" viewBox="0 0 120 120" aria-hidden="true"><defs><clipPath id="gl"><path d="M36 22h48l-7 76H43z"/></clipPath></defs><g clip-path="url(#gl)"><rect class="drink" x="30" y="36" width="60" height="64"/></g><path class="rim" d="M33 18h54l-8 84H41z"/></svg>';
