export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = (n = 12) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
// Letters that are easy to read across a room: no I, O, 0 or 1.
export const roomCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
export const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join('');
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};

const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export const ink = h => lum(h) > .3 ? '#1b1b1b' : '#ffffff';
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
export function theme(t) {
  if (!/^#[0-9a-f]{6}$/i.test(t?.bg) || !/^#[0-9a-f]{6}$/i.test(t?.accent)) return;
  const s = document.documentElement.style, fg = ink(t.bg);
  s.setProperty('--bg', t.bg); s.setProperty('--fg', fg); s.setProperty('--ac', t.accent); s.setProperty('--acfg', ink(t.accent));
  s.setProperty('--actext', contrast(t.accent, t.bg) >= 3 ? t.accent : fg);
}
