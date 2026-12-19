// Production-plan schema, validator and the request text handed to Claude.
// The validator is hand-written (no dependencies) and mirrors
// schema/production-plan.schema.json. It runs before any production begins.

export const SCHEMA_VERSION = '1.0';

export const ENVIRONMENT_PRESETS = [
  'japanese_city', 'school', 'classroom', 'bedroom', 'street', 'forest',
  'mountains', 'beach', 'futuristic_city', 'laboratory', 'fantasy_world', 'space',
];
export const TIME_OF_DAY = ['day', 'sunrise', 'sunset', 'night'];
export const WEATHER = ['clear', 'rain', 'snow', 'fog', 'clouds'];
export const TRANSITIONS = ['cut', 'fade', 'crossfade', 'fade_to_black', 'wipe'];
export const ACTION_TYPES = [
  'idle', 'walk', 'run', 'sit', 'stand', 'talk', 'turn', 'gesture',
  'attack', 'block', 'dodge', 'fall', 'wave', 'custom',
];
export const EXPRESSIONS = [
  'neutral', 'happy', 'sad', 'angry', 'surprised', 'afraid', 'disgusted', 'smug', 'determined',
];
export const CAMERA_MOVES = ['static', 'pan', 'tilt', 'dolly_in', 'dolly_out', 'orbit', 'track', 'handheld', 'crane'];
export const CAMERA_ANGLES = ['eye_level', 'low', 'high', 'over_shoulder', 'close_up', 'wide', 'dutch'];
export const AUDIO_TYPES = ['music', 'sfx', 'dialogue', 'ambience'];
export const ALLOWED_FPS = [24, 30, 60];

export function parseResolution(str) {
  const m = /^(\d{3,5})x(\d{3,5})$/.exec(String(str || ''));
  return m ? { width: +m[1], height: +m[2] } : null;
}
export const frameCount = (seconds, fps) => Math.round(seconds * fps);

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

/**
 * Validate a production plan.
 * @returns {{ok:boolean, errors:string[], warnings:string[]}}
 * Errors block production. Warnings are shown to the user but do not block.
 */
export function validatePlan(plan) {
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);
  const warn = (m) => warnings.push(m);

  if (!isObj(plan)) return { ok: false, errors: ['Plan must be a JSON object.'], warnings };

  // ---- episode ----
  const ep = plan.episode;
  if (!isObj(ep)) {
    err('episode: missing object.');
  } else {
    if (!isStr(ep.title)) err('episode.title: required string.');
    if (!isNum(ep.duration_seconds) || ep.duration_seconds <= 0 || ep.duration_seconds > 1800) {
      err('episode.duration_seconds: must be a number between 1 and 1800.');
    }
    if (!parseResolution(ep.resolution)) err('episode.resolution: must look like "1920x1080".');
    if (!ALLOWED_FPS.includes(ep.fps)) err(`episode.fps: must be one of ${ALLOWED_FPS.join(', ')}.`);
  }

  // ---- characters ----
  const charIds = new Set();
  if (!Array.isArray(plan.characters)) {
    err('characters: must be an array.');
  } else {
    plan.characters.forEach((c, i) => {
      const p = `characters[${i}]`;
      if (!isObj(c)) { err(`${p}: must be an object.`); return; }
      if (!isStr(c.id)) err(`${p}.id: required string.`);
      else if (charIds.has(c.id)) err(`${p}.id: duplicate id "${c.id}".`);
      else charIds.add(c.id);
      if (!isStr(c.name)) err(`${p}.name: required string.`);
    });
  }

  // ---- environments ----
  const envIds = new Set();
  if (!Array.isArray(plan.environments)) {
    err('environments: must be an array.');
  } else {
    plan.environments.forEach((e, i) => {
      const p = `environments[${i}]`;
      if (!isObj(e)) { err(`${p}: must be an object.`); return; }
      if (!isStr(e.id)) err(`${p}.id: required string.`);
      else if (envIds.has(e.id)) err(`${p}.id: duplicate id "${e.id}".`);
      else envIds.add(e.id);
      if (e.preset !== undefined && !ENVIRONMENT_PRESETS.includes(e.preset) && !isStr(e.asset)) {
        err(`${p}.preset: unknown preset "${e.preset}" (and no custom "asset" given).`);
      }
    });
  }

  // ---- scenes ----
  if (!Array.isArray(plan.scenes) || plan.scenes.length === 0) {
    err('scenes: must be a non-empty array.');
    return { ok: false, errors, warnings };
  }
  const sceneIds = new Set();
  let total = 0;
  plan.scenes.forEach((s, i) => {
    const p = `scenes[${i}]`;
    if (!isObj(s)) { err(`${p}: must be an object.`); return; }
    if (!isStr(s.scene_id)) err(`${p}.scene_id: required string.`);
    else if (sceneIds.has(s.scene_id)) err(`${p}.scene_id: duplicate "${s.scene_id}".`);
    else sceneIds.add(s.scene_id);

    const dur = s.duration_seconds;
    if (!isNum(dur) || dur <= 0) { err(`${p}.duration_seconds: must be a positive number.`); }
    else total += dur;
    const d = isNum(dur) ? dur : Infinity;

    if (!isStr(s.environment)) err(`${p}.environment: required string.`);
    else if (!envIds.has(s.environment) && !ENVIRONMENT_PRESETS.includes(s.environment)) {
      err(`${p}.environment: "${s.environment}" is not declared in environments[] nor a known preset.`);
    }
    if (s.time_of_day !== undefined && !TIME_OF_DAY.includes(s.time_of_day)) err(`${p}.time_of_day: one of ${TIME_OF_DAY.join(', ')}.`);
    if (s.weather !== undefined && !WEATHER.includes(s.weather)) err(`${p}.weather: one of ${WEATHER.join(', ')}.`);
    if (s.transition !== undefined && !TRANSITIONS.includes(s.transition)) err(`${p}.transition: one of ${TRANSITIONS.join(', ')}.`);

    const refChar = (id, where) => {
      if (!isStr(id)) err(`${where}: character id required.`);
      else if (!charIds.has(id)) err(`${where}: unknown character "${id}".`);
    };
    if (!Array.isArray(s.characters)) err(`${p}.characters: must be an array.`);
    else s.characters.forEach((c, j) => refChar(isObj(c) ? c.id : c, `${p}.characters[${j}]`));

    if (!isObj(s.camera)) err(`${p}.camera: must be an object.`);
    else {
      if (s.camera.move !== undefined && !CAMERA_MOVES.includes(s.camera.move)) err(`${p}.camera.move: one of ${CAMERA_MOVES.join(', ')}.`);
      if (s.camera.angle !== undefined && !CAMERA_ANGLES.includes(s.camera.angle)) err(`${p}.camera.angle: one of ${CAMERA_ANGLES.join(', ')}.`);
    }

    const timed = (arr, name, check) => {
      if (!Array.isArray(arr)) { err(`${p}.${name}: must be an array.`); return; }
      arr.forEach((it, j) => {
        const q = `${p}.${name}[${j}]`;
        if (!isObj(it)) { err(`${q}: must be an object.`); return; }
        if (!isNum(it.start) || it.start < 0) err(`${q}.start: number >= 0 (seconds from scene start).`);
        else if (it.start > d) err(`${q}.start: ${it.start}s is after the scene ends (${d}s).`);
        if (it.duration !== undefined) {
          if (!isNum(it.duration) || it.duration <= 0) err(`${q}.duration: must be a positive number.`);
          else if (isNum(it.start) && it.start + it.duration > d + 1e-6) warn(`${q}: runs past the end of the scene.`);
        }
        check(it, q);
      });
    };
    timed(s.actions, 'actions', (a, q) => {
      refChar(a.character, `${q}.character`);
      if (!ACTION_TYPES.includes(a.type)) err(`${q}.type: one of ${ACTION_TYPES.join(', ')}.`);
      if (a.expression !== undefined && !EXPRESSIONS.includes(a.expression)) err(`${q}.expression: one of ${EXPRESSIONS.join(', ')}.`);
    });
    timed(s.dialogue, 'dialogue', (a, q) => {
      refChar(a.character, `${q}.character`);
      if (!isStr(a.text)) err(`${q}.text: required string.`);
    });
    timed(s.audio, 'audio', (a, q) => {
      if (!AUDIO_TYPES.includes(a.type)) err(`${q}.type: one of ${AUDIO_TYPES.join(', ')}.`);
      if (a.volume !== undefined && (!isNum(a.volume) || a.volume < 0 || a.volume > 1)) err(`${q}.volume: number 0..1.`);
    });
  });

  if (isObj(ep) && isNum(ep.duration_seconds) && Math.abs(total - ep.duration_seconds) > 1) {
    warn(`Scene durations add up to ${total.toFixed(1)}s but episode.duration_seconds is ${ep.duration_seconds}s.`);
  }
  return { ok: errors.length === 0, errors, warnings };
}

/** Structured request object that describes what the user wants produced. */
export function buildProductionRequest(s) {
  return {
    request: 'create_production_plan',
    schema_version: SCHEMA_VERSION,
    anime_title: s.animeTitle,
    episode_title: s.episodeTitle,
    duration_seconds: s.durationSec,
    resolution: s.resolution,
    fps: s.fps,
    style: s.style,
    language: s.language,
    subtitles: s.subtitles,
    audio: s.audio,
    environments_available: ENVIRONMENT_PRESETS,
    script: s.script,
  };
}

/** Human-readable prompt the user can paste into Claude (manual workflow). */
export function buildClaudePrompt(s) {
  return `You are the planning stage of AnimeForge 3D. Convert the script below into ONE production plan, returned as a single JSON object and nothing else.

Rules:
- Output must match schema_version ${SCHEMA_VERSION} (structure listed below).
- Do NOT invent dialogue and do NOT change the story. Use only dialogue that appears in the script. If something is missing, leave it out and list it in a top-level "notes" array.
- Scene durations must add up to episode.duration_seconds (${s.durationSec}).
- All start/duration values are seconds relative to the start of the scene.
- Characters and environments referenced by scenes must be declared in the top-level arrays.
- Allowed environment presets: ${ENVIRONMENT_PRESETS.join(', ')}.
- time_of_day: ${TIME_OF_DAY.join(' | ')}; weather: ${WEATHER.join(' | ')}; transition: ${TRANSITIONS.join(' | ')}.
- action.type: ${ACTION_TYPES.join(' | ')}; expression: ${EXPRESSIONS.join(' | ')}.
- camera.angle: ${CAMERA_ANGLES.join(' | ')}; camera.move: ${CAMERA_MOVES.join(' | ')}.
- audio[].type: ${AUDIO_TYPES.join(' | ')}; volume 0..1.

Structure:
{
  "schema_version": "${SCHEMA_VERSION}",
  "episode": { "title": "${s.episodeTitle || 'Episode 1'}", "duration_seconds": ${s.durationSec}, "resolution": "${s.resolution}", "fps": ${s.fps} },
  "characters": [ { "id": "hero", "name": "…", "description": "…", "voice": "…" } ],
  "environments": [ { "id": "env_school", "preset": "school" } ],
  "scenes": [ {
    "scene_id": "scene_001", "duration_seconds": 30, "environment": "env_school",
    "time_of_day": "day", "weather": "clear", "transition": "fade",
    "characters": ["hero"],
    "camera": { "angle": "eye_level", "move": "dolly_in" },
    "actions":  [ { "character": "hero", "type": "walk", "start": 0, "duration": 5, "expression": "neutral" } ],
    "dialogue": [ { "character": "hero", "text": "…", "start": 6, "duration": 3 } ],
    "audio":    [ { "type": "music", "asset": "calm_theme", "start": 0, "volume": 0.5 } ]
  } ],
  "notes": []
}

Episode settings: ${s.durationSec}s, ${s.resolution} @ ${s.fps} FPS, style "${s.style}", language "${s.language}", subtitles ${s.subtitles.enabled ? 'on (' + s.subtitles.language + ')' : 'off'}.

TITLE: ${s.animeTitle || '(untitled)'} — ${s.episodeTitle || 'Episode 1'}

SCRIPT:
${s.script || '(paste script here)'}
`;
}
