// Babylon.js viewport wrapper (Stages 2–4 foundation).
// UI code talks only to this class; it never touches BABYLON directly.
//
// Babylon is loaded at runtime: first from ./vendor/ (offline-friendly, see README),
// then from the official CDN. The service worker caches whichever one succeeds.

const SOURCES = [
  ['./vendor/babylon.js', './vendor/babylonjs.loaders.min.js'],
  ['https://cdn.babylonjs.com/babylon.js', 'https://cdn.babylonjs.com/loaders/babylonjs.loaders.min.js'],
];

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { s.remove(); reject(new Error('Failed to load ' + src)); };
    document.head.appendChild(s);
  });
}

let loading = null;
export function loadBabylon() {
  if (window.BABYLON && window.BABYLON.GLTFFileLoader) return Promise.resolve(window.BABYLON);
  if (loading) return loading;
  loading = (async () => {
    let lastErr;
    for (const [core, loaders] of SOURCES) {
      try {
        if (!window.BABYLON) await loadScript(core);
        await loadScript(loaders);
        return window.BABYLON;
      } catch (e) { lastErr = e; }
    }
    throw new Error('Could not load Babylon.js (no vendored copy and the CDN is unreachable). ' + (lastErr ? lastErr.message : ''));
  })().catch((e) => { loading = null; throw e; });
  return loading;
}

// Lighting presets. Colours are linear-ish RGB triples; direction points from the sun to the scene.
export const LIGHT_PRESETS = {
  day:     { sky: [0.55, 0.75, 0.95], hemi: 0.75, ambient: [0.9, 0.95, 1.0], sun: 2.2, sunColor: [1.0, 0.97, 0.9],  dir: [-0.4, -1.0, -0.5],  fog: 0.0 },
  sunrise: { sky: [0.95, 0.65, 0.5],  hemi: 0.5,  ambient: [1.0, 0.85, 0.8], sun: 1.6, sunColor: [1.0, 0.7, 0.5],   dir: [-1.0, -0.35, -0.3], fog: 0.004 },
  sunset:  { sky: [0.9, 0.45, 0.3],   hemi: 0.45, ambient: [1.0, 0.7, 0.6],  sun: 1.5, sunColor: [1.0, 0.55, 0.3],  dir: [1.0, -0.3, 0.4],    fog: 0.004 },
  night:   { sky: [0.03, 0.04, 0.1],  hemi: 0.25, ambient: [0.35, 0.4, 0.7], sun: 0.5, sunColor: [0.6, 0.7, 1.0],   dir: [0.3, -1.0, 0.4],    fog: 0.0 },
};
const SHADOW_SIZES = { off: 0, low: 512, medium: 1024, high: 2048 };

export class Viewport {
  constructor(canvas) {
    this.canvas = canvas;
    this.engine = null;
    this.scene = null;
    this.imported = []; // { root, animationGroups, url }
    this._objectUrls = [];
    this._onVis = () => this._applyVisibility();
  }

  async init({ renderScale = 0.75, shadows = 'medium', lighting = 'day' } = {}) {
    const B = await loadBabylon();
    this.B = B;
    // WebGL2 is required; Babylon falls back to WebGL1 silently unless we check.
    this.engine = new B.Engine(this.canvas, false, {
      stencil: false,
      powerPreference: 'high-performance',
      // preserveDrawingBuffer stays false: the exporter (Stage 7/8) grabs frames
      // right after each render in the same task, which is cheaper on mobile.
      preserveDrawingBuffer: false,
    }, false);
    if (this.engine.webGLVersion < 2) {
      this.engine.dispose();
      throw new Error('WebGL2 is not available on this browser/device.');
    }
    this.setRenderScale(renderScale);

    const scene = (this.scene = new B.Scene(this.engine));
    scene.skipPointerMovePicking = true; // saves CPU on touch devices
    scene.autoClear = true;

    const cam = (this.camera = new B.ArcRotateCamera('cam', -Math.PI / 2, Math.PI / 2.6, 7, new B.Vector3(0, 1.1, 0), scene));
    cam.lowerRadiusLimit = 1.5;
    cam.upperRadiusLimit = 30;
    cam.wheelPrecision = 30;
    cam.pinchPrecision = 60;
    cam.panningSensibility = 1500;
    cam.minZ = 0.05;
    cam.attachControl(this.canvas, true);
    this._camHome = { alpha: cam.alpha, beta: cam.beta, radius: cam.radius, target: cam.target.clone() };

    this.hemi = new B.HemisphericLight('hemi', new B.Vector3(0, 1, 0), scene);
    this.sun = new B.DirectionalLight('sun', new B.Vector3(-0.4, -1, -0.5), scene);
    this.sun.position = new B.Vector3(8, 12, 8);
    this.sun.shadowMinZ = 1;
    this.sun.shadowMaxZ = 40;

    this._buildStage();
    this.setShadowQuality(shadows);
    this.setLighting(lighting);

    window.addEventListener('resize', this._resize = () => this.engine.resize());
    document.addEventListener('visibilitychange', this._onVis);
    this._applyVisibility();
  }

  // Neutral test stage: a floor plus two capsules. Purely for checking lighting,
  // shadows and camera before real GLB characters/environments are imported.
  _buildStage() {
    const B = this.B, scene = this.scene;
    const ground = B.MeshBuilder.CreateGround('ground', { width: 24, height: 24 }, scene);
    const gm = new B.StandardMaterial('groundMat', scene);
    gm.diffuseColor = new B.Color3(0.16, 0.16, 0.2);
    gm.specularColor = B.Color3.Black();
    ground.material = gm;
    ground.receiveShadows = true;
    ground.freezeWorldMatrix();
    this.ground = ground;

    this.stageMeshes = [ground];
    const mk = (name, x, color) => {
      const m = B.MeshBuilder.CreateCapsule(name, { height: 1.7, radius: 0.3 }, scene);
      m.position.set(x, 0.85, 0);
      const mat = new B.StandardMaterial(name + 'Mat', scene);
      mat.diffuseColor = B.Color3.FromHexString(color);
      mat.specularPower = 64;
      m.material = mat;
      this.stageMeshes.push(m);
      return m;
    };
    this.testA = mk('testA', -0.9, '#7c5cff');
    this.testB = mk('testB', 0.9, '#2ec4b6');
  }

  setLighting(name) {
    const p = LIGHT_PRESETS[name];
    if (!p || !this.scene) return;
    const B = this.B, scene = this.scene;
    scene.clearColor = new B.Color4(p.sky[0], p.sky[1], p.sky[2], 1);
    this.hemi.intensity = p.hemi;
    this.hemi.diffuse = new B.Color3(...p.ambient);
    this.hemi.groundColor = new B.Color3(p.ambient[0] * 0.3, p.ambient[1] * 0.3, p.ambient[2] * 0.3);
    this.sun.intensity = p.sun;
    this.sun.diffuse = new B.Color3(...p.sunColor);
    this.sun.direction = new B.Vector3(...p.dir).normalize();
    if (p.fog > 0) {
      scene.fogMode = B.Scene.FOGMODE_EXP2;
      scene.fogDensity = p.fog;
      scene.fogColor = new B.Color3(...p.sky);
    } else {
      scene.fogMode = B.Scene.FOGMODE_NONE;
    }
    this.lighting = name;
  }

  setShadowQuality(level) {
    const B = this.B;
    const size = SHADOW_SIZES[level];
    if (size === undefined) return;
    if (this.shadowGen) { this.shadowGen.dispose(); this.shadowGen = null; }
    this.shadowLevel = level;
    if (size === 0) return;
    const sg = new B.ShadowGenerator(size, this.sun);
    sg.useBlurExponentialShadowMap = true;
    sg.blurKernel = level === 'low' ? 8 : 16;
    sg.bias = 0.0005;
    this.shadowGen = sg;
    for (const m of this.stageMeshes) if (m !== this.ground) sg.addShadowCaster(m);
    for (const imp of this.imported) imp.root.getChildMeshes().forEach((m) => sg.addShadowCaster(m));
  }

  /** Preview resolution as a fraction of the screen's native pixels. */
  setRenderScale(scale) {
    this.renderScale = scale;
    // 1.0 = the screen's native pixels (CSS size x devicePixelRatio).
    // Lower values trade sharpness for speed. Level is an absolute divisor.
    const dpr = window.devicePixelRatio || 1;
    this.engine.setHardwareScalingLevel(1 / (dpr * scale));
    this.engine.resize();
  }

  resetCamera() {
    const c = this.camera, h = this._camHome;
    c.alpha = h.alpha; c.beta = h.beta; c.radius = h.radius; c.target.copyFrom(h.target);
  }

  /**
   * Import a binary glTF (.glb) chosen by the user. External-resource .gltf files
   * are not supported through a single file picker (they reference sibling files).
   */
  async loadGLB(file) {
    const B = this.B;
    if (!/\.glb$/i.test(file.name)) throw new Error('Only single-file .glb models can be imported here.');
    const url = URL.createObjectURL(file);
    this._objectUrls.push(url);
    const result = await B.SceneLoader.ImportMeshAsync('', '', url, this.scene, null, '.glb');
    const root = result.meshes[0];

    // Normalise to a ~1.7 unit height so different models line up on the stage.
    const bounds = root.getHierarchyBoundingVectors(true);
    const height = bounds.max.y - bounds.min.y;
    if (height > 0) {
      const s = 1.7 / height;
      root.scaling.scaleInPlace(s);
      root.position.y -= bounds.min.y * s;
    }
    result.animationGroups.forEach((g) => g.stop());

    const meshes = root.getChildMeshes();
    meshes.forEach((m) => { m.receiveShadows = true; if (this.shadowGen) this.shadowGen.addShadowCaster(m); });

    const morphTargets = [];
    for (const m of meshes) {
      const mtm = m.morphTargetManager;
      if (mtm) for (let i = 0; i < mtm.numTargets; i++) morphTargets.push(mtm.getTarget(i).name);
    }
    const info = {
      name: file.name,
      meshCount: meshes.length,
      triangles: meshes.reduce((n, m) => n + (m.getTotalIndices ? m.getTotalIndices() / 3 : 0), 0) | 0,
      skeletons: result.skeletons.length,
      animations: result.animationGroups.map((g) => ({ name: g.name, from: g.from, to: g.to })),
      morphTargets: [...new Set(morphTargets)],
      // Used to decide how to drive body/face animation for models without morph targets.
      meshNames: meshes.map((m) => m.name),
      materialNames: [...new Set(meshes.map((m) => (m.material ? m.material.name : null)).filter(Boolean))],
      boneNames: result.skeletons.length ? result.skeletons[0].bones.map((b) => b.name) : [],
    };
    this.imported.push({ root, animationGroups: result.animationGroups, url, info });
    return info;
  }

  clearImported() {
    for (const imp of this.imported) {
      imp.animationGroups.forEach((g) => g.dispose());
      imp.root.dispose(false, true);
    }
    this.imported = [];
  }

  stats() {
    const e = this.engine, s = this.scene;
    return {
      fps: e.getFps(),
      activeMeshes: s.getActiveMeshes().length,
      triangles: Math.round(s.getActiveIndices() / 3),
      width: e.getRenderWidth(),
      height: e.getRenderHeight(),
    };
  }

  // Stop rendering while the tab is hidden: saves battery and heat.
  _applyVisibility() {
    if (!this.engine) return;
    if (document.visibilityState === 'hidden') this.engine.stopRenderLoop();
    else this.engine.runRenderLoop(() => this.scene.render());
  }

  dispose() {
    window.removeEventListener('resize', this._resize);
    document.removeEventListener('visibilitychange', this._onVis);
    if (this.engine) { this.engine.stopRenderLoop(); }
    if (this.scene) this.scene.dispose();
    if (this.engine) this.engine.dispose();
    this._objectUrls.forEach((u) => URL.revokeObjectURL(u));
    this.engine = this.scene = null;
  }
}
