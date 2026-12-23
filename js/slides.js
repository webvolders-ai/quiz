// Turns a PDF of your own slides into the quiz. A small label in the bottom
// strip of a slide says what it is: Q5 is question 5, A5 its answer, VIDEO the
// slide with the video. Every other page is shown as a normal slide.
import { uid } from './common.js';
const WIDTH = 1920, STRIP = .15;
const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

function label(items) {
  const one = items.map(t => t.trim()).map(t => /^([QA])\s*(\d{1,3})$/.exec(t) || /^(VIDEO)$/.exec(t)).find(Boolean);
  const m = one || /(VIDEO)|([QA])(\d{1,3})/.exec(items.join('').replace(/\s/g, ''));
  if (!m) return null;
  if (m[0].trim() === 'VIDEO') return { kind: 'video' };
  const [k, n] = one ? [m[1], m[2]] : [m[2], m[3]];
  return { kind: k, n: Number(n) };
}
export async function readPdf(file, progress) {
  const pdfjs = await import('../vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  let doc;
  try { doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise; } catch { throw new Error('This PDF cannot be read. Download it from Google Slides again.'); }
  const pages = [], c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  for (let i = 1; i <= doc.numPages; i++) {
    progress?.(i, doc.numPages);
    const page = await doc.getPage(i), base = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: WIDTH / base.width });
    c.width = Math.round(v.width); c.height = Math.round(v.height);
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: x, viewport: v }).promise;
    const low = [], high = [];
    for (const t of (await page.getTextContent()).items) if (t.str?.trim()) {
      const [, y] = v.convertToViewportPoint(t.transform[4], t.transform[5]);
      (y > c.height * (1 - STRIP) ? low : high).push({ s: t.str, h: Math.hypot(t.transform[2], t.transform[3]) });
    }
    const max = Math.max(0, ...high.map(t => t.h)), [r, g, b] = x.getImageData(Math.round(c.width * .01), Math.round(c.height * .95), 1, 1).data;
    const [r2, g2, b2] = x.getImageData(Math.round(c.width * .01), Math.round(c.height * .02), 1, 1).data;
    pages.push({ label: label(low.map(t => t.s)), title: high.filter(t => t.h > max * .95).map(t => t.s.trim()).join(' ').replace(/\s+/g, ' ').trim(), strip: hex(r, g, b), back: hex(r2, g2, b2), blob: await new Promise(ok => c.toBlob(ok, 'image/webp', .9)) });
    page.cleanup();
  }
  await doc.destroy();
  if (!pages.length) throw new Error('This PDF has no pages.');
  return pages;
}
export function applySlides(pack, pages) {
  const qs = pack.items.filter(i => i.kind === 'question'), byTag = new Map(qs.map(q => [q.tag, q])), film = pack.items.find(i => i.video)?.video || null;
  const items = [], report = { slides: 0, linked: 0, noQ: [], noA: [], unknown: [], filled: [], film: false };
  for (const q of qs) { q.slideQ = q.slideA = null; q.cover = true; }
  const slide = (p, video = null) => { report.slides++; items.push({ id: uid(), kind: 'slide', title: p.title.slice(0, 120), sub: '', list: [], numbered: false, image: null, video, page: p.blob, strip: p.strip, box: null }); };
  pages.forEach((p, i) => {
    const l = p.label, q = l && byTag.get(l.n);
    if (l?.kind === 'video') { report.film = true; return slide(p, film); }
    if (!l) return slide(p);
    if (!q) { report.unknown.push(l.kind + l.n); return slide(p); }
    // The same label twice: earlier copies build up, the last one is the real one.
    const later = pages.slice(i + 1).some(o => o.label?.kind === l.kind && o.label.n === l.n);
    if (l.kind === 'Q') { if (later) return slide(p); q.slideQ = p.blob; q.stripQ = p.strip; items.push(q); report.linked++; }
    else if (!later) {
      q.slideA = p.blob; q.stripA = p.strip;
      if (q.type === 'typed' && !q.accept.length && p.title && !/[[\]]/.test(p.title)) { q.accept = [p.title.slice(0, 80)]; report.filled.push(q.tag); }
    }
  });
  for (const q of qs) {
    if (!q.slideQ) { report.noQ.push(q.tag); const k = qs.indexOf(q), at = k ? items.indexOf(qs[k - 1]) + 1 : 0; items.splice(at, 0, q); }
    else if (!q.slideA) report.noA.push(q.tag);
  }
  if (film && !report.film) items.unshift({ id: uid(), kind: 'slide', title: 'Video', sub: '', list: [], numbered: false, image: null, video: film, page: null, strip: '' });
  pack.items = items;
  const back = pages.find(p => !p.label)?.back || pages[0].back; pack.theme = { ...pack.theme, bg: back };
  return report;
}
