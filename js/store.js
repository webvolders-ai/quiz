// The quiz (with photos, sound and video) stays in this browser. Nothing is uploaded.
import { uid } from './common.js';
const MEDIA = ['image', 'reveal', 'audio', 'video', 'page', 'slideQ', 'slideA'];
export const color = (v, d) => /^#[0-9a-f]{6}$/i.test(v) ? v : d;
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open('live-quiz', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const run = async (mode, f) => {
  const d = await db();
  try { return await new Promise((ok, no) => { const t = d.transaction('kv', mode), r = f(t.objectStore('kv')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); }
  finally { d.close(); }
};
export const loadPack = () => run('readonly', s => s.get('pack')).catch(() => null);
export const savePack = p => run('readwrite', s => s.put(p, 'pack'));

export const CLOCKS = { manual: 'I start the timer', auto: 'Timer starts after 3 seconds', none: 'No timer', click: 'No timer, but I open the question' };
const text = (v, n = 400) => String(v ?? '').slice(0, n);
// "Ann, Bob and Carl" on one line is one team.
export const crews = v => String(v ?? '').split('\n').map(l => l.split(/\s*[,&+]\s*|\s+(?:en|and)\s+/i).map(n => n.trim().slice(0, 24)).filter(Boolean).slice(0, 6)).filter(l => l.length).slice(0, 20);
export function clean(p) {
  if (!p || !Array.isArray(p.items)) throw new Error('This is not a quiz file.');
  const used = new Set(p.items.map(i => Number(i.tag)).filter(Boolean)); let free = 0;
  const tag = i => { if (Number(i.tag)) return Number(i.tag); do free++; while (used.has(free)); return free; };
  return {
    id: text(p.id, 40) || uid(), title: text(p.title, 80) || 'Quiz', host: text(p.host, 40), shots: p.shots !== false, theme: { bg: color(p.theme?.bg, '#ffffff'), accent: color(p.theme?.accent, '#c8102e') }, clock: CLOCKS[p.clock] ? p.clock : 'none', mascot: p.mascot instanceof Blob ? p.mascot : null,
    faces: (Array.isArray(p.faces) ? p.faces : []).filter(f => f?.image instanceof Blob).slice(0, 40).map(f => ({ name: text(f.name, 24), image: f.image })), // heads on the reels of the team reveal
    teams: crews(Array.isArray(p.teams) ? p.teams.map(t => Array.isArray(t) ? t.join(',') : '').join('\n') : ''),
    items: p.items.map(i => {
      const m = Object.fromEntries(MEDIA.map(k => [k, i[k] instanceof Blob ? i[k] : null]));
      const id = text(i.id, 40) || uid();
      if (i.kind === 'slide') return { id, kind: 'slide', title: text(i.title, 120), sub: text(i.sub), list: (i.list || []).map(x => text(x)), numbered: !!i.numbered, image: m.image, video: m.video, page: m.page, strip: color(i.strip, ''), box: Array.isArray(i.box) && i.box.length === 4 ? i.box.map(n => Math.min(1, Math.max(0, Number(n) || 0))) : null };
      return { id, kind: 'question', tag: tag(i), text: text(i.text), type: i.type === 'choice' ? 'choice' : 'typed', options: [0, 1, 2, 3].map(k => text(i.options?.[k], 120)), correct: Number(i.correct) || 0, accept: (i.accept || []).map(x => text(x, 80)), strict: !!i.strict, time: Math.min(300, Math.max(5, Number(i.time) || 20)), double: !!i.double, practice: !!i.practice, cover: !!i.cover, zoom: Array.isArray(i.zoom) && i.zoom.every(v => Number(v) >= 0) && (i.zoom.length === 3 ? i.zoom[2] > 1 : i.zoom.length === 4 && i.zoom[2] > 0 && i.zoom[3] > 0 && i.zoom[0] + i.zoom[2] < 1.001 && i.zoom[1] + i.zoom[3] < 1.001) ? i.zoom.map(Number) : null, round: text(i.round, 60), clock: CLOCKS[i.clock] ? i.clock : '', note: text(i.note), start: Math.max(0, Number(i.start) || 0), length: Math.max(0, Number(i.length) || 0), image: m.image, reveal: m.reveal, audio: m.audio, slideQ: m.slideQ, slideA: m.slideA, stripQ: color(i.stripQ, ''), stripA: color(i.stripA, '') };
    }),
  };
}
export async function importFile(file) {
  let p;
  try { p = JSON.parse(await file.text()); } catch { throw new Error('This file cannot be read. Choose a .quiz.json file.'); }
  const blob = async v => typeof v === 'string' && v.startsWith('data:') ? (await fetch(v)).blob() : null;
  for (const i of p.items || []) for (const k of MEDIA) i[k] = await blob(i[k]);
  p.mascot = await blob(p.mascot);
  p.faces = await Promise.all((Array.isArray(p.faces) ? p.faces : []).map(async f => ({ name: f?.name, image: await blob(f?.image) })));
  return clean(p);
}
const dataUrl = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
export async function exportFile(p) {
  const items = [];
  for (const i of p.items) { const o = { ...i }; for (const k of MEDIA) if (o[k]) o[k] = await dataUrl(o[k]); else delete o[k]; items.push(o); }
  return new Blob([JSON.stringify({ ...p, mascot: p.mascot ? await dataUrl(p.mascot) : null, faces: await Promise.all((p.faces || []).map(async f => ({ name: f.name, image: await dataUrl(f.image) }))), items })], { type: 'application/json' });
}
// Phone photos are far bigger than a TV needs.
export async function shrink(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  const b = await createImageBitmap(file).catch(() => null);
  if (!b) return file;
  const s = Math.min(1, 1920 / Math.max(b.width, b.height));
  if (s === 1 && file.size < 1.5e6) return file;
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(b.width * s), height: Math.round(b.height * s) });
  c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(x => ok(x || file), file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp', .9));
}
export const demo = () => clean({
  id: 'demo', title: 'Demo quiz', host: '', shots: false, items: [
    { kind: 'slide', title: 'Demo quiz', sub: 'Join with your phone' },
    { kind: 'question', round: 'Warming up', text: 'What is the capital of the Netherlands?', accept: ['Amsterdam'], time: 20 },
    { kind: 'question', round: 'Warming up', text: 'Which planet is the largest?', type: 'choice', options: ['Mars', 'Jupiter', 'Venus', 'Saturn'], correct: 1, time: 15 },
    { kind: 'question', round: 'Quick maths', text: 'What is 12 × 12?', accept: ['144'], time: 15 },
    { kind: 'slide', title: "That's it!", sub: 'Time for the podium' },
  ],
});
