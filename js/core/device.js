// Device / browser capability detection. Everything here is measured from the
// running browser; nothing is assumed from the phone model name.

function probeWebGL2() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return { supported: false };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const info = {
      supported: true,
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      maxSamples: gl.getParameter(gl.MAX_SAMPLES),
      compressedTextures: {
        astc: !!gl.getExtension('WEBGL_compressed_texture_astc'),
        etc2: !!gl.getExtension('WEBGL_compressed_texture_etc'),
        s3tc: !!gl.getExtension('WEBGL_compressed_texture_s3tc'),
      },
      floatRenderTarget: !!gl.getExtension('EXT_color_buffer_float'),
    };
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return info;
  } catch (e) {
    return { supported: false, error: String(e) };
  }
}

// Ask the browser whether it can really encode the target configuration.
async function probeVideo(width, height, fps) {
  const out = { videoEncoder: 'VideoEncoder' in window, audioEncoder: 'AudioEncoder' in window, h264: null, vp9: null, aac: null, opus: null };
  if (out.videoEncoder) {
    const tryCfg = async (codec, hardwareAcceleration) => {
      try {
        const r = await VideoEncoder.isConfigSupported({ codec, width, height, framerate: fps, bitrate: 8_000_000, hardwareAcceleration });
        return !!r.supported;
      } catch { return false; }
    };
    // High profile L5.1 first, then Main L4.2 / Baseline (mobile encoders vary).
    const avc = ['avc1.640033', 'avc1.64002A', 'avc1.4D402A', 'avc1.42E01F'];
    for (const c of avc) {
      if (await tryCfg(c, 'no-preference')) {
        out.h264 = { codec: c, hardware: await tryCfg(c, 'prefer-hardware') };
        break;
      }
    }
    if (await tryCfg('vp09.00.40.08', 'no-preference')) out.vp9 = { codec: 'vp09.00.40.08' };
  }
  if (out.audioEncoder) {
    const aud = async (codec) => {
      try { return !!(await AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 })).supported; }
      catch { return false; }
    };
    out.aac = await aud('mp4a.40.2');
    out.opus = await aud('opus');
  }
  return out;
}

export async function storageInfo() {
  const info = { supported: !!(navigator.storage && navigator.storage.estimate), usage: null, quota: null, persisted: null };
  if (info.supported) {
    const e = await navigator.storage.estimate();
    info.usage = e.usage ?? null;
    info.quota = e.quota ?? null;
  }
  if (navigator.storage && navigator.storage.persisted) info.persisted = await navigator.storage.persisted();
  return info;
}

export async function requestPersistentStorage() {
  if (navigator.storage && navigator.storage.persist) return navigator.storage.persist();
  return false;
}

let cached = null;
export async function detectDevice(target = { width: 1920, height: 1080, fps: 60 }, force = false) {
  if (cached && !force) return cached;
  const ua = navigator.userAgent || '';
  const report = {
    userAgent: ua,
    isAndroid: /Android/i.test(ua),
    cores: navigator.hardwareConcurrency || null,
    // deviceMemory is capped/rounded by the browser (max 8) and absent on some browsers.
    deviceMemoryGB: navigator.deviceMemory || null,
    jsHeap: performance && performance.memory ? { limit: performance.memory.jsHeapSizeLimit, used: performance.memory.usedJSHeapSize } : null,
    webgl2: probeWebGL2(),
    video: await probeVideo(target.width, target.height, target.fps),
    storage: await storageInfo(),
    wakeLock: 'wakeLock' in navigator,
    serviceWorker: 'serviceWorker' in navigator,
    fileSystemAccess: 'showSaveFilePicker' in window,
    webShare: !!navigator.share,
    // Thermal state has no reliable web API; we do not pretend otherwise.
    thermal: 'unavailable',
    standalone: window.matchMedia('(display-mode: standalone)').matches,
  };
  report.mp4Possible = !!(report.video.h264 && report.video.aac); // muxer is added in Stage 8
  cached = report;
  return report;
}

export const fmtBytes = (n) => {
  if (n == null) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return n.toFixed(n >= 100 || i === 0 ? 0 : 1) + ' ' + u[i];
};
