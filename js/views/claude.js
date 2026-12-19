// Claude Assistant: provider-independent integration screen.
// A static site cannot control Claude and must never hold an API key, so this
// build supports (1) export of a request, (2) manual import of Claude's JSON,
// and reports honestly that direct API automation is unavailable until a
// secure backend proxy is configured (Stage 9).
import { h, toast, copyText, download } from '../ui/dom.js';
import { getMeta } from '../core/db.js';
import { buildClaudePrompt, buildProductionRequest, SCHEMA_VERSION } from '../core/schema.js';

export async function render(root, ctx) {
  const settings = (await getMeta('settings', {})) || {};
  const proxy = (settings.proxyUrl || '').trim();
  const s = ctx.project.settings;

  root.append(
    h('section', { class: 'card' },
      h('h2', { text: 'Connection status' }),
      h('div', { class: 'row gap' },
        h('span', { class: 'dot ' + (proxy ? 'na' : 'bad') }),
        h('strong', { text: proxy ? 'Proxy URL set — not yet used' : 'Claude API automation unavailable' }),
      ),
      h('p', { class: 'muted', text: proxy
        ? 'A backend proxy URL is saved in Settings, but the proxy client is built in Stage 9. Until then, use the manual workflow below.'
        : 'No secure backend proxy is configured. This app never stores an Anthropic API key in the browser, so direct API calls are not possible from here. Use the manual workflow below — it needs no paid API.' }),
    ),
    h('section', { class: 'card' },
      h('h2', { text: 'Manual workflow (works today)' }),
      h('ol', { class: 'plain' },
        h('li', { text: 'Fill in the script and settings in Create Anime.' }),
        h('li', { text: 'Copy the request below and paste it into a Claude conversation.' }),
        h('li', { text: 'Copy the JSON Claude returns.' }),
        h('li', { text: 'Paste it in Create Anime → Production plan → Validate & attach.' }),
      ),
      h('div', { class: 'row wrap gap' },
        h('button', { class: 'btn primary', onclick: async () => {
          const ok = await copyText(buildClaudePrompt(s));
          toast(ok ? 'Request copied' : 'Copy blocked; use Download', ok ? 'ok' : 'error');
        }, text: 'Copy request for Claude' }),
        h('button', { class: 'btn ghost', onclick: () => download('production-request.json', buildProductionRequest(s)), text: 'Download request (JSON)' }),
        h('button', { class: 'btn ghost', onclick: async () => {
          const r = await fetch('./schema/production-plan.schema.json');
          download('production-plan.schema.json', await r.text());
        }, text: 'Download JSON Schema' }),
        h('a', { class: 'btn ghost', href: '#/create', text: 'Go to Create Anime' }),
      ),
      h('small', { class: 'hint', text: `Plan schema version ${SCHEMA_VERSION}. The request tells Claude not to invent dialogue or change the story.` }),
    ),
    h('section', { class: 'card' },
      h('h2', { text: 'Planned (Stage 9)' }),
      h('ul', { class: 'plain' },
        h('li', { text: 'Optional proxy client: POST the request to your own backend, which holds the API key server-side.' }),
        h('li', { text: 'Status/progress reporting and scene-regeneration requests back to Claude.' }),
      ),
    ),
  );
}
