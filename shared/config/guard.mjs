import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PROJECT_ROOT, PORTALS, WORKSPACE } from './paths.mjs';

const URL_KEYS = /^(VITE_SUPABASE_URL|SUPABASE_URL|DATABASE_URL|CLIENT_URL|VITE_[A-Z_]*PORTAL_URL)$/;
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[?::1\]?|.+\.localhost)$/i;

export const fp = (s) => crypto.createHash('sha256').update(String(s).toLowerCase()).digest('hex').slice(0, 12);

export function envFiles() {
  const files = [];
  for (const p of PORTALS) files.push(path.join(PROJECT_ROOT, p, '.env'), path.join(PROJECT_ROOT, p, 'backend', '.env'));
  return files;
}

export function parseEnvFile(file) {
  const out = {};
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

export function urlIdentity(value) {
  let u;
  try { u = new URL(value); } catch { return null; }
  const isPooler = /\.pooler\.supabase\.(co|com)$/i.test(u.hostname);
  const ids = new Set(isPooler ? [] : [fp(u.hostname)]);
  const sub = u.hostname.match(/^([a-z0-9]{12,})\.supabase\.(co|com)$/i);
  if (sub) ids.add(fp(sub[1]));
  const user = decodeURIComponent(u.username || '');
  const ref = user.match(/^postgres\.([a-z0-9]{12,})$/i);
  if (ref) ids.add(fp(ref[1]));
  return { host: u.hostname, ids: [...ids], isPooler, ref: ref?.[1] ?? sub?.[1] ?? null };
}

export function productionFingerprints() {
  const set = new Set();
  const sources = [];
  for (const f of envFiles()) {
    const env = parseEnvFile(f);
    if (!env) continue;
    sources.push(path.relative(PROJECT_ROOT, f));
    for (const [k, v] of Object.entries(env)) {
      if (!URL_KEYS.test(k)) continue;
      const id = urlIdentity(v);
      if (id && !LOOPBACK.test(id.host)) id.ids.forEach((x) => set.add(x));
    }
  }
  return { set, sources };
}

export function allowlistFromEnv(env = process.env) {
  const raw = env.TEST_ALLOWED_HOSTS ?? parseEnvFile(path.join(WORKSPACE, '.env'))?.TEST_ALLOWED_HOSTS ?? '';
  return raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

export function assessTarget(value, { allowlist = allowlistFromEnv(), prod = productionFingerprints().set } = {}) {
  const id = urlIdentity(value);
  if (!id) return { allowed: false, classification: 'INVALID', reason: 'Unparseable target; fail closed.' };
  if (id.ids.some((x) => prod.has(x))) {
    return { allowed: false, classification: 'PRODUCTION', reason: 'Matches a service configured by the existing application (production).' };
  }
  if (LOOPBACK.test(id.host)) return { allowed: true, classification: 'LOCAL', reason: 'Loopback host and not a known production fingerprint.' };
  if (id.isPooler) {
    if (id.ref && allowlist.includes(`${id.ref}.supabase.co`.toLowerCase())) {
      return { allowed: true, classification: 'ALLOWLISTED', reason: 'Pooler project ref is allowlisted and not production.' };
    }
    return { allowed: false, classification: 'UNKNOWN', reason: 'Pooler URL whose project ref is not allowlisted; fail closed.' };
  }
  if (allowlist.includes(id.host.toLowerCase())) {
    return { allowed: true, classification: 'ALLOWLISTED', reason: 'Explicitly allowlisted in TEST_ALLOWED_HOSTS.' };
  }
  return { allowed: false, classification: 'UNKNOWN', reason: 'Not loopback and not explicitly allowlisted; fail closed.' };
}

export function assertSafeTarget(value, opts) {
  const r = assessTarget(value, opts);
  if (!r.allowed) throw new Error(`UNSAFE_TARGET (${r.classification}): ${r.reason}`);
  return r;
}

export function assessEnvFile(file) {
  const env = parseEnvFile(file);
  if (!env) return { file: path.relative(PROJECT_ROOT, file), present: false, safe: null, findings: [] };
  const prod = productionFingerprints().set;
  const findings = [];
  for (const [k, v] of Object.entries(env)) {
    if (!URL_KEYS.test(k) || !v) continue;
    const r = assessTarget(v, { allowlist: [], prod });
    findings.push({ key: k, classification: r.classification, allowed: r.allowed, fingerprint: urlIdentity(v)?.ids[0] ?? null });
  }
  const dataKeys = findings.filter((f) => /SUPABASE_URL|DATABASE_URL/.test(f.key));
  const safe = dataKeys.length > 0 && dataKeys.every((f) => f.allowed);
  return { file: path.relative(PROJECT_ROOT, file), present: true, safe, findings };
}
