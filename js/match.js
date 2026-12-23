// Decides whether a typed answer is right. Forgiving about capitals, accents,
// spaces, "the", units and small typos, but strict about numbers.
const UNITS = /\b(euros?|eur|dollars?|usd|years?( old)?|jaar|viewers?|kijkers|reps?|stuks|men|mannen)\b/g;

export function normalize(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/['’`´]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    .replace(/^(the|a|an|de|het|een) (?=.)/, '');
}
export function toNumber(s) {
  let t = String(s ?? '').toLowerCase().replace(/[€$£%]/g, ' ').replace(UNITS, ' ').replace(/\s+/g, '');
  if (!/^-?\d[\d.,]*$/.test(t)) return null;
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '');
  else t = t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
export function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i), before = null;
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (before && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    before = prev; prev = row;
  }
  return prev[b.length];
}
export function isCorrect(q, value) {
  if (value === null || value === undefined || value === '') return false;
  if (q.type === 'choice') return Number(value) === Number(q.correct);
  const num = toNumber(value), a = normalize(value).replace(/ /g, '');
  if (!a) return false;
  return (q.accept || []).some(x => {
    const want = toNumber(x);
    if (want !== null) return num === want;
    const b = normalize(x).replace(/ /g, '');
    if (!b) return false;
    if (a === b) return true;
    if (/\d/.test(a + b) || q.strict) return false;
    const slack = b.length >= 9 ? 2 : b.length >= 5 ? 1 : 0;
    return Math.abs(a.length - b.length) <= slack && distance(a, b) <= slack;
  });
}
export const answerText = q => q.type === 'choice' ? (q.options || [])[q.correct] ?? '' : (q.accept || [])[0] ?? '';
export const isReady = q => q.kind !== 'question' || (q.type === 'choice'
  ? (q.options || []).filter(o => o.trim()).length > 1 && !!answerText(q).trim()
  : (q.accept || []).some(x => x.trim()));
