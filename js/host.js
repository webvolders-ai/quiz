import { $, $$, esc, hash, ink, roomCode, store, theme } from './common.js';
import { answerText, isCorrect, isReady } from './match.js';
import { connect } from './net.js';
import { clean, demo, exportFile, importFile, loadPack, savePack } from './store.js';
import { openEditor } from './editor.js';
import { applySlides, readPdf } from './slides.js';

const app = $('#app'), bar = $('#bar'), dlg = $('#dlg'), FRESH = 3000, GRACE = 1300;
let pack = null, S = null, net = null, online = 0, seq = 0, urls = new Map(), audio = null, clipTimer, readyTimer, tickTimer, mute = !!store.get('quiz-mute');

/* ---------- small helpers ---------- */
const item = () => pack.items[S.pos];
const questions = () => pack.items.filter(i => i.kind === 'question');
const url = b => { if (!b) return ''; if (!urls.has(b)) urls.set(b, URL.createObjectURL(b)); return urls.get(b); };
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
    const pts = !ok ? 0 : Math.round(1000 * (q.double ? 2 : 1) * (1 - Math.min(1, (a?.ms ?? q.time * 1000) / (q.time * 1000)) / 2));
    by[id] = { ok, pts, v: a ? a.v : null };
  }
  const l = Object.values(by); return { by, all: l.length > 0 && l.every(x => x.ok) };
}
function standings() {
  const t = Object.fromEntries(Object.entries(S.teams).map(([id, x]) => [id, { id, pid: x.pid, name: x.name, score: x.adj || 0, shots: 0 }])); let host = 0;
  for (const q of questions()) { const j = judge(q); if (!j) continue; if (j.all) host++; for (const id in j.by) { t[id].score += j.by[id].pts; if (!j.by[id].ok) t[id].shots++; } }
  const list = Object.values(t).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  list.forEach((x, i) => x.rank = i && list[i - 1].score === x.score ? list[i - 1].rank : i + 1);
  return { list, host };
}

/* ---------- network ---------- */
function publicState() {
  const it = item(), isQ = it?.kind === 'question' && !['lobby', 'end'].includes(S.ph), r = isQ && S.res[it.id], j = isQ && S.ph === 'reveal' ? judge(it) : null;
  const st = standings().list, qs = questions();
  const s = { seq: seq = Math.max(seq + 1, Date.now()), ph: S.ph, host: pack.host, shots: pack.shots, theme: pack.theme, removed: S.removed, teams: st.map(t => ({ p: t.pid, n: t.name, s: t.score, r: t.rank, sh: t.shots })) };
  if (isQ) s.q = { id: it.id, round: r?.round || 0, n: qs.indexOf(it) + 1, of: qs.length, text: it.text, type: it.type, ...(it.type === 'choice' ? { options: opts(it) } : {}) };
  if (S.ph === 'open') { s.remain = Math.max(0, S.ends - Date.now()); s.answered = Object.keys(r.ans).map(id => S.teams[id]?.pid); }
  if (j) s.res = { answer: answerText(it), all: j.all, by: Object.fromEntries(Object.entries(j.by).map(([id, x]) => [S.teams[id].pid, x])) };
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
    if (old) { if (old.name !== name && !old.renamed) { old.name = name; save(); refresh(); } return cast(); }
    if (Object.keys(S.teams).length >= 60) return;
    const pid = await hash(m.id); if (S.teams[m.id]) return;
    S.teams[m.id] = { pid, name, adj: 0 }; S.removed = S.removed.filter(x => x !== pid);
    save(); beep(660, 0, .1); beep(880, .1, .15); cast(); refresh();
  } else if (m.t === 'ans' && S.ph === 'open') {
    const q = item(), r = S.res[q?.id];
    if (!q || q.id !== m.q || r.round !== m.round || !S.teams[m.id] || r.ans[m.id]) return;
    const v = q.type === 'choice' ? Number(m.v) : String(m.v ?? '').trim().slice(0, 60);
    if (q.type === 'choice' ? !opts(q).some(o => o.i === v) : !v) return;
    r.ans[m.id] = { v, ms: Math.min(q.time * 1000, Math.max(0, Date.now() - S.began)) };
    if (!r.roster.includes(m.id)) r.roster.push(m.id);
    save(); cast(); count();
    if (r.roster.every(id => r.ans[id] || !S.teams[id])) setTimeout(() => S.ph === 'open' && item() === q && S.res[q.id] === r && reveal(), 700);
  }
}
async function goLive() {
  net?.close(); online = 0;
  net = await connect({ room: S.room, role: 'host', onMessage, onStatus: n => { online = n; const e = $('#online'); if (e) { e.textContent = n ? 'Online' : 'No connection'; e.classList.toggle('off', !n); } cast(); } });
}

/* ---------- flow ---------- */
function go(i) {
  stopTimers(); stopAudio();
  if (i < 0) S.ph = 'lobby', S.pos = 0;
  else if (i >= pack.items.length) S.ph = 'end', S.pos = pack.items.length;
  else {
    S.pos = i; const it = item();
    if (it.kind === 'slide') { S.ph = 'slide'; S.step = it.list.length ? 1 : 0; }
    else if (S.res[it.id]?.done) S.ph = 'reveal';
    else { S.ph = 'ready'; S.res[it.id] = { round: (S.res[it.id]?.round || 0) + 1, roster: [], ans: {} }; startReady(); }
  }
  show();
}
function startReady() { readyTimer = setTimeout(() => S.ph === 'ready' && ask(), FRESH); }
function stopTimers() { clearTimeout(readyTimer); clearInterval(tickTimer); }
function ask() {
  stopTimers(); const q = item(), r = S.res[q.id];
  r.roster = Object.keys(S.teams); S.ph = 'open'; S.began = Date.now(); S.ends = S.began + q.time * 1000;
  show(); if (q.audio) playClip(); let last = 99;
  tickTimer = setInterval(() => {
    const left = S.ends - Date.now(), s = Math.max(0, Math.ceil(left / 1000)), el = $('#left');
    if (el) el.textContent = s; const b = $('#yarn i'); if (b) b.style.width = Math.max(0, left / (S.ends - S.began) * 100) + '%';
    if (s !== last) { if (s <= 5 && s > 0) beep(520 + (5 - s) * 40, 0, .08); last = s; }
    if (left < -GRACE) reveal();
  }, 100);
}
function reveal() {
  if (S.ph !== 'open') return; stopTimers(); stopAudio(); S.res[item().id].done = true; S.ph = 'reveal'; show();
  beep(523, 0, .18); beep(659, .12, .18); beep(784, .24, .35); if (item().audio) playClip(true);
}
function next() {
  if (S.ph === 'lobby') return go(0);
  if (S.ph === 'slide') { if (S.step && S.step < item().list.length) { S.step++; return show(); } return go(S.pos + 1); }
  if (S.ph === 'ready') return ask();
  if (S.ph === 'open') return reveal();
  if (S.ph === 'reveal') { stopAudio(); S.ph = 'board'; return show(); }
  if (S.ph === 'board') go(S.pos + 1);
}
function back() {
  if (S.ph === 'board') { S.ph = 'reveal'; return show(); }
  if (S.ph === 'open') return say('Press Next to stop this question first.');
  if (S.ph === 'slide' && S.step > 1) { S.step--; return show(); }
  if (S.ph !== 'lobby') go(S.pos - 1);
}
function again() { const id = item().id; S.res[id].done = false; go(S.pos); }

/* ---------- screens ---------- */
const media = (b, alt = '') => b ? `<div class="patch"><img src="${url(b)}" alt="${esc(alt)}"></div>` : '';
function show() { theme(pack.theme); save(); cast(); document.body.dataset.ph = S.ph; bar.hidden = false; draw(); controls(); }
function refresh() { if (['lobby', 'reveal', 'board', 'end'].includes(S.ph)) draw(); count(); }
function count() { const e = $('#count'); if (e && S.ph === 'open') { const r = S.res[item().id]; e.textContent = `${Object.keys(r.ans).length} of ${r.roster.length} answered`; } }

function draw() {
  const it = item();
  if (S.ph === 'lobby') return lobby();
  if (S.ph === 'end') return podium();
  if (S.ph === 'slide') {
    if (it.page) {
      app.className = 'stage-wrap';
      return void (app.innerHTML = `<div class="stage"><img src="${url(it.page)}" alt="${esc(it.title)}">${it.video ? `<video src="${url(it.video)}" controls autoplay playsinline></video>` : ''}</div>`);
    }
    app.className = 'slide' + (it.image || it.video ? ' has-media' : '');
    const L = it.numbered ? 'ol' : 'ul';
    app.innerHTML = (it.title || it.sub || it.list.length ? `<section><h1>${esc(it.title)}</h1>${it.sub ? `<p class="sub">${esc(it.sub)}</p>` : ''}${it.list.length ? `<${L}>${it.list.map((x, i) => `<li${i < S.step ? '' : ' class="wait"'}>${esc(x)}</li>`).join('')}</${L}>` : ''}</section>` : '')
      + (it.video ? `<div class="patch"><video src="${url(it.video)}" controls autoplay playsinline></video></div>` : media(it.image));
    return;
  }
  if (S.ph === 'board') return board();
  const qs = questions(), n = qs.indexOf(it) + 1, done = S.ph === 'reveal';
  const own = done ? it.slideA : it.slideQ;
  if (own) {
    const back = (done ? it.stripA : it.stripQ) || pack.theme.bg;
    app.className = 'stage-wrap ' + S.ph;
    app.innerHTML = `<div class="stage"><img src="${url(own)}" alt="${esc(done ? answerText(it) : it.text)}"><div class="strip" style="background:${back};color:${ink(back)}">${done ? results(it) : clock(it)}</div></div>`;
    chipClicks(it); return count();
  }
  const pic = done ? media(it.reveal || it.image) : media(it.image);
  app.className = 'question ' + S.ph + (pic ? ' pic' : '');
  let low = '';
  if (it.type === 'choice') low = `<div class="opts">${opts(it).map((o, i) => `<div class="opt o${i}${done ? o.i === it.correct ? ' right' : ' dim' : ''}">${S.ph === 'ready' ? '' : esc(o.t)}</div>`).join('')}</div>`;
  if (done) low += results(it);
  app.innerHTML = `<header><p class="k">${done ? esc(it.text) : `Question ${n} of ${qs.length}${it.double ? ', double points' : ''}`}</p><h1>${esc(done ? answerText(it) || 'No answer filled in' : it.text)}</h1>${done && it.note ? `<p class="sub">${esc(it.note)}</p>` : ''}</header>
    ${pic || (S.ph === 'open' && it.audio) ? `<div class="mid">${pic || '<p class="listen">Listen</p>'}</div>` : ''}<div class="low">${low}</div>
    ${done ? '' : clock(it)}`;
  chipClicks(it);
  count();
}
const clock = q => `<div class="time"><div id="yarn"><i></i></div><b id="left">${q.time}</b><span id="count">${S.ph === 'ready' ? 'Get ready' : ''}</span></div>`;
function chipClicks(it) {
  $$('.chip').forEach(b => b.onclick = () => { const r = S.res[it.id], j = judge(it); (r.over ||= {})[b.dataset.id] = !j.by[b.dataset.id].ok; show(); });
}
function results(q) {
  const j = judge(q), l = Object.entries(j.by).sort((a, b) => b[1].pts - a[1].pts);
  if (!l.length) return '<p class="line">No teams played this question.</p>';
  const losers = l.filter(([, x]) => !x.ok).length;
  const line = !pack.shots ? '' : j.all ? (pack.host ? `Everyone was right. ${pack.host} takes a shot!` : 'Everyone was right!') : losers === l.length ? 'Nobody got it. Shots for everyone!' : losers === 1 ? '1 team takes a shot' : `${losers} teams take a shot`;
  const say = x => x.v === null ? 'No answer' : q.type === 'choice' ? q.options[x.v] : x.v;
  return `${line ? `<p class="line">${esc(line)}</p>` : ''}<div class="chips${l.length > 6 ? ' many' : ''}">${l.map(([id, x]) => `<button class="chip ${x.ok ? 'ok' : 'no'}" data-id="${id}" title="Click to change right or wrong"><b>${esc(S.teams[id].name)}</b>${x.ok && (q.slideA || q.type === 'choice' || l.length > 6) ? '' : `<span>${esc(say(x))}</span>`}<i>${x.ok ? '+' + x.pts : pack.shots ? 'Shot' : 'Wrong'}</i></button>`).join('')}</div>`;
}
const joinUrl = () => { const u = new URL('index.html', location.href); u.search = '?r=' + S.room; const b = new URLSearchParams(location.search).get('broker'); if (b) u.searchParams.set('broker', b); return u.href; };
function lobby() { app.className = 'lobby';
  const qr = window.qrcode(0, 'M'); qr.addData(joinUrl()); qr.make();
  const t = Object.values(S.teams), todo = questions().filter(q => !isReady(q)).length;
  app.innerHTML = `<section class="join"><h1>${esc(pack.title)}</h1><div class="qr">${qr.createSvgTag({ scalable: true, margin: 0 })}</div><p>Scan to join, or go to <b>${esc(new URL('.', location.href).href.replace(/^https?:\/\/|\/$/g, ''))}</b></p><p class="code">${S.room}</p></section>
    <section class="teams"><h2>${t.length ? `${t.length} ${t.length === 1 ? 'team' : 'teams'}` : 'The teams'}</h2>${t.length ? `<ul class="${t.length > 8 ? 'two' : ''}">${t.map(x => `<li>${esc(x.name)}</li>`).join('')}</ul>` : '<p>Nobody has joined yet. One phone per team.</p>'}${todo ? `<p class="warn">${todo} ${todo === 1 ? 'question has' : 'questions have'} no answer yet. Open Edit quiz.</p>` : ''}</section>`;
}
function board() { app.className = 'board'; const { list, host } = standings();
  app.innerHTML = `<section><h1>Scoreboard</h1>${rows(list)}${pack.shots && pack.host && host ? `<p class="sub">${esc(pack.host)}: ${host} ${host === 1 ? 'shot' : 'shots'}</p>` : ''}</section>`;
}
const rows = l => l.length ? `<ol class="rank ${l.length > 7 ? 'two' : ''}">${l.map(t => `<li><i>${t.rank}</i><b>${esc(t.name)}</b>${pack.shots ? `<span>${t.shots} ${t.shots === 1 ? 'shot' : 'shots'}</span>` : ''}<em>${t.score}</em></li>`).join('')}</ol>` : '<p>No teams yet.</p>';
function podium() { app.className = 'podium'; const { list, host } = standings(), top = list.slice(0, 3), rest = list.slice(3);
  app.innerHTML = `<section><h1>${top[0] ? esc(list.filter(t => t.rank === 1).map(t => t.name).join(' and ')) + (list.filter(t => t.rank === 1).length > 1 ? ' win!' : ' wins!') : 'The end'}</h1></section>
    <div class="steps">${[1, 0, 2].map(i => top[i] ? `<div class="step s${i}"><b>${esc(top[i].name)}</b><div><i>${top[i].rank}</i><em>${top[i].score}</em></div></div>` : '').join('')}</div>
    ${rest.length || (pack.shots && host && pack.host) ? `<section class="rest">${rest.length ? rows(rest) : ''}${pack.shots && host && pack.host ? `<p class="sub">${esc(pack.host)} took ${host} ${host === 1 ? 'shot' : 'shots'}</p>` : ''}</section>` : ''}`;
}

/* ---------- quizmaster controls ---------- */
function controls() {
  const it = item(), ph = S.ph;
  const label = { lobby: 'Start quiz', slide: 'Next', ready: 'Start timer', open: 'Stop and show answer', reveal: 'Scoreboard', board: 'Next' }[ph];
  bar.innerHTML = `<button id="b-back" ${ph === 'lobby' || ph === 'open' ? 'disabled' : ''}>Back</button>${label ? `<button id="b-next" class="main">${label}</button>` : ''}
    ${it?.audio && ['open', 'reveal'].includes(ph) ? '<button id="b-play">Play song</button>' : ''}${ph === 'open' ? '<button id="b-more">10 more seconds</button>' : ''}${ph === 'reveal' ? '<button id="b-again">Ask again</button>' : ''}
    <span class="gap"></span><span id="online" class="${online ? '' : 'off'}">${online ? 'Online' : 'No connection'}</span><span class="room">${S.room}</span>
    <button id="b-teams">Teams</button>${ph === 'lobby' ? '<button id="b-edit">Edit quiz</button>' : ''}<button id="b-mute">${mute ? 'Sound on' : 'Mute'}</button><button id="b-full">Full screen</button><button id="b-stop">Stop quiz</button>`;
  const on = (id, f) => { const e = $('#' + id); if (e) e.onclick = () => { f(); e.blur(); }; };
  on('b-back', back); on('b-next', next); on('b-play', () => playClip(ph === 'reveal')); on('b-again', again); on('b-teams', teams);
  on('b-more', () => { S.ends += 10000; cast(); });
  on('b-edit', edit); on('b-mute', () => { mute = !mute; store.set('quiz-mute', mute); controls(); });
  on('b-full', () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}));
  on('b-stop', () => confirmBox('Stop this quiz?', 'All teams and scores will be deleted. Your questions stay.', 'Stop quiz', () => { stopTimers(); stopAudio(); net?.close(); net = null; S = null; store.del('quiz-session'); home(); }));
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
  if (!S || bar.hidden || dlg.open || e.repeat || /INPUT|TEXTAREA|SELECT|VIDEO/.test(e.target.tagName)) return;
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
  S = session || { room: roomCode(), pack: pack.id, teams: {}, removed: [], res: {}, pos: 0, step: 0, ph: 'lobby' };
  await goLive();
  if (session && !['lobby', 'end', 'board'].includes(S.ph)) { const step = S.step; go(Math.min(S.pos, pack.items.length)); if (S.ph === 'slide' && step) { S.step = step; show(); } } else show();
}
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
  const n = pack && questions().length, todo = pack && questions().filter(q => !isReady(q)).length;
  app.innerHTML = `<section>${pack ? `<h1>${esc(pack.title)}</h1><p class="sub">${n} ${n === 1 ? 'question' : 'questions'}${todo ? `, ${todo} still without an answer` : ''}</p>
      <div class="row"><button class="btn big" id="go">Open the lobby</button><label class="btn plain">Load slides (PDF)<input type="file" id="pdf" accept="application/pdf,.pdf"></label><button class="btn plain" id="ed">Edit quiz</button><button class="btn plain" id="dl">Save quiz file</button>`
    : '<h1>Quizmaster</h1><p class="sub">Load your quiz file to begin. It stays on this computer.</p><div class="row">'}<label class="btn ${pack ? 'plain' : 'big'}">Load quiz file<input type="file" id="f" accept=".json,application/json"></label>${pack ? '' : '<button class="btn plain" id="new">Make a new quiz</button><button class="btn plain" id="demo">Try the demo</button>'}</div></section>`;
  const use = async p => { pack = p; await savePack(p); home(); };
  $('#f').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await use(await importFile(f)); } catch (x) { say(x.message); } };
  if (pack) { $('#go').onclick = () => live(); $('#ed').onclick = edit; $('#dl').onclick = download; $('#pdf').onchange = async e => { if (e.target.files[0]) { await slidesFile(e.target.files[0]); home(); } }; }
  else { $('#demo').onclick = () => use(demo()); $('#new').onclick = async () => { await use({ ...demo(), id: roomCode(), title: 'My quiz', items: [] }); edit(); }; }
}
(async () => {
  pack = await loadPack(); const old = store.get('quiz-session');
  if (pack && old?.pack === pack.id && old.room) live(old); else home();
})();
