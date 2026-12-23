// Messages travel through two free public MQTT servers at the same time, so one
// may fail. Everything is encrypted with a key made from the room code.
import { uid } from './common.js';
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const test = LOCAL && new URLSearchParams(location.search).get('broker');
const BROKERS = test ? test.split(',') : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];

export async function connect({ room, role, onMessage, onStatus }) {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(room), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('knitted-quiz-v1'), iterations: 200000 }, base, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const topic = 'kquiz/' + [...bits.slice(32)].map(b => b.toString(16).padStart(2, '0')).join('');
  const pub = `${topic}/${role === 'host' ? 'h' : 'p'}`, sub = `${topic}/${role === 'host' ? 'p' : 'h'}`;
  const seen = new Set();
  let closed = false;
  const up = () => clients.filter(c => c.connected).length;
  const receive = async (_, data) => {
    try {
      const raw = new Uint8Array(data);
      const msg = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12))));
      if (closed || seen.has(msg.i)) return;
      seen.add(msg.i);
      if (seen.size > 600) seen.delete(seen.values().next().value);
      onMessage(msg.b);
    } catch (e) { if (!(e instanceof DOMException || e instanceof SyntaxError)) console.error(e); }
  };
  const clients = BROKERS.map(url => {
    const c = window.mqtt.connect(url, { clientId: 'kq' + uid(16), keepalive: 20, reconnectPeriod: 2000, connectTimeout: 7000, clean: true, queueQoSZero: false });
    c.on('connect', () => c.subscribe(sub, () => onStatus?.(up())));
    c.on('close', () => onStatus?.(up()));
    c.on('error', () => {});
    c.on('message', receive);
    return c;
  });
  return {
    async send(body) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify({ i: uid(10), b: body }))));
      const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
      for (const c of clients) if (c.connected) c.publish(pub, out);
    },
    close() { closed = true; clients.forEach(c => c.end(true)); },
  };
}
