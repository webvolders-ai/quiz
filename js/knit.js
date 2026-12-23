// Draws a knitted Christmas sweater, stitch by stitch.
const K = { W: '#fbf3e2', R: '#b3202f', G: '#1f6b41', P: '#f3a6ae', Q: '#d9727f', D: '#1d1216', Y: '#f2b632', B: '#5aa7d6', S: '#c9ced6' };
export const MOTIFS = { '': 'None', pighat: 'Pig with hat', pig: 'Pig', bulb: 'Light bulb', question: 'Question mark', maths: 'Calculator', zoom: 'Magnifier', film: 'Clapperboard', note: 'Music note', tree: 'Christmas tree' };

function motif(name, put, hat) {
  const rect = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c); };
  const disc = (cx, cy, rx, ry, c) => { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) put(x, y, c); };
  const bmp = (x, y, rows) => rows.forEach((r, j) => [...r].forEach((ch, i) => ch !== '.' && put(x + i, y + j, K[ch])));
  const M = {
    pig() { disc(37, 19, 8.4, 7.4, K.P); bmp(28, 12, ['QQQ.', 'QQQQ', '.QQQ']); bmp(43, 12, ['.QQQ', 'QQQQ', 'QQQ.']); rect(33, 17, 2, 2, K.D); rect(40, 17, 2, 2, K.D); disc(37, 21.5, 3.6, 2.4, K.Q); rect(35, 21, 1, 2, K.D); rect(39, 21, 1, 2, K.D); },
    pighat() { M.pig(); for (let j = 0; j < 4; j++) rect(32 + j, 11 - j, 11 - 2 * j + 1, 1, hat); rect(42, 7, 2, 1, hat); rect(43, 8, 3, 3, K.W); rect(30, 12, 15, 2, K.W); },
    question() { disc(37, 17, 8.8, 8.8, K.Y); bmp(33, 11, ['.DDDDDD.', 'DDDDDDDD', 'DDD..DDD', '.....DDD', '...DDDD.', '...DDD..', '...DDD..', '........', '...DDD..', '...DDD..', '...DDD..']); },
    bulb() { disc(37, 15, 6.6, 6.6, K.Y); rect(34, 20, 7, 2, K.Y); rect(34, 22, 7, 1, K.S); rect(34, 23, 7, 1, K.D); rect(34, 24, 7, 1, K.S); rect(36, 25, 3, 1, K.D); bmp(34, 13, ['D.D.D.D', '.D.D.D.', '...D...', '...D...', '...D...']); },
    zoom() { for (let i = 0; i < 6; i++) rect(41 + i, 19 + i, 3, 2, K.Y); disc(36, 16, 7.5, 7.5, K.D); disc(36, 16, 5.6, 5.6, K.B); bmp(32, 12, ['.WW', 'W..', 'W..']); },
    film() { rect(28, 14, 19, 12, K.D); rect(28, 9, 19, 5, K.W); for (let j = 0; j < 4; j++) for (let x = 0; x < 19; x++) if ((x - j + 20) % 4 < 2) put(28 + x, 9 + j, K.D); bmp(35, 16, ['YY....', 'YYYY..', 'YYYYYY', 'YYYYYY', 'YYYY..', 'YY....']); },
    maths() { rect(29, 8, 17, 18, K.D); rect(30, 9, 15, 4, K.B); rect(41, 10, 1, 2, K.D); rect(43, 10, 1, 2, K.D); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) rect(30 + c * 4, 14 + r * 3, 3, 2, c === 3 ? K.Y : K.W); },
    note() { rect(33, 9, 2, 13, K.Y); rect(43, 9, 2, 11, K.Y); rect(33, 9, 12, 3, K.Y); disc(32, 22, 3.2, 2.6, K.Y); disc(42, 20, 3.2, 2.6, K.Y); },
    tree() { let y = 10; for (const a of [[1, 2, 3], [2, 3, 4, 5], [3, 4, 5, 6, 7]]) for (const w of a) rect(37 - w, y++, 2 * w + 1, 1, K.W); rect(36, y, 3, 3, K.Y); rect(36, 8, 3, 2, K.Y); for (const [a, b] of [[35, 14], [39, 17], [34, 20], [41, 20], [37, 19]]) put(a, b, K.R); },
  };
  M[name]?.();
}
export function knit(canvas, { ground = 'red', motif: m = '', rows = 45, bands = 2 } = {}) {
  const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2), C = H / rows, X = Math.ceil(W / C), Y = Math.ceil(rows);
  canvas.width = W * dpr; canvas.height = H * dpr;
  const base = ground === 'green' ? K.G : K.R, g = Array.from({ length: Y }, () => Array(X).fill(base));
  const put = (x, y, c) => { x = Math.floor(x); y = Math.floor(y); if (g[y] && x >= 0 && x < X) g[y][x] = c; };
  const off = Math.round(X / 2) - 37;
  for (let y = 9; y < Y - (bands > 1 ? 8 : 0); y += 4) for (let x = y % 8 === 1 ? 3 : 7; x < X; x += 8) if (!m || Math.abs(x - X / 2) > 13) put(x, y, K.W);
  for (let t = 0; t < bands; t++) {
    const f = y => t ? Y - 1 - y : y, shift = Math.round((X % 7) / 2) - 1;
    for (let x = 0; x < X; x++) { put(x, f(0), K.W); if (x % 2) put(x, f(6), K.W); else put(x, f(7), K.Y); }
    for (let k = -1; k * 7 < X; k++) ['..W..', '.WWW.', 'WWWWW', '..Y..'].forEach((r, j) => [...r].forEach((ch, i) => ch !== '.' && put(k * 7 + i + 1 + shift, (t ? Y - 6 : 2) + j, K[ch])));
  }
  motif(m, (x, y, c) => put(x + off, y, c), ground === 'green' ? K.R : K.G);
  const c = canvas.getContext('2d'); c.scale(dpr, dpr); c.fillStyle = '#0b0507'; c.fillRect(0, 0, W, H);
  const k = C / 20;
  for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) for (const s of [-1, 1]) {
    c.save(); c.translate(x * C + C / 2 + s * 5 * k, y * C + C / 2); c.rotate(-s * .52); c.beginPath(); c.ellipse(0, 0, 5.6 * k, 12.6 * k, 0, 0, 7);
    c.fillStyle = g[y][x]; c.fill(); c.fillStyle = s < 0 ? '#00000024' : '#ffffff14'; c.fill(); c.strokeStyle = '#0000002e'; c.lineWidth = 1.2 * k; c.stroke(); c.restore();
  }
}
