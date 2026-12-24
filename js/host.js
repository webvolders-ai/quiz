import { $, $$, esc, hash, ink, roomCode, store, theme } from './common.js';
import { answerText, isCorrect, isReady } from './match.js';
import { connect } from './net.js';
import { clean, demo, exportFile, importFile, loadPack, savePack } from './store.js';
import { openEditor } from './editor.js';
import { applySlides, readPdf } from './slides.js';
import { clearFx, confetti, mascot } from './fx.js';
import { drawTeams, spinning, stopSpin } from './draw.js';

const app = $('#app'), bar = $('#bar'), dlg = $('#dlg'), FRESH = 3000, GRACE = 1400;
let pack = null, S = null, net = null, online = 0, seq = 0, urls = new Map(), audio = null, clipTimer, readyTimer, closeTimer, tickTimer, mute = !!store.get('quiz-mute');

/* ---------- small helpers ---------- */
const item = () => pack.items[S.pos];
const questions = () => pack.items.filter(i => i.kind === 'question');
const counted = () => questions().filter(q => !q.practice);
const url = b => { if (!b) return ''; if (!urls.has(b)) urls.set(b, URL.createObjectURL(b)); return urls.get(b); };
const clockOf = q => q.clock || pack.clock;
// A right answer is worth 500 points, plus up to 300 for speed, measured against the timer.
// Without a timer that is a full minute, so a few seconds of typing hardly matter.
const timed = q => ['manual', 'auto'].includes(clockOf(q));
const span = q => (timed(q) ? q.time : 60) * 1000;
const worth = (q, ms) => q.practice ? 0 : Math.round((q.double ? 2 : 1) * (500 + 300 * (ms < 500 ? 1 : 1 - Math.min(1, ms / span(q)))));
const after = q => { const l = counted(); return l[l.indexOf(q) + 1]; };
// The scoreboard comes after the last question of a round. After the very last round the podium follows.
const roundEnds = q => { const n = after(q); return !q.practice && !!n && n.round !== q.round; };
const save = () => S && store.set('quiz-session', S);
const say = msg => { let t = $('#toast'); if (!t) { t = document.createElement('p'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); } t.textContent = msg; t.hidden = false; clearTimeout(t._t); t._t = setTimeout(() => t.hidden = true, 5000); };

let ac;
function beep(freq, at = 0, len = .12, vol = .12) {
  if (mute) return;
  try {
    ac ||= new AudioContext(); const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
    o.type = 'triangle'; o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
  } catch { /* no sound */ }
}
function stopAudio() { clearTimeout(clipTimer); audio?.pause(); audio = null; }
function playClip(full) {
  const q = item(); if (!q?.audio) return;
  stopAudio(); const a = audio = new Audio(url(q.audio));
  const go = () => { a.currentTime = q.start || 0; a.play().then(() => { const s = full ? 20 : q.length || 0; if (s) clipTimer = setTimeout(() => a.pause(), s * 1000); }).catch(() => say('The browser blocked the sound. Press Play song.')); };
  a.readyState >= 1 ? go() : a.onloadedmetadata = go;
  a.onerror = () => say('This sound file cannot be played.');
}

/* ---------- scores: always worked out from the stored answers ---------- */
function judge(q) {
  const r = S.res[q.id], by = {}; if (!r?.done) return null;
  for (const id of r.roster) {
    if (!S.teams[id]) continue;
    const a = r.ans[id], ok = r.over?.[id] ?? (a ? isCorrect(q, a.v) : false);
    const pts = !ok ? 0 : worth(q, a?.ms ?? Infinity);
    by[id] = { ok, pts, v: a ? a.v : null };
  }
  const l = Object.values(by); return { by, all: l.length > 0 && l.every(x => x.ok) };
}
function standings() {
  const t = Object.fromEntries(Object.entries(S.teams).map(([id, x]) => [id, { id, pid: x.pid, name: x.name, score: x.adj || 0, shots: 0 }])); let host = 0;
  for (const q of counted()) { const j = judge(q); if (!j) continue; if (j.all) host++; for (const id in j.by) { t[id].score += j.by[id].pts; if (!j.by[id].ok) t[id].shots++; } }
  const list = Object.values(t).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  list.forEach((x, i) => x.rank = i && list[i - 1].score === x.score ? list[i - 1].rank : i + 1);
  return { list, host };
}

/* ---------- network ---------- */
function publicState() {
  const it = item(), isQ = it?.kind === 'question' && !['teams', 'lobby', 'end', 'board'].includes(S.ph), r = isQ && S.res[it.id], j = isQ && S.ph === 'reveal' ? judge(it) : null;
  const st = standings().list, qs = counted();
  const s = { seq: seq = Math.max(seq + 1, Date.now()), ph: S.ph, host: pack.host, shots: pack.shots, theme: pack.theme, removed: S.removed, teams: st.map(t => ({ p: t.pid, n: t.name, s: t.score, r: t.rank, sh: t.shots })) };
  if (isQ) s.q = { id: it.id, round: r?.round || 0, n: qs.indexOf(it) + 1, of: qs.length, practice: it.practice, text: it.text, type: it.type, ...(it.type === 'choice' ? { options: opts(it) } : {}) };
  if (['open', 'closed'].includes(S.ph)) { if (S.ph === 'open' && S.ends) s.remain = Math.max(0, S.ends - Date.now()); s.answered = Object.keys(r.ans).map(id => S.teams[id]?.pid); }
  if (j) s.res = { answer: answerText(it), all: j.all, by: Object.fromEntries(Object.entries(j.by).map(([id, x]) => [S.teams[id].pid, x])) };
  if (S.ph === 'end') s.won = S.step >= order().length;
  return s;
}
const opts = q => q.options.map((t, i) => ({ t, i })).filter(o => o.t.trim());
let castTimer; const cast = () => { clearTimeout(castTimer); castTimer = setTimeout(() => S && net?.send(publicState()), 60); };
setInterval(() => S && net?.send(publicState()), 2000);

async function onMessage(m) {
  if (!S || !m || typeof m.id !== 'string' || !/^[a-z0-9]{8,40}$/.test(m.id)) return;
  if (m.t === 'join') {
    const name = String(m.name || '').trim().slice(0, 24); if (!name) return;
    const old = S.teams[m.id];
    if (old) { if (old.asked !== name && !old.renamed) { old.name = old.asked = name; save(); refresh(); } return cast(); }
    if (Object.keys(S.teams).length >= 60) return;
    const pid = await hash(m.id); if (!S || S.teams[m.id]) return;
    const taken = new Set(Object.values(S.teams).map(t => t.name.toLowerCase())); let own = name; for (let n = 2; taken.has(own.toLowerCase()); n++) own = `${name.slice(0, 21)} ${n}`;
    S.teams[m.id] = { pid, name: own, asked: name, adj: 0 }; S.removed = S.removed.filter(x => x !== pid);
    save(); beep(660, 0, .1); beep(880, .1, .15); cast(); refresh();
  } else if (m.t === 'ans' && (S.ph === 'open' || (S.ph === 'closed' && Date.now() < S.grace))) {
    const q = item(), r = S.res[q?.id];
    if (!q || q.id !== m.q || r.round !== m.round || !S.teams[m.id] || r.ans[m.id]) return;
    const v = q.type === 'choice' ? Number(m.v) : String(m.v ?? '').trim().slice(0, 60);
    if (q.type === 'choice' ? !opts(q).some(o => o.i === v) : !v) return;
    r.ans[m.id] = { v, ms: Math.max(0, Date.now() - S.began) };
    if (!r.roster.includes(m.id)) r.roster.push(m.id);
    save(); cast(); count();
    if (S.ph === 'open' && r.roster.every(id => r.ans[id] || !S.teams[id])) S.all = true, close();
  }
}
async function goLive() {
  net?.close(); online = 0;
  net = await connect({ room: S.room, role: 'host', onMessage, onStatus: n => { online = n; const e = $('#online'); if (e) { e.textContent = n ? 'Online' : 'No connection'; e.classList.toggle('off', !n); } cast(); } });
}

/* ---------- flow ---------- */
function go(i) {
  stopTimers(); stopAudio(); clearFx();
  if (i < 0) S.ph = 'lobby', S.pos = 0;
  else if (i >= pack.items.length) S.ph = 'end', S.pos = pack.items.length, S.step = 0;
  else {
    S.pos = i; const it = item();
    if (it.kind === 'slide') { S.ph = 'slide'; S.step = it.list.length ? 1 : 0; }
    else if (S.res[it.id]?.done) S.ph = 'reveal';
    else {
      S.res[it.id] = { round: (S.res[it.id]?.round || 0) + 1, roster: [], ans: {} }; const c = clockOf(it);
      if (c === 'none' && !it.audio) return ask();
      S.ph = 'ready'; if (c === 'auto') readyTimer = setTimeout(() => S?.ph === 'ready' && ask(), FRESH);
    }
  }
  show();
}
function stopTimers() { clearTimeout(readyTimer); clearTimeout(closeTimer); clearInterval(tickTimer); }
function ask() {
  stopTimers(); const q = item(), r = S.res[q.id];
  r.roster = Object.keys(S.teams); S.all = false; S.ph = 'open'; S.began = Date.now(); S.ends = timed(q) ? S.began + q.time * 1000 : 0;
  show(); if (q.audio) playClip(); tick();
}
function tick() {
  if (!S.ends) return; let last = 99;
  tickTimer = setInterval(() => {
    const left = S.ends - Date.now(), s = Math.max(0, Math.ceil(left / 1000)), el = $('#left');
    if (el) el.textContent = s; const b = $('#yarn i'); if (b) b.style.width = Math.max(0, left / (S.ends - S.began) * 100) + '%';
    if (s !== last) { if (s <= 5 && s > 0) beep(520 + (5 - s) * 40, 0, .08); last = s; }
    if (left <= 0) close();
  }, 100);
}
// Phones send what is typed so far as soon as a question closes, so wait a moment for that.
function close(answer) {
  if (S.ph === 'open') { stopTimers(); S.ph = 'closed'; S.grace = Date.now() + GRACE; S.ends = 0; show(); if (!answer) beep(330, 0, .3); }
  if (answer) { clearTimeout(closeTimer); closeTimer = setTimeout(reveal, Math.max(0, S.grace - Date.now())); const b = $('#b-next'); if (b) b.disabled = true; }
}
function reveal() {
  if (S?.ph !== 'closed') return; stopTimers(); stopAudio(); const q = item(); S.res[q.id].done = true; S.ph = 'reveal'; show(); celebrate(q);
  if (q.audio) playClip(true);
}
let freshTimer = 0;
function celebrate(q) {
  const l = Object.values(judge(q).by), right = l.filter(x => x.ok).length, slow = q.zoom && q.image && q.type === 'typed' && !q.slideQ && !q.slideA;
  document.body.classList.add('fresh'); clearTimeout(freshTimer); freshTimer = setTimeout(() => document.body.classList.remove('fresh'), slow ? 3400 : 1800);
  if (!l.length) return;
  if (slow) return setTimeout(() => { if (S?.ph === 'reveal' && item() === q) party(q, l, right); }, 1750); // first the whole photo, then the party
  party(q, l, right);
}
function party(q, l, right) {
  const good = right * 2 >= l.length; mascot(url(pack.mascot), good ? 'happy' : 'sad');
  if (right) confetti({ amount: right === l.length ? 240 : 110, from: [.5, right === l.length ? .4 : .85] });
  if (q.audio) return;
  if (good) { beep(523, 0, .18); beep(659, .12, .18); beep(784, .24, .18); beep(1047, .36, .4); } else { beep(311, 0, .28, .16); beep(294, .26, .28, .16); beep(277, .52, .28, .16); beep(247, .78, .7, .16); }
}
const order = () => { const n = Object.keys(S.teams).length; return [2, 1, 0].filter(i => i < n); };
function next() {
  if (S.ph === 'teams') {
    if (spinning()) return; clearFx();
    if (S.step > pack.teams.length) { S.ph = 'lobby'; S.step = 0; return show(); }
    S.step++; spin = S.step <= pack.teams.length; show(); spin = false; return;
  }
  if (S.ph === 'lobby') return go(0);
  if (S.ph === 'slide') { if (S.step && S.step < item().list.length) { S.step++; return show(); } return go(S.pos + 1); }
  if (S.ph === 'ready') return ask();
  if (S.ph === 'open' || S.ph === 'closed') return close(true);
  if (S.ph === 'reveal') { stopAudio(); clearFx(); if (!roundEnds(item())) return go(S.pos + 1); S.ph = 'board'; document.body.classList.add('fresh'); clearTimeout(freshTimer); freshTimer = setTimeout(() => document.body.classList.remove('fresh'), 2200); return show(); }
  if (S.ph === 'board') return go(S.pos + 1);
  if (S.ph === 'end' && S.step <= order().length) {
    S.step++; clearFx(); show(); const n = order().length; if (S.step > n) return;
    if (S.step === n) { confetti({ amount: 320, from: [.5, .35], spread: 1.2 }); mascot(url(pack.mascot), 'happy'); [523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, i * .13, i === 4 ? .8 : .2)); }
    else beep(S.step === 1 ? 392 : 494, 0, .4);
  }
}
let spin = false;
function landed() {
  const last = S.step === pack.teams.length; controls();
  confetti({ amount: last ? 320 : 150, from: [.5, .42] }); if (last) mascot(url(pack.mascot), 'happy');
  (last ? [523, 659, 784, 1047, 1319] : [523, 659, 784]).forEach((f, i, l) => beep(f, .12 + i * .12, i === l.length - 1 ? .7 : .2));
}
function back() {
  if (S.ph === 'teams') { if (S.step) { S.step--; clearFx(); show(); } return; }
  if (S.ph === 'lobby') { if (pack.teams.length) { S.ph = 'teams'; S.step = pack.teams.length + 1; show(); } return; }
  if (S.ph === 'board') { S.ph = 'reveal'; return show(); }
  if (S.ph === 'open' || S.ph === 'closed') return say('Show the answer first.');
  if ((S.ph === 'slide' && S.step > 1) || (S.ph === 'end' && S.step)) { S.step--; clearFx(); return show(); }
  if (S.ph !== 'lobby') go(S.pos - 1);
}
function again() { const id = item().id; S.res[id].done = false; go(S.pos); }

/* ---------- screens ---------- */
const media = (b, alt = '') => b ? `<div class="patch"><img src="${url(b)}" alt="${esc(alt)}"></div>` : '';
function show() { theme(pack.theme); save(); cast(); document.body.dataset.ph = S.ph; bar.hidden = false; draw(); controls(); }
function refresh() { if (['lobby', 'reveal', 'board', 'end'].includes(S.ph)) draw(); count(); }
function count() { const e = $('#count'); if (!e || !['open', 'closed'].includes(S.ph)) return; const r = S.res[item().id], n = Object.keys(r.ans).length, of = r.roster.length; e.hidden = S.ph === 'closed' && S.all; e.textContent = n && n >= of ? 'Everyone answered' : `${n} of ${of} answered`; }

function draw() {
  const it = item(); document.body.style.background = '';
  if (S.ph === 'teams') return drawTeams(app, { teams: pack.teams, step: S.step, face: url(pack.mascot), faces: pack.faces.map(f => ({ who: f.name, src: url(f.image) })), spin, beep, landed: landed });
  if (S.ph === 'lobby') return lobby();
  if (S.ph === 'end') return podium();
  if (S.ph === 'slide') {
    if (it.page) {
      app.className = 'stage-wrap';
      return void (app.innerHTML = `<div class="stage"><img src="${url(it.page)}" alt="${esc(it.title)}">${it.video ? `<video ${it.box ? `style="inset:auto;left:${it.box[0] * 100}%;top:${it.box[1] * 100}%;width:${it.box[2] * 100}%;height:${it.box[3] * 100}%"` : ''} src="${url(it.video)}" controls autoplay playsinline></video>` : ''}</div>`);
    }
    app.className = 'slide' + (it.image || it.video ? ' has-media' : '');
    const L = it.numbered ? 'ol' : 'ul';
    app.innerHTML = (it.title || it.sub || it.list.length ? `<section><h1>${esc(it.title)}</h1>${it.sub ? `<p class="sub">${esc(it.sub)}</p>` : ''}${it.list.length ? `<${L}>${it.list.map((x, i) => `<li${i < S.step ? '' : ' class="wait"'}>${esc(x)}</li>`).join('')}</${L}>` : ''}</section>` : '')
      + (it.video ? `<div class="patch"><video src="${url(it.video)}" controls autoplay playsinline></video></div>` : media(it.image));
    return;
  }
  if (S.ph === 'board') return board();
  const qs = counted(), n = qs.indexOf(it) + 1, done = S.ph === 'reveal';
  const own = done ? it.slideA || it.slideQ : it.slideQ;
  if (own) {
    const back = (done ? it.stripA : it.stripQ) || pack.theme.bg;
    app.className = 'stage-wrap ' + S.ph;
    const answer = answerText(it) || 'No answer filled in', stamp = done && !it.slideA ? sticker(answer, it.note) : '';
    document.body.style.background = it.cover ? '' : back;
    app.innerHTML = `<div class="stage ${it.cover ? 'cover' : 'fit'}" style="background:${back}"><img src="${url(own)}" alt="${esc(done ? answer : it.text)}">${stamp}<div class="strip" style="background:${back};color:${ink(back)}">${done ? results(it) : clock(it)}</div></div>`;
    chipClicks(it); return count();
  }
  if (it.image && it.type === 'typed') {
    const answer = answerText(it) || 'No answer filled in', z = it.zoom;
    app.className = 'stage-wrap ' + S.ph;
    app.innerHTML = `<div class="stage fit shots${z ? ' zoomed' : ''}${it.text.length > 70 ? ' wordy' : it.text.length > 36 ? ' lines' : ''}"><header${done ? ' class="gone"' : ''}><h1>${esc(it.text)}</h1></header>
      <div class="frame${z ? ' zoom' : ''}"><img class="a" src="${url(it.image)}" alt="">${done && it.reveal ? `<img class="b" src="${url(it.reveal)}" alt="${esc(answer)}">` : ''}</div>
      ${done ? sticker(answer, it.note) : ''}<div class="strip">${done ? results(it) : clock(it)}</div></div>`;
    if (z) zoomOut($('.frame .a'), z, done); else if (done && it.reveal) swap($('.frame'));
    chipClicks(it); return count();
  }
  const pic = done ? media(it.reveal || it.image) : media(it.image);
  app.className = 'question ' + S.ph + (pic ? ' pic' : '') + (it.text.length > 90 && !done ? ' wordy' : '');
  let low = '';
  if (it.type === 'choice') low = `<div class="opts">${opts(it).map((o, i) => `<div class="opt o${i}${done ? o.i === it.correct ? ' right' : ' dim' : ''}">${S.ph === 'ready' ? '' : esc(o.t)}</div>`).join('')}</div>`;
  if (done) low += results(it);
  app.innerHTML = `<header><p class="k">${done ? esc(it.text) : it.practice ? 'Practice round' : `Question ${n} of ${qs.length}${it.double ? ', double points' : ''}`}</p><h1>${esc(done ? answerText(it) || 'No answer filled in' : it.text)}</h1>${done && it.note ? `<p class="sub">${esc(it.note)}</p>` : ''}</header>
    ${pic || (['open', 'closed'].includes(S.ph) && it.audio) ? `<div class="mid">${pic || '<p class="listen">Listen</p>'}</div>` : ''}<div class="low">${low}</div>
    ${done ? '' : clock(it)}`;
  chipClicks(it);
  count();
}
/* The close up fills the room for the photo. With the answer that same piece grows into the whole photo.
   zoom is [middle x, middle y, scale] or the exact close up as [x, y, width, height], all as parts of the photo. */
async function zoomOut(img, z, done) {
  try { await img.decode(); } catch { /* shown as it is */ }
  if (!img.isConnected) return;
  const n = 1 / z[2], [x, y, w, h] = z.length === 4 ? z : [Math.min(1 - n, Math.max(0, z[0] - n / 2)), Math.min(1 - n, Math.max(0, z[1] - n / 2)), n, n];
  const wide = img.naturalWidth / img.naturalHeight || 1, room = 2.36; /* the room is 2.36 times as wide as high */
  const at = t => {
    const W = w ** (1 - t), H = h ** (1 - t), X = w < 1 ? x * (1 - W) / (1 - w) : 0, Y = h < 1 ? y * (1 - H) / (1 - h) : 0, s = Math.min(room / (W * wide), 1 / H), p = v => (v * 100).toFixed(3) + '%';
    return { transform: `scale(${s.toFixed(4)}) translate(${p(.5 - X - W / 2)}, ${p(.5 - Y - H / 2)})`, clipPath: `inset(${p(Y)} ${p(1 - X - W)} ${p(1 - Y - H)} ${p(X)} round ${(8 / s).toFixed(2)}px)` };
  };
  Object.assign(img.style, at(done ? 1 : 0), { visibility: 'visible' });
  if (done && document.body.classList.contains('fresh') && !matchMedia('(prefers-reduced-motion: reduce)').matches) img.animate(Array.from({ length: 61 }, (_, i) => at((1 - Math.cos(Math.PI * i / 60)) / 2)), { duration: 1700, delay: 150, fill: 'backwards' });
}
// An answer picture with another shape takes the place of the question picture instead of fading in over it.
async function swap(f) {
  const [a, b] = [$('.a', f), $('.b', f)], shape = i => i.naturalWidth / i.naturalHeight; b.style.visibility = 'hidden';
  try { await Promise.all([a.decode(), b.decode()]); } catch { /* shown as it is */ }
  if (Math.abs(shape(a) / shape(b) - 1) > .03) f.classList.add('swap');
  b.style.visibility = '';
}
const sticker = (answer, note) => `<div class="stamp${answer.length > 34 ? ' tiny' : answer.length > 17 ? ' long' : ''}"><b>${esc(answer)}</b>${note ? `<span>${esc(note)}</span>` : ''}</div>`;
const clock = q => {
  const run = S.ph === 'open' && S.ends, dbl = q.double ? '<b class="dbl">Double points</b>' : '';
  const left = S.ph === 'closed' ? `<b class="wide">${S.all ? 'All answers are in' : "Time's up"}</b>` : S.ph === 'ready' ? `<b class="wide">Get ready</b>` : run ? `<div id="yarn"><i style="width:${Math.max(0, S.ends - Date.now()) / (S.ends - S.began) * 100}%"></i></div><b id="left">${Math.max(0, Math.ceil((S.ends - Date.now()) / 1000))}</b>` : '<b class="wide">Take your time</b>';
  return `<div class="time">${left}${dbl}${S.ph === 'ready' ? !timed(q) ? '' : `<span id="count">${q.time} seconds</span>` : '<span id="count"></span>'}</div>`;
};
function chipClicks(it) {
  $$('.chip').forEach(b => b.onclick = () => { const r = S.res[it.id], j = judge(it); (r.over ||= {})[b.dataset.id] = !j.by[b.dataset.id].ok; show(); });
}
function results(q) {
  const j = judge(q), l = Object.entries(j.by).sort((a, b) => b[1].pts - a[1].pts);
  if (!l.length) return '<p class="line">No teams played this question.</p>';
  const losers = l.filter(([, x]) => !x.ok).length;
  const line = q.practice ? 'Practice round, no points' : !pack.shots ? '' : j.all ? (pack.host ? `Everyone was right. ${pack.host} takes a shot!` : 'Everyone was right!') : losers === l.length ? 'Nobody got it. Shots for everyone!' : losers === 1 ? '1 team takes a shot' : `${losers} teams take a shot`;
  // With a lot of teams, the ones that drink come first and the rest is counted.
  const show = l.length > 12 ? [...l].sort((a, b) => a[1].ok - b[1].ok).slice(0, 11) : l, more = l.length - show.length;
  const said = x => x.v === null ? 'No answer' : q.type === 'choice' ? q.options[x.v] : x.v;
  return `${line ? `<p class="line">${esc(line)}</p>` : ''}<div class="chips${l.length > 6 ? ' many' : ''}">${show.map(([id, x], i) => `<button class="chip ${x.ok ? 'ok' : 'no'}" style="--i:${i}" data-id="${id}" title="Click to change right or wrong"><b>${esc(S.teams[id].name)}</b>${x.ok && (q.slideA || q.slideQ || q.type === 'choice' || l.length > 6) ? '' : `<span>${esc(said(x))}</span>`}<i>${q.practice ? x.ok ? 'Right' : 'Wrong' : x.ok ? '+' + x.pts : pack.shots ? 'Shot' : 'Wrong'}</i></button>`).join('')}${more ? `<span class="rest">and ${more} more</span>` : ''}</div>`;
}
// Any number of teams has to fit on the screen: more columns first, then smaller text.
const fit = (n, one, two, room) => { const c = n <= one ? 1 : n <= two ? 2 : 3; return `style="columns:${c};--f:${(room / Math.ceil(n / c) / 2).toFixed(2)}"`; };
const joinUrl = () => { const u = new URL('index.html', location.href); u.search = '?r=' + S.room; const b = new URLSearchParams(location.search).get('broker'); if (b) u.searchParams.set('broker', b); return u.href; };
function lobby() { app.className = 'lobby';
  const qr = window.qrcode(0, 'M'); qr.addData(joinUrl()); qr.make();
  const t = Object.values(S.teams), todo = questions().filter(q => !isReady(q)).length;
  app.innerHTML = `<section class="join"><h1>${esc(pack.title)}</h1><div class="qr">${qr.createSvgTag({ scalable: true, margin: 0 })}</div><p>Scan to join, or go to <b>${esc(new URL('.', location.href).href.replace(/^https?:\/\/|\/$/g, ''))}</b></p><p class="code">${S.room}</p></section>
    <section class="teams"><h2>${t.length ? `${t.length} ${t.length === 1 ? 'team' : 'teams'}` : 'The teams'}</h2>${t.length ? `<ul ${fit(t.length, 8, 18, 36)}>${t.map(x => `<li>${esc(x.name)}</li>`).join('')}</ul>` : '<p>Nobody has joined yet. One phone per team.</p>'}${todo ? `<p class="warn">${todo} ${todo === 1 ? 'question has' : 'questions have'} no answer yet. Open Edit quiz.</p>` : ''}</section>`;
}
function board() { app.className = 'board'; const { list, host } = standings(), q = item(), won = {};
  for (const x of counted()) if (x.round === q.round) { const j = judge(x); for (const id in j?.by) won[id] = (won[id] || 0) + j.by[id].pts; }
  app.innerHTML = `<section><p class="k">${esc(q.round ? 'After ' + q.round : 'So far')}</p><h1>Scoreboard</h1>${rows(list, won)}${drinks(host)}</section>`;
}
const shots = n => `${n} ${n === 1 ? 'shot' : 'shots'}`;
const drinks = n => pack.shots && pack.host && n ? `<p class="sub">${esc(pack.host)} took ${shots(n)}</p>` : '';
const rows = (l, won) => l.length ? `<ol class="rank${l.length > 7 ? ' small' : ''}" ${fit(l.length, 7, 20, 34)}>${l.map((t, i) => `<li style="--i:${l.length - i}"><i>${t.rank}</i><b>${esc(t.name)}</b><span>${[won && l.length <= 14 && `+${won[t.id] || 0} this round`, pack.shots && shots(t.shots)].filter(Boolean).join(', ')}</span><em>${t.score}</em></li>`).join('')}</ol>` : '<p>No teams yet.</p>';
function podium() {
  const { list, host } = standings(), o = order(), n = S.step;
  if (n > o.length) { app.className = 'board'; app.innerHTML = `<section><h1>Final scores</h1>${rows(list)}${drinks(host)}</section>`; return; }
  const seen = new Set(o.slice(0, n)), first = list.filter(t => t.rank === 1).map(t => t.name), done = n === o.length && n;
  app.className = 'podium';
  app.innerHTML = `<section><h1>${done ? esc(first.join(' and ')) + (first.length > 1 ? ' win!' : ' wins!') : o.length ? `The top ${o.length}` : 'The end'}</h1></section>
    <div class="steps">${[1, 0, 2].map(i => list[i] ? `<div class="step s${i}${seen.has(i) ? o[n - 1] === i ? ' now' : '' : ' hide'}"><b>${seen.has(i) ? esc(list[i].name) : '&nbsp;'}</b><div><i>${seen.has(i) ? list[i].rank : '?'}</i><em>${seen.has(i) ? list[i].score : '&nbsp;'}</em></div></div>` : '').join('')}</div>`;
}

/* ---------- quizmaster controls ---------- */
function controls() {
  const it = item(), ph = S.ph;
  const label = { teams: !S.step ? 'Reveal team 1' : S.step < pack.teams.length ? `Reveal team ${S.step + 1}` : S.step === pack.teams.length ? 'All teams' : 'Open the lobby', lobby: 'Start quiz', slide: 'Next', ready: it?.kind !== 'question' ? '' : it.audio ? timed(it) ? 'Play song and start timer' : 'Play song' : timed(it) ? 'Start timer' : 'Open question', open: 'Show answer', closed: 'Show answer', reveal: ph === 'reveal' && roundEnds(it) ? 'Scoreboard' : 'Next', board: 'Next', end: S.step < order().length ? `Show number ${order()[S.step] + 1}` : S.step === order().length ? 'All teams' : '' }[ph];
  bar.innerHTML = `<button id="b-back" ${['open', 'closed'].includes(ph) || (ph === 'lobby' && !pack.teams.length) || (ph === 'teams' && !S.step) ? 'disabled' : ''}>Back</button>${label ? `<button id="b-next" class="main">${label}</button>` : ''}
    ${it?.audio && ['open', 'closed', 'reveal'].includes(ph) ? '<button id="b-play">Play song</button>' : ''}${ph === 'open' && S.ends ? '<button id="b-more">10 more seconds</button>' : ''}${ph === 'reveal' ? '<button id="b-again">Ask again</button>' : ''}
    <span class="gap"></span><span id="online" class="${online ? '' : 'off'}">${online ? 'Online' : 'No connection'}</span><span class="room">${S.room}</span>
    <button id="b-teams">Teams</button>${ph === 'teams' ? '<button id="b-skip">Skip to lobby</button>' : ''}${ph === 'lobby' ? '<button id="b-edit">Edit quiz</button>' : ''}<button id="b-mute">${mute ? 'Sound on' : 'Mute'}</button><button id="b-full">Full screen</button><button id="b-stop">Stop quiz</button>`;
  const on = (id, f) => { const e = $('#' + id); if (e) e.onclick = () => { f(); e.blur(); }; };
  on('b-back', back); on('b-next', next); on('b-play', () => playClip(ph === 'reveal')); on('b-again', again); on('b-teams', teams);
  on('b-more', () => { S.ends += 10000; cast(); });
  on('b-skip', () => { stopSpin(); clearFx(); S.ph = 'lobby'; S.step = 0; show(); });
  on('b-edit', edit); on('b-mute', () => { mute = !mute; store.set('quiz-mute', mute); controls(); });
  on('b-full', () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}));
  on('b-stop', () => confirmBox('Stop this quiz?', 'All teams and scores will be deleted. Your questions stay.', 'Stop quiz', () => { stopTimers(); stopAudio(); stopSpin(); net?.close(); net = null; S = null; unlock?.(); clearFx(); store.del('quiz-session'); home(); }));
}
function confirmBox(h, p, yes, f) {
  dlg.innerHTML = `<h2>${esc(h)}</h2><p>${esc(p)}</p><div class="row"><button class="btn" id="y">${esc(yes)}</button><button class="btn plain" id="n">Cancel</button></div>`;
  dlg.showModal(); $('#y').onclick = () => { dlg.close(); f(); }; $('#n').onclick = () => dlg.close();
}
function teams() {
  const { list } = standings();
  dlg.innerHTML = `<h2>Teams</h2>${list.length ? `<table>${list.map(t => `<tr data-id="${t.id}"><td><input value="${esc(t.name)}" maxlength="24" aria-label="Team name"></td><td class="num">${t.score}</td><td><button data-a="-100">-100</button><button data-a="100">+100</button></td><td><button data-x>Remove</button></td></tr>`).join('')}</table>` : '<p>No teams yet.</p>'}<div class="row"><button class="btn" id="n">Close</button></div>`;
  if (!dlg.open) dlg.showModal(); $('#n').onclick = () => dlg.close();
  $$('tr', dlg).forEach(tr => {
    const T = S.teams[tr.dataset.id], done = () => { save(); cast(); refresh(); };
    $('input', tr).onchange = e => { const v = e.target.value.trim(); if (v) { T.name = v; T.renamed = true; done(); } };
    $$('[data-a]', tr).forEach(b => b.onclick = () => { T.adj = (T.adj || 0) + Number(b.dataset.a); done(); teams(); });
    $('[data-x]', tr).onclick = () => { S.removed = [...S.removed, T.pid].slice(-30); delete S.teams[tr.dataset.id]; done(); teams(); };
  });
}
addEventListener('keydown', e => {
  if (!S || bar.hidden || dlg.open || e.repeat || $('#b-next')?.disabled || /INPUT|TEXTAREA|SELECT|VIDEO/.test(e.target.tagName)) return;
  if (e.target.tagName === 'BUTTON' && [' ', 'Enter'].includes(e.key)) return;
  if (['ArrowRight', ' ', 'PageDown', 'Enter'].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); back(); }
  else if (e.key.toLowerCase() === 'p') playClip(S.ph === 'reveal');
  else if (e.key.toLowerCase() === 'f') $('#b-full')?.click();
});
let idle; const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => S && S.ph !== 'lobby' && document.body.classList.add('idle'), 2500); };
addEventListener('mousemove', wake); addEventListener('focusin', wake);

/* ---------- start page ---------- */
async function live(session) {
  // Two open tabs would both control the same phones.
  const claim = () => new Promise(ok => navigator.locks.request('live-quiz-host', { ifAvailable: true }, l => { ok(!!l); return l && new Promise(free => unlock = free); }).catch(() => ok(true)));
  let mine = !navigator.locks;
  for (let i = 0; !mine && i < 8; i++) if (!(mine = await claim())) await new Promise(r => setTimeout(r, 250));
  if (!mine) {
    bar.hidden = true; app.className = 'home'; app.innerHTML = '<section><h1>Already open</h1><p class="sub">This quiz runs in another tab. Use that one, or close it and reload this page.</p></section>'; return;
  }
  S = session || { room: roomCode(), pack: pack.id, teams: {}, removed: [], res: {}, pos: 0, step: 0, ph: pack.teams.length ? 'teams' : 'lobby' };
  await goLive(); awake();
  if (S.pos > pack.items.length || (!item() && !['teams', 'lobby', 'end'].includes(S.ph)) || (S.ph === 'ready' && item().kind !== 'question')) return go(0);
  if (S.ph === 'ready') return go(S.pos);
  if (S.ph === 'teams' && !pack.teams.length) S.ph = 'lobby';
  show(); if (S.ph === 'open') { count(); tick(); }
}
let unlock;
const awake = () => S && navigator.wakeLock?.request('screen').catch(() => {});
document.addEventListener('visibilitychange', () => document.hidden || awake());
function edit() {
  bar.hidden = true; document.body.dataset.ph = 'edit'; theme({ bg: '#ffffff', accent: '#c8102e' });
  openEditor(app, pack, { save: savePack, download, pdf: slidesFile, done: () => { urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); S ? show() : home(); }, say, confirmBox });
}
async function download() {
  const a = document.createElement('a'); a.href = URL.createObjectURL(await exportFile(pack));
  a.download = (pack.title.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '') || 'quiz') + '.quiz.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
async function slidesFile(file) {
  dlg.innerHTML = '<h2>Reading your slides</h2><p id="pg">One moment</p>'; dlg.showModal(); dlg.oncancel = e => e.preventDefault();
  try {
    const pages = await readPdf(file, (i, n) => $('#pg').textContent = `Slide ${i} of ${n}`), r = applySlides(pack, pages); pack = Object.assign(pack, clean(pack)); await savePack(pack);
    const tags = (l, k) => l.map(n => k + n).join(', '), li = [];
    li.push(`${r.linked} of ${questions().length} questions have their own slide. ${r.slides} other slides.`);
    if (r.filled.length) li.push(`Answer taken from the slide: ${tags(r.filled, 'A')}. Check these in Edit quiz.`);
    if (r.noQ.length) li.push(`No slide found for ${tags(r.noQ, 'Q')}. These use the plain layout.`);
    if (r.noA.length) li.push(`No answer slide found for ${tags(r.noA, 'A')}.`);
    if (r.unknown.length) li.push(`These labels match no question: ${r.unknown.join(', ')}.`);
    const todo = questions().filter(q => !isReady(q)).map(q => q.tag); if (todo.length) li.push(`Still without an answer: ${tags(todo, 'Q')}.`);
    dlg.oncancel = null; dlg.innerHTML = `<h2>Slides loaded</h2><ul class="notes">${li.map(x => `<li>${esc(x)}</li>`).join('')}</ul><div class="row"><button class="btn" id="n">OK</button></div>`;
  } catch (e) { console.error(e); dlg.oncancel = null; dlg.innerHTML = `<h2>That did not work</h2><p>${esc(e.message)}</p><div class="row"><button class="btn" id="n">Close</button></div>`; }
  await new Promise(ok => { dlg.onclose = () => { dlg.onclose = null; ok(); }; $('#n').onclick = () => dlg.close(); });
}
function home() {
  bar.hidden = true; document.body.dataset.ph = 'home'; theme(pack?.theme || { bg: '#ffffff', accent: '#c8102e' }); document.body.classList.remove('idle'); app.className = 'home';
  let old = store.get('quiz-session'); if (!pack || old?.pack !== pack.id || !old.room) old = null;
  const at = old && pack.items[old.pos], where = !old ? '' : old.ph === 'teams' ? 'at the team reveal' : old.ph === 'lobby' ? 'in the lobby' : old.ph === 'end' ? 'at the top 3' : at?.kind === 'question' ? at.practice ? 'at the practice round' : `at question ${counted().indexOf(at) + 1}` : `at slide ${old.pos + 1}`, crew = old ? Object.keys(old.teams || {}).length : 0;
  const n = pack && counted().length, todo = pack && questions().filter(q => !isReady(q)).length;
  app.innerHTML = `<section>${pack ? `<h1>${esc(pack.title)}</h1><p class="sub">${n} ${n === 1 ? 'question' : 'questions'}${todo ? `, ${todo} still without an answer` : ''}</p>
      ${old ? `<p class="sub">You stopped ${where}, with ${crew} ${crew === 1 ? 'team' : 'teams'}.</p><div class="row"><button class="btn big" id="go">Start from the beginning</button><button class="btn plain big" id="cont">Continue where you stopped</button></div>` : ''}
      <div class="row">${old ? '' : `<button class="btn big" id="go">${pack.teams.length ? 'Reveal the teams' : 'Open the lobby'}</button>`}<label class="btn plain">Load slides (PDF)<input type="file" id="pdf" accept="application/pdf,.pdf"></label><button class="btn plain" id="ed">Edit quiz</button><button class="btn plain" id="dl">Save quiz file</button>`
    : '<h1>Quizmaster</h1><p class="sub">Load your quiz file to begin. It stays on this computer.</p><div class="row">'}<label class="btn ${pack ? 'plain' : 'big'}">Load quiz file<input type="file" id="f" accept=".json,application/json"></label>${pack ? '' : '<button class="btn plain" id="new">Make a new quiz</button><button class="btn plain" id="demo">Try the demo</button>'}</div></section>`;
  const use = async p => { store.del('quiz-session'); pack = p; await savePack(p); home(); };
  $('#f').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await use(await importFile(f)); } catch (x) { say(x.message); } };
  if (pack) { $('#go').onclick = () => live(); if (old) $('#cont').onclick = () => live(old); $('#ed').onclick = edit; $('#dl').onclick = download; $('#pdf').onchange = async e => { if (e.target.files[0]) { await slidesFile(e.target.files[0]); home(); } }; }
  else { $('#demo').onclick = () => use(demo()); $('#new').onclick = async () => { await use({ ...demo(), id: roomCode(), title: 'My quiz', items: [] }); edit(); }; }
}
(async () => {
  pack = await loadPack(); if (pack) { pack.teams ||= []; pack.faces ||= []; } home();
})();
