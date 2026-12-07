import http from 'node:http';
import { registerRuntimeSecret } from './redact.mjs';

export async function startMailSink() {
  const messages = [];
  let failNext = 0;
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      if (failNext > 0) { failNext--; res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"message":"sink forced failure"}'); return; }
      try {
        const m = JSON.parse(raw);
        const text = String(m.text ?? '');
        const code = (text.match(/verification code is:\s*(\d{6})/) || [])[1] ?? null;
        if (code) registerRuntimeSecret(code);
        messages.push({
          to: [].concat(m.to ?? []).map(String), subject: String(m.subject ?? ''), at: Date.now(), code, consumed: false,
          templateOk: /expires in 5 minutes/.test(text) && /Do not share this code/.test(text),
        });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"id":"sink-message"}');
      } catch { res.writeHead(400); res.end(); }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/emails`;
  const forAddr = (to) => messages.filter((m) => m.to.includes(to));
  return {
    url,
    count: (to) => forAddr(to).length,
    total: () => messages.length,
    recipients: () => [...new Set(messages.flatMap((m) => m.to))],
    takeCode(to) { const m = [...forAddr(to)].reverse().find((x) => !x.consumed && x.code); if (!m) return null; m.consumed = true; return m.code; },
    peekCode(to) { const m = [...forAddr(to)].reverse().find((x) => x.code); return m?.code ?? null; },
    meta: (to) => forAddr(to).map(({ subject, at, templateOk, code }) => ({ subject, at, templateOk, hasSixDigitCode: !!code })),
    failNext: (n = 1) => { failNext = n; },
    reset: () => { messages.length = 0; },
    stop: () => new Promise((r) => server.close(() => r())),
    leaks: (text) => messages.some((m) => m.code && String(text).includes(m.code)),
    allCodes: () => messages.map((m) => m.code).filter(Boolean),
  };
}
