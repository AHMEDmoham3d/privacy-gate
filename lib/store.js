/* طبقة التخزين الوحيدة.
   لو المنتج اتنقل لـCloudflare D1 أو Postgres، الملف ده هو اللي يتغيّر — مش الصفحات. */
import crypto from 'node:crypto';
import { put, get } from '@vercel/blob';

const ACCESS = 'private';
const SECRET = process.env.SESSION_SECRET || process.env.BLOB_READ_WRITE_TOKEN || 'pg-dev-secret';
const SESSION_DAYS = 30;

export async function readJson(path) {
  const r = await get(path, { access: ACCESS, useCache: false });
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  const txt = await new Response(r.stream).text();
  try { return JSON.parse(txt); } catch { return null; }
}

export async function writeJson(path, obj) {
  await put(path, JSON.stringify(obj), {
    access: ACCESS,
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60
  });
}

/* فهرس الحسابات: Vercel Blob ماعندهوش list في النسخة المتسطبة، فبنكتب فهرس بنفسنا. */
export async function readIndex() {
  const f = await readJson('idx/accounts.json');
  return f && Array.isArray(f.ids) ? f.ids : [];
}
export async function addToIndex(uid) {
  try {
    const ids = await readIndex();
    if (ids.indexOf(uid) >= 0) return ids;
    ids.push(uid);
    await writeJson('idx/accounts.json', { ids: ids, updatedAt: new Date().toISOString() });
    return ids;
  } catch (e) { return null; }
}

export function newId() { return crypto.randomBytes(12).toString('hex'); }
export function emailKey(email) {
  return 'idx/' + crypto.createHash('sha256').update(String(email).trim().toLowerCase()).digest('hex') + '.json';
}

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return 'scrypt$' + salt + '$' + h;
}

export function checkPassword(pw, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts[0] !== 'scrypt' || !parts[1] || !parts[2]) return false;
    const calc = crypto.scryptSync(String(pw), parts[1], 64);
    const want = Buffer.from(parts[2], 'hex');
    return calc.length === want.length && crypto.timingSafeEqual(calc, want);
  } catch (e) { return false; }
}

export function makeToken(uid) {
  const exp = Date.now() + SESSION_DAYS * 86400000;
  const body = uid + '.' + exp;
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return body + '.' + sig;
}

export function readToken(tok) {
  const parts = String(tok || '').split('.');
  if (parts.length !== 3) return null;
  const uid = parts[0], exp = parts[1], sig = parts[2];
  const want = crypto.createHmac('sha256', SECRET).update(uid + '.' + exp).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (+exp < Date.now()) return null;
  return uid;
}

export async function getUser(uid) { return readJson('u/' + uid + '.json'); }
export async function saveUser(user) { await writeJson('u/' + user.id + '.json', user); }
export async function findUserByEmail(email) {
  const idx = await readJson(emailKey(email));
  if (!idx || !idx.uid) return null;
  return getUser(idx.uid);
}
export async function claimEmail(email, uid) { await writeJson(emailKey(email), { uid }); }

export async function getLog(uid) {
  const log = await readJson('log/' + uid + '.json');
  return log && Array.isArray(log.scans) ? log : { scans: [] };
}
export async function saveLog(uid, log) { await writeJson('log/' + uid + '.json', log); }

export function publicUser(u) {
  return {
    id: u.id, email: u.email, accountType: u.accountType,
    officeName: u.officeName || '', name: u.name || '',
    employees: u.employees || 1, sector: u.sector, createdAt: u.createdAt
  };
}

export function authed(req) {
  const h = req.headers.authorization || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  return readToken(tok);
}

export function json(res, code, body) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}
