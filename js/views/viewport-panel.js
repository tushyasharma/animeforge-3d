// Reusable 3D preview panel used by Character Studio and Environment Studio.
import { h, select, toast, pickFile } from '../ui/dom.js';
import { Viewport, LIGHT_PRESETS } from '../engine/viewport.js';
import { getMeta } from '../core/db.js';

export function mountViewportPanel(container, { allowImport = false, title = '3D preview' } = {}) {
  const canvas = h('canvas', { class: 'vp-canvas', 'touch-action': 'none' });
  const status = h('div', { class: 'vp-status', text: 'Loading 3D engine…' });
  const stats = h('div', { class: 'vp-stats mono', text: '' });
  const modelInfo = h('div', { class: 'card small', hidden: true });
  const wrap = h('div', { class: 'vp-wrap' }, canvas, status, stats);
  const controls = h('div', { class: 'vp-controls' });
  container.append(h('h2', { text: title }), wrap, controls, modelInfo);

  let vp = null;
  let timer = null;
  let disposed = false;

  (async () => {
    const settings = (await getMeta('settings', {})) || {};
    vp = new Viewport(canvas);
    try {
      await vp.init({
        renderScale: settings.renderScale ?? 0.75,
        shadows: settings.shadows ?? 'medium',
        lighting: 'day',
      });
    } catch (e) {
      status.textContent = '3D unavailable: ' + e.message;
      status.classList.add('error');
      vp = null;
      return;
    }
    if (disposed) { vp.dispose(); return; }
    status.remove();

    controls.append(
      labelled('Lighting', select(Object.keys(LIGHT_PRESETS), 'day', (v) => vp.setLighting(v))),
      labelled('Shadows', select(['off', 'low', 'medium', 'high'], settings.shadows ?? 'medium', (v) => vp.setShadowQuality(v))),
      labelled('Preview res', select([[0.5, '50%'], [0.75, '75%'], [1, '100%']], settings.renderScale ?? 0.75, (v) => vp.setRenderScale(+v))),
      h('button', { class: 'btn ghost', onclick: () => vp.resetCamera(), text: 'Reset camera' }),
    );
    if (allowImport) {
      controls.append(
        h('button', {
          class: 'btn primary',
          onclick: async () => {
            const f = await pickFile('.glb,model/gltf-binary');
            if (!f) return;
            try {
              const info = await vp.loadGLB(f);
              showModelInfo(info);
              toast('Loaded ' + info.name, 'ok');
            } catch (e) { toast('Import failed: ' + e.message, 'error', 6000); }
          },
          text: 'Import .glb model',
        }),
        h('button', { class: 'btn ghost', onclick: () => { vp.clearImported(); modelInfo.hidden = true; }, text: 'Remove imported' }),
      );
    }
    timer = setInterval(() => {
      if (!vp || !vp.engine) return;
      const s = vp.stats();
      stats.textContent = `${s.fps.toFixed(0)} fps · ${s.width}×${s.height} · ${s.triangles.toLocaleString()} tris`;
    }, 500);
  })();

  function showModelInfo(i) {
    modelInfo.hidden = false;
    modelInfo.replaceChildren(
      h('strong', { text: i.name }),
      h('div', { text: `${i.meshCount} meshes · ${i.triangles.toLocaleString()} triangles · ${i.skeletons} skeleton(s)` }),
      h('div', { text: 'Animations: ' + (i.animations.length ? i.animations.map((a) => a.name).join(', ') : 'none embedded') }),
      h('div', { text: 'Morph targets (face): ' + (i.morphTargets.length ? i.morphTargets.join(', ') : 'none — facial animation will not be possible with this model') }),
      h('details', {}, h('summary', { text: `Bones (${i.boneNames.length})` }), h('div', { class: 'mono small', text: i.boneNames.join(', ') || 'none' })),
      h('details', {}, h('summary', { text: `Meshes (${i.meshNames.length})` }), h('div', { class: 'mono small', text: i.meshNames.join(', ') })),
      h('details', {}, h('summary', { text: `Materials (${i.materialNames.length})` }), h('div', { class: 'mono small', text: i.materialNames.join(', ') })),
    );
  }

  return () => {
    disposed = true;
    clearInterval(timer);
    if (vp) vp.dispose();
  };
}

const labelled = (text, el) => h('label', { class: 'mini' }, h('span', { text }), el);
