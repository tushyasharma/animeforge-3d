import { h, field, select, toast } from '../ui/dom.js';
import { getMeta, setMeta } from '../core/db.js';
import { detectDevice, fmtBytes } from '../core/device.js';
import { capabilityList } from './dashboard.js';

export async function render(root) {
  const st = (await getMeta('settings', {})) || {};
  const save = async (k, v) => { st[k] = v; await setMeta('settings', st); };

  const target = { width: 1920, height: 1080, fps: 60 };
  const capBox = h('div');
  async function check(force) {
    capBox.replaceChildren(h('p', { class: 'muted', text: 'Probing browser…' }));
    const d = await detectDevice(target, force);
    capBox.replaceChildren(
      capabilityList(d),
      h('details', {},
        h('summary', { text: 'Raw details' }),
        h('pre', { class: 'mono small', text: JSON.stringify({
          webgl2: d.webgl2, video: d.video, cores: d.cores, deviceMemoryGB: d.deviceMemoryGB,
          storage: { usage: fmtBytes(d.storage.usage), quota: fmtBytes(d.storage.quota), persisted: d.storage.persisted },
          standalone: d.standalone, userAgent: d.userAgent,
        }, null, 2) }),
      ),
    );
  }

  root.append(
    h('section', { class: 'card' },
      h('h2', { text: 'Preview performance' }),
      field('Default preview resolution', select([[0.5, '50% (fastest)'], [0.75, '75%'], [1, '100%']], st.renderScale ?? 0.75, (v) => save('renderScale', +v)), 'Preview only. Export resolution is chosen per episode and is never reduced silently.'),
      field('Default shadow quality', select(['off', 'low', 'medium', 'high'], st.shadows ?? 'medium', (v) => save('shadows', v))),
    ),
    h('section', { class: 'card' },
      h('h2', { text: 'Claude backend proxy' }),
      field('Proxy URL (optional)', h('input', { class: 'input', type: 'url', value: st.proxyUrl || '', placeholder: 'https://your-proxy.example.com/plan', onchange: (e) => { save('proxyUrl', e.target.value.trim()); toast('Saved', 'ok'); } }),
        'Never enter an Anthropic API key here. The key must live only on your backend. The proxy client is built in Stage 9.'),
    ),
    h('section', { class: 'card' },
      h('div', { class: 'row between' },
        h('h2', { text: 'Device capability (1080p / 60 fps probe)' }),
        h('button', { class: 'btn small ghost', onclick: () => check(true), text: 'Re-check' }),
      ),
      capBox,
    ),
    h('section', { class: 'card' },
      h('h2', { text: 'About' }),
      h('p', { class: 'muted', text: 'AnimeForge 3D — Stages 1–2 build. Stage 3–10 features are marked "Not built yet" where they appear.' }),
    ),
  );
  check(false);
}
