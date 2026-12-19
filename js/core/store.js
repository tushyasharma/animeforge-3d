// Project storage: create / save / rename / duplicate / delete / backup / restore.
// Nothing is ever deleted without the UI confirming first, and a restore never
// overwrites an existing project (colliding ids get a fresh id).
import { getAll, get, put, del, getMeta, setMeta } from './db.js';

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));

export const DEFAULT_SETTINGS = () => ({
  animeTitle: '',
  episodeTitle: 'Episode 1',
  script: '',
  durationSec: 30,
  resolution: '1920x1080',
  fps: 30,
  style: 'Cinematic 3D anime',
  language: 'English',
  subtitles: { enabled: true, language: 'English', size: 'medium' },
  audio: { dialogue: true, music: true, sfx: true },
  environments: [],
});

export function newProject(name) {
  const now = Date.now();
  return {
    id: uid(),
    name: name || 'Untitled project',
    createdAt: now,
    updatedAt: now,
    settings: DEFAULT_SETTINGS(),
    plan: null, // validated production plan (Claude output or manual import)
    planMeta: null, // { source: 'import'|'claude', at: ms }
  };
}

export const listProjects = async () => (await getAll('projects')).sort((a, b) => b.updatedAt - a.updatedAt);
export const getProject = (id) => get('projects', id);

export async function createProject(name) {
  const p = newProject(name);
  await put('projects', p);
  await setCurrentProjectId(p.id);
  return p;
}

export async function renameProject(id, name) {
  const p = await getProject(id);
  if (!p) throw new Error('Project not found');
  p.name = name.trim() || p.name;
  p.updatedAt = Date.now();
  await put('projects', p);
  return p;
}

export async function duplicateProject(id) {
  const p = await getProject(id);
  if (!p) throw new Error('Project not found');
  const copy = structuredClone(p);
  copy.id = uid();
  copy.name = p.name + ' (copy)';
  copy.createdAt = copy.updatedAt = Date.now();
  await put('projects', copy);
  return copy;
}

/** Caller must have already obtained explicit user confirmation. */
export async function deleteProject(id) {
  await del('projects', id);
  if ((await getCurrentProjectId()) === id) await setMeta('currentProject', null);
}

export const getCurrentProjectId = () => getMeta('currentProject', null);
export const setCurrentProjectId = (id) => setMeta('currentProject', id);

/** Return the current project, creating a first one if none exists. */
export async function ensureCurrentProject() {
  const id = await getCurrentProjectId();
  let p = id ? await getProject(id) : null;
  if (!p) {
    const all = await listProjects();
    p = all[0] || (await createProject('My first anime'));
    await setCurrentProjectId(p.id);
  }
  // Forward-compat: fill any settings keys added after the project was saved.
  p.settings = { ...DEFAULT_SETTINGS(), ...p.settings };
  return p;
}

// ---- autosave ----------------------------------------------------------
let pending = null;
let timer = null;
const listeners = new Set();
export const onSaveState = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (state) => listeners.forEach((fn) => fn(state));

export function scheduleSave(project, delay = 600) {
  pending = project;
  emit('dirty');
  clearTimeout(timer);
  timer = setTimeout(flushSave, delay);
}

export async function flushSave() {
  clearTimeout(timer);
  const p = pending;
  if (!p) return;
  pending = null;
  try {
    p.updatedAt = Date.now();
    await put('projects', p);
    emit('saved');
  } catch (e) {
    emit('error:' + (e && e.message ? e.message : e));
    // Keep the data so a later flush can retry instead of losing it.
    pending = pending || p;
  }
}

// Flush when the page is hidden (Android may kill background tabs without warning).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSave(); });
window.addEventListener('pagehide', flushSave);

// ---- backup / restore ----------------------------------------------------
// Backups contain project documents (settings, scripts, plans). Imported binary
// assets (GLB/audio) are not included yet — they arrive with Stage 3.
export async function exportBackup() {
  await flushSave();
  const projects = await listProjects();
  return {
    format: 'animeforge-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    includesAssets: false,
    projects,
  };
}

export async function restoreBackup(data) {
  if (!data || data.format !== 'animeforge-backup' || !Array.isArray(data.projects)) {
    throw new Error('This file is not an AnimeForge backup.');
  }
  const existing = new Set((await listProjects()).map((p) => p.id));
  let added = 0;
  let renamedIds = 0;
  for (const raw of data.projects) {
    if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string') continue;
    const p = { ...newProject(raw.name), ...raw };
    p.settings = { ...DEFAULT_SETTINGS(), ...(raw.settings || {}) };
    if (!p.id || existing.has(p.id)) { p.id = uid(); renamedIds++; }
    existing.add(p.id);
    await put('projects', p);
    added++;
  }
  return { added, renamedIds };
}
