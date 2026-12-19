// Asset library records (character / environment / audio). Binary data is stored
// as Blobs in the 'assets' object store. Import UIs are added in later stages;
// this module is what the production pipeline already checks against.
import { getAll, put, del } from './db.js';

export const listAssets = () => getAll('assets');

export async function saveAsset({ kind, name, blob, meta = {} }) {
  const rec = {
    id: crypto.randomUUID ? crypto.randomUUID() : 'a-' + Date.now().toString(36),
    kind, // 'character' | 'environment' | 'audio'
    name,
    size: blob.size,
    type: blob.type,
    addedAt: Date.now(),
    meta,
    blob,
  };
  await put('assets', rec);
  return rec;
}

export const deleteAsset = (id) => del('assets', id);
