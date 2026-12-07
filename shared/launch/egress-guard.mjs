import net from 'node:net';
import fs from 'node:fs';

const allow = new Set((process.env.SECURITY_EGRESS_ALLOW || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
const logFile = process.env.SECURITY_EGRESS_LOG || '';
const LOOP = /^(localhost|127\.0\.0\.1|::1|\[::1\]|0\.0\.0\.0|.*\.localhost)$/i;

function note(line) { if (logFile) { try { fs.appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`); } catch { } } }

function hostOf(args) {
  let [a, b] = args;
  if (Array.isArray(a)) a = a[0];
  if (a && typeof a === 'object') {
    if (a.path) return 'ipc';
    return String(a.host ?? a.hostname ?? 'localhost');
  }
  if (typeof a === 'string' && Number.isNaN(Number(a))) return 'ipc';
  if (typeof a === 'number' || (typeof a === 'string' && !Number.isNaN(Number(a)))) return typeof b === 'string' ? b : 'localhost';
  return 'UNKNOWN';
}

if (allow.size) {
  const orig = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function guardedConnect(...args) {
    const host = String(hostOf(args)).toLowerCase();
    if (host !== 'ipc' && !LOOP.test(host) && !allow.has(host)) {
      note(`BLOCKED ${host}`);
      const err = new Error(`EGRESS_BLOCKED: connection to ${host} refused by security-tests guard`);
      err.code = 'EGRESS_BLOCKED';
      process.nextTick(() => this.destroy(err));
      return this;
    }
    if (host !== 'ipc' && !LOOP.test(host)) note(`allowed ${host}`);
    return orig.apply(this, args);
  };
}

if (process.env.SECURITY_SYNTHETIC_JWKS) {
  const keys = JSON.parse(process.env.SECURITY_SYNTHETIC_JWKS);
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input?.url ?? String(input);
    if (/\/\.well-known\/jwks\.json$/.test(url.split('?')[0])) {
      note('synthetic-jwks served');
      return Promise.resolve(new Response(JSON.stringify({ keys }), { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    return realFetch(input, init);
  };
}

if (process.env.SECURITY_MAIL_SINK_URL) {
  const sink = new URL(process.env.SECURITY_MAIL_SINK_URL);
  if (!LOOP.test(sink.hostname)) throw new Error('SECURITY_MAIL_SINK_URL must be loopback');
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const url = (typeof input === 'string' ? input : input?.url ?? String(input)).split('?')[0];
    if (url === 'https://api.resend.com/emails') {
      note('mail-sink: provider call redirected to loopback sink');
      return prevFetch(sink.href, { method: 'POST', headers: { 'content-type': 'application/json' }, body: init?.body, signal: init?.signal });
    }
    return prevFetch(input, init);
  };
}
