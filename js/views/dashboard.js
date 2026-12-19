import { h, toast, confirmDialog, promptDialog, download, pickFile, readText } from '../ui/dom.js';
import {
  listProjects, createProject, renameProject, duplicateProject, deleteProject,
  setCurrentProjectId, getCurrentProjectId, exportBackup, restoreBackup,
} from '../core/store.js';
import { detectDevice, storageInfo, fmtBytes, requestPersistentStorage } from '../core/device.js';
import { getMeta } from '../core/db.js';

export async function render(root, ctx) {
  const [projects, currentId, job, storage, device] = await Promise.all([
    listProjects(), getCurrentProjectId(), getMeta('renderJob', null), storageInfo(), detectDevice(),
  ]);

  const stat = (label, value, sub) =>
    h('div', { class: 'stat' }, h('div', { class: 'num', text: value }), h('div', { class: 'lbl', text: label }), sub ? h('small', { text: sub }) : null);

  const pct = storage.quota ? Math.min(100, (storage.usage / storage.quota) * 100) : 0;
  const low = storage.quota && storage.quota - storage.usage < 500 * 1024 * 1024;

  root.append(
    h('section', { class: 'grid2' },
      stat('Projects', String(projects.length)),
      stat('Episodes exported', '0', 'Export arrives in Stage 8'),
    ),

    h('section', { class: 'card' },
      h('h2', { text: 'Current rendering job' }),
      job
        ? h('div', {}, h('div', { text: job.title }), h('progress', { max: 100, value: job.percent || 0 }), h('small', { text: (job.percent || 0).toFixed(1) + '%' }))
        : h('p', { class: 'muted', text: 'No render job. The renderer is built in Stages 7–8; nothing is simulated here.' }),
    ),

    h('section', { class: 'card' },
      h('h2', { text: 'Storage' }),
      storage.supported
        ? [
          h('progress', { max: 100, value: pct }),
          h('small', { text: `${fmtBytes(storage.usage)} used of ${fmtBytes(storage.quota)} available to this app` }),
          low ? h('p', { class: 'warn', text: 'Less than 500 MB free. A long 1080p render needs far more; free space before rendering.' }) : null,
          storage.persisted === false
            ? h('button', { class: 'btn ghost', onclick: async () => toast((await requestPersistentStorage()) ? 'Persistent storage granted' : 'Browser declined persistent storage', 'info'), text: 'Request persistent storage' })
            : h('small', { class: 'muted', text: storage.persisted ? 'Persistent storage: granted' : '' }),
        ]
        : h('p', { class: 'muted', text: 'Storage estimates are not available in this browser.' }),
    ),

    h('section', { class: 'card' },
      h('h2', { text: 'Device capability' }),
      capabilityList(device),
      h('a', { class: 'btn ghost', href: '#/settings', text: 'Details & re-check' }),
    ),

    h('section', { class: 'card' },
      h('div', { class: 'row between' },
        h('h2', { text: 'Projects' }),
        h('button', { class: 'btn primary', onclick: async () => {
          const name = await promptDialog('New project name', '', 'Create');
          if (!name) return;
          await createProject(name);
          ctx.refresh();
        }, text: '+ New' }),
      ),
      projects.length === 0 ? h('p', { class: 'muted', text: 'No projects yet.' }) : null,
      projects.map((p) => projectRow(p, p.id === currentId, ctx)),
      h('div', { class: 'row wrap gap' },
        h('button', { class: 'btn ghost', onclick: async () => {
          download(`animeforge-backup-${new Date().toISOString().slice(0, 10)}.json`, await exportBackup());
          toast('Backup downloaded (projects only; imported assets are not included yet)', 'ok', 5000);
        }, text: 'Backup all projects' }),
        h('button', { class: 'btn ghost', onclick: async () => {
          const f = await pickFile('.json,application/json');
          if (!f) return;
          try {
            const res = await restoreBackup(JSON.parse(await readText(f)));
            toast(`Restored ${res.added} project(s)` + (res.renamedIds ? ` — ${res.renamedIds} kept as new copies, nothing overwritten` : ''), 'ok', 6000);
            ctx.refresh();
          } catch (e) { toast('Restore failed: ' + e.message, 'error', 6000); }
        }, text: 'Restore backup' }),
      ),
    ),
  );
}

function projectRow(p, isCurrent, ctx) {
  const s = p.settings || {};
  return h('div', { class: 'proj' + (isCurrent ? ' current' : '') },
    h('div', { class: 'grow' },
      h('strong', { text: p.name }),
      h('small', { class: 'muted', text: `${s.episodeTitle || 'Episode'} · ${s.durationSec || 0}s · ${s.resolution || ''} @ ${s.fps || ''}fps · ${p.plan ? 'plan attached' : 'no plan'} · saved ${new Date(p.updatedAt).toLocaleString()}` }),
    ),
    h('div', { class: 'row wrap gap' },
      isCurrent
        ? h('span', { class: 'chip', text: 'Open' })
        : h('button', { class: 'btn small', onclick: async () => { await setCurrentProjectId(p.id); ctx.refresh(); }, text: 'Open' }),
      h('button', { class: 'btn small ghost', onclick: async () => {
        const n = await promptDialog('Rename project', p.name);
        if (n) { await renameProject(p.id, n); ctx.refresh(); }
      }, text: 'Rename' }),
      h('button', { class: 'btn small ghost', onclick: async () => { await duplicateProject(p.id); ctx.refresh(); }, text: 'Duplicate' }),
      h('button', { class: 'btn small danger', onclick: async () => {
        const ok = await confirmDialog('Delete project?', `"${p.name}" and its script and plan will be permanently deleted from this device. Make a backup first if unsure.`, 'Delete', true);
        if (ok) { await deleteProject(p.id); ctx.refresh(); }
      }, text: 'Delete' }),
    ),
  );
}

export function capabilityList(d) {
  const row = (label, ok, detail) =>
    h('li', {}, h('span', { class: 'dot ' + (ok === true ? 'ok' : ok === false ? 'bad' : 'na') }), h('span', { class: 'grow', text: label }), h('small', { class: 'muted', text: detail || '' }));
  const v = d.video;
  return h('ul', { class: 'caps' },
    row('WebGL2', d.webgl2.supported, d.webgl2.supported ? d.webgl2.renderer : 'not available'),
    row('H.264 encode (WebCodecs, 1080p60 probe)', !!v.h264, v.h264 ? v.h264.codec + (v.h264.hardware ? ' · hardware' : ' · software') : 'not reported as supported'),
    row('AAC encode (WebCodecs)', v.aac, v.aac ? 'mp4a.40.2' : 'not supported'),
    row('MP4 possible (H.264 + AAC)', d.mp4Possible, d.mp4Possible ? 'muxer comes in Stage 8' : 'WebM fallback would be offered'),
    row('Screen Wake Lock', d.wakeLock),
    row('CPU cores', d.cores ? true : null, d.cores ? String(d.cores) : 'unknown'),
    row('Device memory', d.deviceMemoryGB ? true : null, d.deviceMemoryGB ? '≥ ' + d.deviceMemoryGB + ' GB (browser-rounded)' : 'not reported'),
    row('Thermal state', null, 'no reliable web API — not monitored'),
  );
}
