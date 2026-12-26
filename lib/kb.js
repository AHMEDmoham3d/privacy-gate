/* تخزين معرفة المكتب — الطبقة الوحيدة اللي بتلمس التخزين. */
import crypto from 'node:crypto';
import { readJson, writeJson } from './store.js';

export * from './kb-core.js';

export function newDocId() { return 'd' + crypto.randomBytes(8).toString('hex'); }
export function kbPath(uid) { return 'kb/' + uid + '.json'; }

export async function getKb(uid) {
  const k = await readJson(kbPath(uid));
  if (!k || !Array.isArray(k.docs)) return { docs: [], updatedAt: null };
  return k;
}
export async function saveKb(uid, kb) {
  kb.updatedAt = new Date().toISOString();
  await writeJson(kbPath(uid), kb);
}
