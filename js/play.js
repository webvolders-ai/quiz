import { $, esc, hash, store, theme, uid } from './common.js';
import { connect } from './net.js';
import { confetti, CROSS, GLASS, TICK } from './fx.js';

const app = $('#app');
let me = store.get('quiz-player') || {}, room = (new URLSearchParams(location.search).get('r') || '').toUpperCase();
let net, state, pid, online = 0, joined = false, draft = '', mine = null, qKey = '', ends = 0, shown = '', lastSeen = 0;
me.id ||= uid(20); store.set('quiz-player', me);

const setTone = t => document.body.dataset.tone = t;
setTone('');

function joinForm(error = '') {
  shown = 'form'; joined = false; setTone('');
  app.innerHTML = `<form class="card"><h1>Join the quiz</h1>
    <label>Room code<input name="r" value="${esc(room)}" maxlength="5" autocapitalize="characters" autocomplete="off" spellcheck="false" required></label>
    <label>Team name<input name="n" value="${esc(me.name || '')}" maxlength="24" autocomplete="off" required></label>
    <p class="err" role="alert">${esc(error)}</p>
    <button class="btn big">Join</button><p class="small">Use one phone per team. <a href="host.html">Hosting? Open the big screen</a></p></form>`;
  $('form').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target), name = f.get('n').trim();
    room = f.get('r').trim().toUpperCase(); me.name = name; me.room = room;
    if (!name || room.length !== 5) return void ($('.err').textContent = 'Fill in the 5 character code and a team name.');
    store.set('quiz-player', me); history.replaceState(null, '', '?r=' + room + brokerArg()); start();
  };
  if (room) $('[name=n]').focus({ preventScroll: true });
}
const brokerArg = () => { const b = new URLSearchParams(location.search).get('broker'); return b ? '&broker=' + encodeURIComponent(b) : ''; };

async function start() {
  net?.close(); state = null; joined = true; lastSeen = 0; shown = ''; qKey = ''; mine = null;
  wait('Connecting', 'Looking for room ' + room);
  pid = await hash(me.id);
  net = await connect({ room, role: 'player', onMessage, onStatus: n => { online = n; status(); if (n) hello(); } });
  try { await navigator.wakeLock?.request('screen'); } catch { /* not allowed */ }
}
const hello = () => net?.send({ t: 'join', id: me.id, name: me.name });
document.addEventListener('visibilitychange', () => { if (!document.hidden && joined) { hello(); navigator.wakeLock?.request('screen').catch(() => {}); } });

function onMessage(s) {
  if (!joined || !s || typeof s.seq !== 'number' || (state && s.seq <= state.seq)) return;
  const was = state && team(); state = s; theme(s.theme); lastSeen = Date.now();
  if (was && s.removed?.includes(pid)) { net.close(); net = null; return joinForm('The quizmaster removed this team. You can join again.'); }
  if (!s.teams.some(t => t.p === pid)) { hello(); return wait('Joining', 'One moment'); }
  const k = s.q ? s.q.id + ':' + s.q.round : '';
  if (k !== qKey) { qKey = k; draft = ''; mine = store.get('quiz-answer'); if (mine?.k !== room + k) mine = null; }
  ends = s.ph === 'open' && s.remain !== undefined ? Date.now() + s.remain : 0;
  if (s.ph === 'closed' && !mine && draft.trim()) send(draft.trim());
  render(); status();
}
const team = () => state?.teams.find(t => t.p === pid);
const acked = () => state?.answered?.includes(pid);

function send(v) {
  if (mine || !['open', 'closed'].includes(state?.ph)) return;
  mine = { k: room + qKey, q: state.q.id, round: state.q.round, v }; store.set('quiz-answer', mine);
  push(); navigator.vibrate?.(40); render();
}
const push = () => mine && net?.send({ t: 'ans', id: me.id, q: mine.q, round: mine.round, v: mine.v });

setInterval(() => {
  if (!joined || !state) return;
  if (state.ph === 'open' && ends) {
    const left = Math.max(0, ends - Date.now()), el = $('#left');
    if (el) el.textContent = Math.ceil(left / 1000);
    if (!left && !mine && draft.trim()) send(draft.trim());
  }
}, 200);
setInterval(() => { if (joined && mine && ['open', 'closed'].includes(state?.ph) && !acked()) push(); status(); }, 1200);
setInterval(() => { if (joined && (!state || !team())) hello(); }, 2500);

function status() {
  const lost = joined && (!online || (lastSeen && Date.now() - lastSeen > 9000));
  let el = $('#net');
  if (!el) { el = document.createElement('p'); el.id = 'net'; el.setAttribute('role', 'status'); document.body.append(el); }
  const text = !lost ? '' : !online ? 'No connection. Trying again' : 'Waiting for the big screen';
  if (el.textContent !== text) el.textContent = text;
  el.hidden = !text;
}
function put(key, tone, html) { setTone(tone); if (shown === key) return false; shown = key; app.innerHTML = html; return true; }
const wait = (h, p) => put('w' + h + p, '', `<section class="card"><h1>${esc(h)}</h1><p>${esc(p)}</p>${state ? '' : '<button class="link" id="back">Change code or name</button>'}</section>`) && ($('#back') && ($('#back').onclick = () => { net?.close(); joinForm(); }));
const count = q => q.practice ? 'Practice round' : `Question ${q.n} of ${q.of}`;
const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');

function render() {
  const s = state, t = team(), q = s.q, foot = `<footer class="me"><b>${esc(t.n)}</b><span>${t.s} points</span></footer>`;
  if (s.ph === 'lobby') return put('lobby' + t.n, '', `<section class="card"><h1>You're in</h1><p class="name">${esc(t.n)}</p><p>Your team is on the big screen. The quiz starts soon.</p><div class="points"><p><b>How points work</b></p><div class="scale"><span>Slow<b>500</b></span><i></i><span>Fast<b>800</b></span></div><p>A right answer is always at least 500 points. The faster you send it, the closer you get to 800.</p></div></section>`);
  if (s.ph === 'slide' || s.ph === 'teams') return put('slide' + t.s, '', `<section class="card"><h1>Look up</h1><p>Watch the big screen.</p></section>${foot}`);
  if (s.ph === 'ready') return put('ready' + qKey, '', `<section class="card"><p class="k">${count(q)}</p><h1>${esc(q.text)}</h1><p>Get ready. You can answer in a moment.</p></section>${foot}`);
  if (s.ph === 'closed' && !mine) return put('closed' + qKey, '', `<section class="card"><h1>Time's up</h1><p>Watch the big screen.</p></section>${foot}`);
  if (s.ph === 'open' || s.ph === 'closed') {
    if (mine) return put('sent' + qKey, '', `<section class="card"><h1>Answer sent</h1><p class="name">${esc(q.type === 'choice' ? q.options.find(o => o.i === mine.v)?.t : mine.v)}</p><p>Watch the big screen for the answer.</p></section>${foot}`);
    const head = `<p class="k"><span>${count(q)}</span>${ends ? `<span class="clock"><b id="left">${Math.ceil(s.remain / 1000)}</b></span>` : ''}</p><h1${q.text.length > 90 ? ' class="wordy"' : ''}>${esc(q.text)}</h1>`;
    if (q.type === 'choice') {
      if (put('open' + qKey, '', `<section class="card ask">${head}<div class="opts">${q.options.map((o, i) => `<button class="opt o${i}" data-i="${o.i}">${esc(o.t)}</button>`).join('')}</div></section>${foot}`))
        app.querySelectorAll('.opt').forEach(b => b.onclick = () => send(Number(b.dataset.i)));
    } else if (put('open' + qKey, '', `<form class="card ask">${head}<label>Your answer<input id="a" maxlength="60" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send"></label><button class="btn big">Send answer</button></form>${foot}`)) {
      const a = $('#a'); a.value = draft; a.oninput = () => draft = a.value; a.focus({ preventScroll: true });
      $('form').onsubmit = e => { e.preventDefault(); if (a.value.trim()) send(a.value.trim()); };
    }
    return;
  }
  if (s.ph === 'reveal' && s.res) {
    const r = s.res.by[pid], ok = r?.ok, all = s.res.all;
    const line = !r ? 'You joined during this question. You play from the next one.'
      : q.practice ? 'Practice round, so no points and no shots.' : ok ? (all && s.shots && s.host ? `Everyone was right. ${s.host} takes a shot.` : `${r.pts} points`)
        : s.shots ? 'Your team takes a shot.' : 'Better luck on the next one.';
    const fresh = shown.startsWith('sent') || shown.startsWith('closed') || shown.startsWith('open') || shown.startsWith('rev'), first = put('rev' + qKey + ok + r?.pts + all, !r ? '' : ok ? 'ok' : 'no', `<section class="card ${fresh ? 'pop' : ''}">${!r ? '' : ok ? TICK : s.shots && !q.practice ? GLASS : CROSS}<h1>${!r ? 'Hold on' : ok ? 'Correct' : r.v === null ? 'No answer' : 'Wrong'}</h1><p class="name">${esc(line)}</p><p>The answer: <b>${esc(s.res.answer)}</b></p></section>${foot}`);
    if (first && fresh && r) { if (ok) { confetti({ amount: 90, from: [.5, .35], colors: ['#ffffff', '#f2b632', '#bfe8cd'] }); navigator.vibrate?.([50, 40, 50]); } else navigator.vibrate?.(300); }
    return;
  }
  const place = t.r;
  if (s.ph === 'end' && !s.won) return put('wait-end', '', '<section class="card"><h1>The top 3</h1><p>Watch the big screen.</p></section>');
  if (s.ph === 'end') { const won = put('end' + t.s + place, place === 1 ? 'ok' : '', `<section class="card"><h1>${place === 1 ? 'You won!' : `You came ${ordinal(place)}`}</h1><p class="name">${t.s} points</p>${s.shots ? `<p>${t.sh} ${t.sh === 1 ? 'shot' : 'shots'} taken</p>` : ''}</section>`); if (won && place === 1) confetti({ amount: 160 }); return; }
  put('board' + qKey + t.s + place, '', `<section class="card"><h1>${ordinal(place)} place</h1><p class="name">${t.s} points</p></section>`);
}

if (room && me.room === room && me.name) start(); else joinForm();
