// The team reveal before the lobby. Every click spins the next team like a slot machine, one name after the other.
import { $$, esc } from './common.js';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const show = x => typeof x === 'string' ? esc(x) : `<img src="${x.src}" alt="${esc(x.who)}"${x.who ? ' class="head"' : ''}>`;
let run = 0, busy = false;
export const spinning = () => busy;
export const stopSpin = () => { run++; busy = false; };

const lineup = (teams, open) => `<ol class="lineup" style="--n:${teams.length}">${teams.map((t, i) => `<li class="${i < open ? 'open' : ''}"><i>${i + 1}</i>${i < open ? t.map(n => `<b>${esc(n)}</b>`).join('') : '<b>?</b>'}</li>`).join('')}</ol>`;

export function drawTeams(app, { teams, step, face, faces = [], spin, beep, landed }) {
  stopSpin(); app.className = 'draw';
  if (step > teams.length) {
    app.innerHTML = `<h1>The teams</h1><ol class="crews" style="--c:${teams.length <= 4 ? 2 : teams.length <= 9 ? 3 : 4}">${teams.map((t, i) => `<li style="--i:${i}"><i>${i + 1}</i><p>${t.map(n => `<b>${esc(n)}</b>`).join('')}</p></li>`).join('')}</ol>`;
    return;
  }
  if (!step) { app.innerHTML = `<h1>Who is in your team?</h1><p class="sub">${teams.length} teams. Nobody is safe.</p>${lineup(teams, 0)}`; return; }
  const one = n => faces.find(f => same(n, f.who)) || n; // somebody with a photo is only a head, never a name
  const team = teams[step - 1].map(one), go = spin && !calm();
  app.innerHTML = `<h1>Team ${step}</h1><div class="reels" style="--n:${team.length}">${team.map(n => `<div class="reel${go ? '' : ' stop'}"><div>${go ? '' : `<p class="hit">${show(n)}</p>`}</div></div>`).join('')}</div>${lineup(teams, go ? step - 1 : step)}`;
  if (go) play(app, { teams, step, team, one, face, faces, beep, landed });
}

function play(app, { teams, step, team, one, face, faces, beep, landed }) {
  const me = ++run, left = teams.slice(step - 1).flat().map(one), t0 = performance.now(); busy = true;
  // Sometimes the last reel seems to stop at a face, and then slips to the real name.
  // Who already has a team is gone from the reels. A face of somebody without a team stays as a joke.
  const all = teams.flat(), jokes = faces.filter(f => !all.some(n => same(n, f.who)));
  const FACE = face && { src: face, who: '' }, bag = [...left, ...jokes, ...(FACE ? [FACE] : [])];
  const others = bag.filter(x => x.who && !team.includes(x));
  const fake = step % 3 === 2 || step === teams.length ? FACE : step % 3 === 0 ? others[Math.floor(Math.random() * others.length)] : null;
  const reels = $$('.reel', app).map((el, k) => {
    const slip = fake && k === team.length - 1, n = 24 + 16 * k, l = [];
    while (l.length < n) { const last = l.at(-1), rest = bag.filter(x => x !== last && (l.length < n - 2 || x !== team[k])); l.push(rest.length ? rest[Math.floor(Math.random() * rest.length)] : bag[0]); }
    if (slip) { l[n - 1] = fake; if (l[n - 2] === fake) l[n - 2] = bag.find(x => x !== fake && x !== team[k]) || bag[0]; }
    l.push(team[k], ...(left.length > 1 ? [left.find(x => x !== team[k])] : []));
    el.firstChild.innerHTML = l.map(x => `<p>${show(x)}</p>`).join('');
    return { el, n, slip, at: -1, long: 2600 + 2300 * k, done: false };
  });
  const place = (r, t) => { // how many names have gone by after t milliseconds
    const end = r.slip ? r.n - 1 : r.n, a = Math.min(1, t / r.long), p = end * (1 - (1 - a) ** 3.4);
    if (!r.slip || t < r.long + 900) return p;
    const b = Math.min(1, (t - r.long - 900) / 380); return end + b * b * (3 - 2 * b);
  };
  (function frame(now) {
    if (me !== run || !app.contains(reels[0].el)) return;
    const t = Math.max(0, now - t0);
    reels.forEach((r, k) => {
      if (r.done) return;
      const p = place(r, t), over = t >= r.long + (r.slip ? 1300 : 0);
      r.el.firstChild.style.transform = `translateY(calc(${(-(over ? r.n : p)).toFixed(4)} * var(--row)))`;
      const at = Math.round(p); if (at !== r.at) { r.at = at; if (reels.findIndex(x => !x.done) === k) beep(r.slip && at === r.n - 1 ? 196 : 700 + (at % 2) * 90, 0, .035, .07); }
      if (over) { r.done = true; $$('p', r.el)[r.n].classList.add('hit'); r.el.classList.add('stop'); beep(330 + 110 * k, 0, .35, .16); beep(165 + 55 * k, 0, .4, .14); }
    });
    if (reels.some(r => !r.done)) return requestAnimationFrame(frame);
    busy = false; const li = $$('.lineup li', app)[step - 1]; li.outerHTML = lineup(teams, step).match(/<li.*?<\/li>/g)[step - 1].replace('class="open"', 'class="open now"');
    landed();
  })(t0);
}
