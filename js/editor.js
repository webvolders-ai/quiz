import { $, $$, esc, uid } from './common.js';
import { answerText, isReady } from './match.js';
import { clean, CLOCKS, crews, shrink } from './store.js';

let at = 0;
export function openEditor(app, pack, { save, download, pdf, done, say, confirmBox }) {
  let timer; const urls = [];
  const flush = async () => { clearTimeout(timer); try { await save(pack); } catch { say('Saving failed. The browser has no space left.'); } };
  const later = () => { clearTimeout(timer); timer = setTimeout(flush, 400); };
  const src = b => { const u = URL.createObjectURL(b); urls.push(u); return u; };
  const cur = () => pack.items[at];
  const name = i => i.kind === 'slide' ? i.title || 'Slide' : i.text || 'New question';

  function frame() {
    app.className = 'edit';
    app.innerHTML = `<aside class="label"><div class="row"><button class="btn" id="e-done">Done</button><button class="btn plain" id="e-dl">Save quiz file</button></div>
      <label>Quiz name<input id="p-title" value="${esc(pack.title)}" maxlength="80"></label><label>Name of the quizmaster<input id="p-host" value="${esc(pack.host)}" maxlength="40"></label>
      <label class="tick"><input type="checkbox" id="p-shots" ${pack.shots ? 'checked' : ''}>Show who takes a shot</label>
      <label>Teams to reveal before the lobby. One team per line, names with a comma.<textarea id="p-teams" rows="4">${esc(pack.teams.map(t => t.join(', ')).join('\n'))}</textarea></label>
      <div class="row pal">${pack.faces.map(f => `<img src="${src(f.image)}" alt="${esc(f.name)}" title="${esc(f.name)}">`).join('')}<label class="btn plain">Add faces to the team reveal<input type="file" id="p-faces" accept="image/*" multiple></label>${pack.faces.length ? '<button class="btn plain" id="p-nofaces">Remove faces</button>' : ''}</div>
      <div class="two"><label>Background<input type="color" id="p-bg" value="${pack.theme.bg}"></label><label>Accent<input type="color" id="p-ac" value="${pack.theme.accent}"></label></div>
      <label>Timer<select id="p-clock">${Object.entries(CLOCKS).map(([k, t]) => `<option value="${k}" ${k === pack.clock ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <div class="row pal">${pack.mascot ? `<img src="${src(pack.mascot)}" alt="">` : ''}<label class="btn plain">${pack.mascot ? 'Replace character' : 'Add a character'}<input type="file" id="p-mascot" accept="image/*"></label>${pack.mascot ? '<button class="btn plain" id="p-nomascot">Remove</button>' : ''}</div>
      <label class="btn plain">Load slides (PDF)<input type="file" id="e-pdf" accept="application/pdf,.pdf"></label>
      <ol id="list"></ol><div class="row"><button class="btn plain" id="e-q">Add question</button><button class="btn plain" id="e-s">Add slide</button></div></aside><section class="label" id="form"></section>`;
    $('#e-done').onclick = async () => { await flush(); urls.forEach(u => URL.revokeObjectURL(u)); done(); };
    $('#e-dl').onclick = async () => { await flush(); download(); };
    $('#p-title').oninput = e => { pack.title = e.target.value || 'Quiz'; later(); };
    $('#p-host').oninput = e => { pack.host = e.target.value.trim(); later(); };
    $('#p-teams').oninput = e => { pack.teams = crews(e.target.value); later(); };
    $('#p-shots').onchange = e => { pack.shots = e.target.checked; later(); };
    $('#p-clock').onchange = e => { pack.clock = e.target.value; later(); form(); };
    $('#p-faces').onchange = async e => { for (const f of e.target.files) pack.faces.push({ name: f.name.replace(/\.[^.]+$/, '').slice(0, 24), image: await shrink(f) }); later(); frame(); };
    if (pack.faces.length) $('#p-nofaces').onclick = () => { pack.faces = []; later(); frame(); };
    $('#p-mascot').onchange = async e => { if (e.target.files[0]) { pack.mascot = await shrink(e.target.files[0]); later(); frame(); } };
    if (pack.mascot) $('#p-nomascot').onclick = () => { pack.mascot = null; later(); frame(); };
    $('#p-bg').oninput = e => { pack.theme.bg = e.target.value; later(); }; $('#p-ac').oninput = e => { pack.theme.accent = e.target.value; later(); };
    $('#e-pdf').onchange = async e => { if (!e.target.files[0]) return; await flush(); await pdf(e.target.files[0]); at = 0; frame(); };
    const add = i => { const [n] = clean({ items: [i] }).items; if (n.kind === 'question') n.tag = Math.max(0, ...pack.items.map(x => x.tag || 0)) + 1; at = pack.items.length ? at + 1 : 0; pack.items.splice(at, 0, n); later(); list(); form(); };
    $('#e-q').onclick = () => add({ kind: 'question', round: pack.items.slice(0, at + 1).reverse().find(x => x.kind === 'question')?.round }); $('#e-s').onclick = () => add({ kind: 'slide', title: 'New slide' });
    at = Math.min(at, Math.max(0, pack.items.length - 1)); list(); form();
  }
  function list() {
    $('#list').innerHTML = pack.items.map((i, k) => `<li><button data-k="${k}" class="${k === at ? 'on' : ''}"><b>${i.kind === 'question' ? 'Q' + i.tag : ''}</b><span>${esc(name(i))}<small class="${isReady(i) ? '' : 'todo'}">${i.kind === 'slide' ? 'Slide' : isReady(i) ? esc(answerText(i)) : 'Needs an answer'}</small></span></button></li>`).join('');
    $$('#list button').forEach(b => b.onclick = () => { at = Number(b.dataset.k); list(); form(); });
    $('#list .on')?.scrollIntoView({ block: 'nearest' });
  }
  const file = (k, label, accept, i) => `<div class="file"><p>${label}</p>${i[k] ? k === 'audio' ? `<audio src="${src(i[k])}" controls></audio>` : k === 'video' ? `<video src="${src(i[k])}" controls></video>` : `<img src="${src(i[k])}" alt="">` : ''}<div class="row"><label class="btn plain">${i[k] ? 'Replace' : 'Choose file'}<input type="file" data-f="${k}" accept="${accept}"></label>${i[k] ? `<button class="btn plain" data-rm="${k}">Remove</button>` : ''}</div></div>`;
  const val = (k, label, v, extra = '') => `<label>${label}<input data-v="${k}" value="${esc(v)}" ${extra}></label>`;

  function form() {
    const i = cur(), el = $('#form');
    if (!i) return void (el.innerHTML = '<h1>Empty quiz</h1><p>Add your first question or slide on the left.</p>');
    const tools = `<div class="row tools"><button class="btn plain" data-m="-1" ${at ? '' : 'disabled'}>Move up</button><button class="btn plain" data-m="1" ${at < pack.items.length - 1 ? '' : 'disabled'}>Move down</button><button class="btn plain" id="copy">Duplicate</button><button class="btn plain" id="del">Delete</button></div>`;
    if (i.kind === 'slide') el.innerHTML = `<h1>Slide</h1>${tools}${val('title', 'Title', i.title)}${val('sub', 'Line below the title', i.sub)}
      <label>List, one line each. Every line appears with one click.<textarea data-l="list" rows="4">${esc(i.list.join('\n'))}</textarea></label><label class="tick"><input type="checkbox" data-c="numbered" ${i.numbered ? 'checked' : ''}>Number the list</label>
      <div class="two">${file('image', 'Photo', 'image/*', i)}${file('video', 'Video', 'video/*', i)}</div>${file('page', 'Your own slide', 'image/*', i)}`;
    else el.innerHTML = `<h1>Question Q${i.tag}</h1>${tools}<label>Question<textarea data-v="text" rows="2">${esc(i.text)}</textarea></label>
      <label>Kind of answer<select data-s="type"><option value="typed">Teams type the answer</option><option value="choice" ${i.type === 'choice' ? 'selected' : ''}>Teams choose from options</option></select></label>
      ${i.type === 'choice' ? `<fieldset><legend>Options, select the right one</legend>${i.options.map((o, k) => `<div class="pick"><input type="radio" name="ok" value="${k}" ${k === i.correct ? 'checked' : ''} aria-label="Option ${k + 1} is right"><input data-o="${k}" value="${esc(o)}" maxlength="120" aria-label="Option ${k + 1}"></div>`).join('')}</fieldset>`
      : `<label>Right answers, one per line. The first one is shown on screen.<textarea data-l="accept" rows="5">${esc(i.accept.join('\n'))}</textarea></label><label class="tick"><input type="checkbox" data-c="strict" ${i.strict ? 'checked' : ''}>Do not accept typos</label>`}
      <div class="two"><label>Timer<select data-s="clock"><option value="">Same as the quiz (${CLOCKS[pack.clock]})</option>${Object.entries(CLOCKS).map(([k, t]) => `<option value="${k}" ${k === i.clock ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${['none', 'click'].includes(i.clock || pack.clock) ? '<p>Points go from 800 to 500 in one minute.</p>' : val('time', 'Seconds on the timer', i.time, 'type="number" min="5" max="300"')}</div>
      <div class="two">${val('round', 'Round. The scoreboard comes after the last question of a round.', i.round, 'list="rounds" maxlength="60"')}<label class="tick"><input type="checkbox" data-c="double" ${i.double ? 'checked' : ''}>Double points</label></div><label class="tick"><input type="checkbox" data-c="practice" ${i.practice ? 'checked' : ''}>Practice, no points and no shots</label><datalist id="rounds">${[...new Set(pack.items.map(x => x.round).filter(Boolean))].map(r => `<option value="${esc(r)}">`).join('')}</datalist>
      <div class="two">${file('image', 'Photo with the question', 'image/*', i)}${file('reveal', 'Photo with the answer', 'image/*', i)}</div>
      ${i.image ? `<label class="tick"><input type="checkbox" id="z-on" ${i.zoom ? 'checked' : ''}>Start zoomed in on the photo, zoom out with the answer</label>${i.zoom ? `<p>${i.zoom.length === 4 ? 'This photo starts on its own close up. Click in the photo to pick another spot.' : 'Click in the photo where to zoom in.'}</p><div class="zoomer"><img src="${src(i.image)}" alt=""><i style="left:${(i.zoom[0] + (i.zoom[3] ? i.zoom[2] / 2 : 0)) * 100}%;top:${(i.zoom[1] + (i.zoom[3] ? i.zoom[3] / 2 : 0)) * 100}%"></i></div>${i.zoom.length === 4 ? '' : `<label>Zoom<input type="range" id="z-by" min="2" max="14" step="0.5" value="${i.zoom[2]}"></label>`}` : ''}` : ''}
      ${file('audio', 'Song or sound', 'audio/*', i)}${i.audio ? `<div class="two">${val('start', 'Start at second', i.start, 'type="number" min="0" step="0.1"')}${val('length', 'Play for seconds, 0 plays on', i.length, 'type="number" min="0" step="0.1"')}</div>` : ''}
      <div class="two">${file('slideQ', `Your own slide with the question, label Q${i.tag}`, 'image/*', i)}${file('slideA', `Your own slide with the answer, label A${i.tag}`, 'image/*', i)}</div>
      ${val('note', 'Extra line with the answer', i.note)}`;
    const touch = () => { later(); list(); };
    $$('[data-v]', el).forEach(e => { e.oninput = () => { i[e.dataset.v] = e.type === 'number' ? Number(e.value) || 0 : e.value; touch(); }; if (e.dataset.v === 'time') e.onchange = () => { i.time = Math.min(300, Math.max(5, i.time || 20)); e.value = i.time; touch(); }; });
    $$('[data-l]', el).forEach(e => e.oninput = () => { i[e.dataset.l] = e.value.split('\n').map(x => x.trim()).filter(Boolean); touch(); });
    $$('[data-c]', el).forEach(e => e.onchange = () => { i[e.dataset.c] = e.checked; touch(); });
    $$('[data-s]', el).forEach(e => e.onchange = () => { i[e.dataset.s] = e.value; touch(); if (['type', 'clock'].includes(e.dataset.s)) form(); });
    $$('[data-o]', el).forEach(e => e.oninput = () => { i.options[e.dataset.o] = e.value; touch(); });
    $$('[name=ok]', el).forEach(e => e.onchange = () => { i.correct = Number(e.value); touch(); });
    $$('[data-f]', el).forEach(e => e.onchange = async () => { const f = e.files[0]; if (!f) return; const k = e.dataset.f; i[k] = f.type.startsWith('image/') ? await shrink(f) : new Blob([f], { type: f.type }); if (k === 'audio' && !i.length) i.length = 1; if (k === 'image' && i.zoom?.length === 4) i.zoom = [.5, .5, 6]; touch(); form(); });
    $$('[data-rm]', el).forEach(e => e.onclick = () => { i[e.dataset.rm] = null; touch(); form(); });
    $$('[data-m]', el).forEach(e => e.onclick = () => { const t = at + Number(e.dataset.m); [pack.items[at], pack.items[t]] = [pack.items[t], pack.items[at]]; at = t; touch(); form(); });
    if ($('#z-on')) $('#z-on').onchange = e => { i.zoom = e.target.checked ? [.5, .5, 6] : null; touch(); form(); };
    if (i.zoom && $('.zoomer')) { if ($('#z-by')) $('#z-by').oninput = e => { i.zoom[2] = Number(e.target.value); later(); }; $('.zoomer img').onclick = e => { const r = e.target.getBoundingClientRect(); if (i.zoom.length === 4) { i.zoom = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, 6]; touch(); return form(); } i.zoom[0] = (e.clientX - r.left) / r.width; i.zoom[1] = (e.clientY - r.top) / r.height; later(); const d = $('.zoomer i').style; d.left = i.zoom[0] * 100 + '%'; d.top = i.zoom[1] * 100 + '%'; }; }
    $('#copy').onclick = () => { pack.items.splice(at + 1, 0, { ...structuredClone(i), id: uid(), ...(i.tag ? { tag: Math.max(...pack.items.map(x => x.tag || 0)) + 1, slideQ: null, slideA: null } : {}) }); at++; touch(); form(); };
    $('#del').onclick = () => confirmBox('Delete this?', name(i), 'Delete', () => { pack.items.splice(at, 1); at = Math.max(0, at - 1); touch(); form(); });
  }
  frame();
}
