import { h } from '../ui/dom.js';
import { mountViewportPanel } from './viewport-panel.js';

// Character Studio: real 3D viewport with .glb import for inspecting models
// (meshes, skeleton, embedded animations, face morph targets). Character
// records, voice metadata and reuse across episodes arrive in Stage 3.
export function characters(root) {
  const holder = h('section', { class: 'card' });
  root.append(
    holder,
    notBuilt('Character records (name, appearance, voice profile, expression map) and saving models to the asset library — Stage 3.'),
  );
  return mountViewportPanel(holder, { allowImport: true, title: 'Character preview' });
}

// Environment Studio: real viewport with lighting presets, shadow quality and
// preview resolution. Environment presets, weather and GLB environments — Stage 4.
export function environments(root) {
  const holder = h('section', { class: 'card' });
  root.append(
    holder,
    notBuilt('Environment presets (school, city, forest…), weather and GLB environment import — Stage 4. Lighting presets above are working.'),
  );
  return mountViewportPanel(holder, { allowImport: false, title: 'Lighting & stage preview' });
}

export const notBuilt = (text) =>
  h('section', { class: 'card pending' },
    h('span', { class: 'chip', text: 'Not built yet' }),
    h('p', { text }),
  );

const PENDING = {
  story: ['Story Generator', 'Script-to-storyboard conversion (Stage 5). Today, planning is done by Claude through the manual workflow in Claude Assistant.'],
  storyboard: ['Storyboard Studio', 'Editable scene/shot list with timeline (Stage 5).'],
  animation: ['Animation Studio', 'Timeline tracks for character, face, camera and environment (Stage 6).'],
  audio: ['Audio Studio', 'Importing voice, music and effects; volume, fades, lip-sync timing (Stage 6).'],
  editor: ['Episode Editor', 'Whole-episode timeline and scene ordering (Stage 6).'],
  rendering: ['Rendering Studio', 'Deterministic scene rendering, chunked encoding, resume after interruption, benchmarks (Stages 7, 8 and 10). No renderer exists in this build.'],
  assets: ['Asset Library', 'Browse and manage imported models and audio (Stage 3). Records are already stored in IndexedDB; the browser UI comes with import.'],
  export: ['Export Center', 'MP4 muxing, validation and sharing (Stage 8). WebM fallback will be offered if H.264/AAC cannot be encoded; WebM files are never renamed to MP4.'],
};

export const pendingView = (key) => (root) => {
  const [title, text] = PENDING[key];
  root.append(h('h2', { text: title }), notBuilt(text));
};
