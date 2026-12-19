// Create Anime: the main screen. Settings are real and autosaved. The production
// pipeline runs only the steps that exist so far and says plainly where it stops.
import { h, field, select, toast, copyText, download, pickFile, readText } from '../ui/dom.js';
import { scheduleSave, flushSave } from '../core/store.js';
import {
  validatePlan, parseResolution, frameCount, ENVIRONMENT_PRESETS, buildClaudePrompt,
} from '../core/schema.js';
import { listAssets } from '../core/assets.js';

const DURATIONS = [[30, '30 s (demo)'], [60, '1 min'], [120, '2 min'], [300, '5 min'], [480, '8 min'], [540, '9 min'], [600, '10 min']];
const RESOLUTIONS = ['854x480', '1280x720', '1920x1080'];
const FPS = [24, 30, 60];
const STYLES = ['Cinematic 3D anime', 'Cel-shaded anime', 'Soft pastel anime', 'Dark fantasy'];

export async function render(root, ctx) {
  const p = ctx.project;
  const s = p.settings;
  const save = () => { scheduleSave(p); summary(); };
  const set = (k, v) => { s[k] = v; save(); };

  const summaryEl = h('div', { class: 'callout' });
  function summary() {
    const res = parseResolution(s.resolution);
    const frames = frameCount(s.durationSec, s.fps);
    const px = res ? res.width * res.height * frames : 0;
    summaryEl.replaceChildren(
      h('strong', { text: `${frames.toLocaleString()} frames` }),
      h('span', { text: ` to render (${s.durationSec}s × ${s.fps} fps) at ${s.resolution}.` }),
      px > 5e10 ? h('div', { class: 'warn', text: 'This is a very large job for a phone. A benchmark (Stage 10) will give a realistic time estimate before you commit.' }) : null,
    );
  }

  const progress = h('ol', { class: 'steps' });
  const log = h('div', { class: 'card', hidden: true }, h('h3', { text: 'Production run' }), progress);

  const planStatus = h('div', { class: 'small' });
  const planErrors = h('ul', { class: 'errs' });
  const planBox = h('textarea', { class: 'input mono', rows: 8, placeholder: 'Paste the JSON production plan returned by Claude here…' });

  function showPlanState() {
    if (p.plan) {
      const v = validatePlan(p.plan);
      planStatus.replaceChildren(
        h('span', { class: 'chip ' + (v.ok ? 'ok' : 'bad'), text: v.ok ? 'Plan attached & valid' : 'Plan has errors' }),
        h('span', { class: 'muted', text: ` ${p.plan.scenes ? p.plan.scenes.length : 0} scenes · source: ${p.planMeta ? p.planMeta.source : 'unknown'}` }),
      );
    } else {
      planStatus.replaceChildren(h('span', { class: 'chip', text: 'No plan yet' }));
    }
  }

  async function attachPlan(text, source) {
    planErrors.replaceChildren();
    let obj;
    try { obj = JSON.parse(text); } catch (e) {
      planErrors.append(h('li', { class: 'bad', text: 'Not valid JSON: ' + e.message }));
      return;
    }
    const v = validatePlan(obj);
    v.errors.slice(0, 40).forEach((m) => planErrors.append(h('li', { class: 'bad', text: m })));
    v.warnings.forEach((m) => planErrors.append(h('li', { class: 'warn', text: m })));
    if (v.errors.length > 40) planErrors.append(h('li', { class: 'bad', text: `…and ${v.errors.length - 40} more errors` }));
    if (!v.ok) { toast('Plan rejected — fix the errors listed below it', 'error'); return; }
    p.plan = obj;
    p.planMeta = { source, at: Date.now() };
    scheduleSave(p);
    await flushSave(); // persist now; don't report success on a debounced save
    showPlanState();
    toast('Plan validated and attached', 'ok');
  }

  async function startProduction() {
    log.hidden = false;
    progress.replaceChildren();
    const step = (label) => {
      const li = h('li', {}, h('span', { class: 'dot na' }), h('span', { text: label }));
      progress.append(li);
      const detail = h('div', { class: 'small' });
      li.append(detail);
      return {
        ok: (msg) => { li.querySelector('.dot').className = 'dot ok'; detail.textContent = msg || ''; },
        bad: (msg) => { li.querySelector('.dot').className = 'dot bad'; detail.textContent = msg || ''; },
        skip: (msg) => { li.querySelector('.dot').className = 'dot na'; detail.textContent = msg || ''; },
      };
    };

    // 1. settings
    const s1 = step('1. Validate settings');
    const problems = [];
    if (!s.animeTitle.trim()) problems.push('Anime title is empty.');
    if (!s.episodeTitle.trim()) problems.push('Episode title is empty.');
    if (!s.script.trim()) problems.push('Script is empty.');
    if (!parseResolution(s.resolution)) problems.push('Resolution is invalid.');
    if (problems.length) { s1.bad(problems.join(' ')); return; }
    s1.ok(`${s.durationSec}s · ${s.resolution} @ ${s.fps} fps · ${frameCount(s.durationSec, s.fps).toLocaleString()} frames`);

    // 2. plan
    const s2 = step('2. Production plan');
    if (!p.plan) {
      s2.bad('No plan attached. Copy the request for Claude (Claude Assistant tab), then paste the JSON it returns below. Direct Claude API generation needs a secure backend (Stage 9) and is not configured.');
      return;
    }
    const v = validatePlan(p.plan);
    if (!v.ok) { s2.bad(`Plan fails validation (${v.errors.length} error(s)). See the plan section.`); return; }
    const ep = p.plan.episode;
    const mismatch = [];
    if (ep.duration_seconds !== s.durationSec) mismatch.push(`duration plan=${ep.duration_seconds}s vs settings=${s.durationSec}s`);
    if (ep.resolution !== s.resolution) mismatch.push(`resolution plan=${ep.resolution} vs settings=${s.resolution}`);
    if (ep.fps !== s.fps) mismatch.push(`fps plan=${ep.fps} vs settings=${s.fps}`);
    if (mismatch.length) {
      s2.bad('Plan and settings disagree (' + mismatch.join('; ') + '). Nothing is changed automatically — update the settings or re-import a matching plan.');
      return;
    }
    s2.ok(`${p.plan.scenes.length} scenes, valid` + (v.warnings.length ? ` (${v.warnings.length} warning(s))` : ''));

    // 3. assets
    const s3 = step('3. Check assets');
    const assets = await listAssets();
    const models = assets.filter((a) => a.kind === 'character');
    const missing = p.plan.characters.filter((c) => !models.some((a) => a.name.toLowerCase() === (c.model || c.name).toLowerCase()));
    if (missing.length) {
      s3.bad(`No 3D model in the asset library for: ${missing.map((c) => c.name).join(', ')}. Character import arrives in Stage 3.`);
      return;
    }
    s3.ok('All characters have models.');

    // 4+ not built yet
    const rest = step('4–8. Prepare scenes, render, encode, export');
    rest.skip('Not implemented yet — scene rendering is Stage 7 and MP4 export is Stage 8. No video is produced by this build.');
  }

  root.append(
    h('section', { class: 'card' },
      h('h2', { text: 'Episode' }),
      field('Anime title', h('input', { class: 'input', type: 'text', value: s.animeTitle, placeholder: 'Shadow of the Last Kingdom', oninput: (e) => set('animeTitle', e.target.value) })),
      field('Episode title', h('input', { class: 'input', type: 'text', value: s.episodeTitle, oninput: (e) => set('episodeTitle', e.target.value) })),
      field('Script', h('textarea', { class: 'input', rows: 10, placeholder: 'Paste your full script…', oninput: (e) => set('script', e.target.value) }, s.script)),
    ),
    h('section', { class: 'card' },
      h('h2', { text: 'Output' }),
      h('div', { class: 'grid2' },
        field('Duration', select(DURATIONS, s.durationSec, (v) => set('durationSec', +v))),
        field('Resolution', select(RESOLUTIONS, s.resolution, (v) => set('resolution', v))),
        field('Frame rate', select(FPS.map((f) => [f, f + ' fps']), s.fps, (v) => set('fps', +v))),
        field('Visual style', select(STYLES, s.style, (v) => set('style', v))),
        field('Language', select(['English', 'Japanese', 'Hindi', 'Spanish'], s.language, (v) => set('language', v))),
      ),
      summaryEl,
      h('small', { class: 'hint', text: 'Requested settings are never reduced silently. If the phone cannot manage them, the benchmark will say so and offer lower profiles.' }),
    ),
    h('section', { class: 'card' },
      h('h2', { text: 'Subtitles & audio' }),
      h('div', { class: 'grid2' },
        field('Subtitles', select([[true, 'On'], [false, 'Off']], s.subtitles.enabled, (v) => { s.subtitles.enabled = v === 'true'; save(); })),
        field('Subtitle language', select(['English', 'Japanese', 'Hindi', 'Spanish'], s.subtitles.language, (v) => { s.subtitles.language = v; save(); })),
        field('Subtitle size', select(['small', 'medium', 'large'], s.subtitles.size, (v) => { s.subtitles.size = v; save(); })),
      ),
      h('div', { class: 'row wrap gap' },
        ...['dialogue', 'music', 'sfx'].map((k) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: s.audio[k], onchange: (e) => { s.audio[k] = e.target.checked; save(); } }),
          h('span', { text: k === 'sfx' ? 'Sound effects' : k[0].toUpperCase() + k.slice(1) }))),
      ),
      h('small', { class: 'hint', text: 'Audio is imported by you (voices, music, effects). No speech is generated unless a speech provider is connected.' }),
    ),
    h('section', { class: 'card' },
      h('h2', { text: 'Environments' }),
      h('div', { class: 'row wrap gap' },
        ...ENVIRONMENT_PRESETS.map((e) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: s.environments.includes(e), onchange: (ev) => {
            s.environments = ev.target.checked ? [...new Set([...s.environments, e])] : s.environments.filter((x) => x !== e);
            save();
          } }),
          h('span', { text: e.replace(/_/g, ' ') }))),
      ),
      h('small', { class: 'hint', text: 'Characters are chosen in Character Studio once models are imported (Stage 3).' }),
    ),
    h('section', { class: 'card' },
      h('h2', { text: 'Production plan' }),
      planStatus,
      h('div', { class: 'row wrap gap' },
        h('button', { class: 'btn ghost', onclick: async () => {
          const ok = await copyText(buildClaudePrompt(s));
          toast(ok ? 'Request copied — paste it into Claude' : 'Copy blocked by the browser; use Download instead', ok ? 'ok' : 'error');
        }, text: 'Copy request for Claude' }),
        h('button', { class: 'btn ghost', onclick: () => download('claude-request.txt', buildClaudePrompt(s), 'text/plain'), text: 'Download request' }),
        h('button', { class: 'btn ghost', onclick: async () => {
          const f = await pickFile('.json,application/json');
          if (f) { const t = await readText(f); planBox.value = t; attachPlan(t, 'import'); }
        }, text: 'Import plan file' }),
        p.plan ? h('button', { class: 'btn ghost', onclick: () => download(`${(s.episodeTitle || 'plan').replace(/[^\w-]+/g, '_')}-plan.json`, p.plan), text: 'Export plan' }) : null,
      ),
      planBox,
      h('button', { class: 'btn', onclick: () => attachPlan(planBox.value, 'import'), text: 'Validate & attach pasted plan' }),
      planErrors,
    ),
    h('button', { class: 'btn primary big', onclick: startProduction, text: 'START ANIME PRODUCTION' }),
    log,
  );
  summary();
  showPlanState();
}
