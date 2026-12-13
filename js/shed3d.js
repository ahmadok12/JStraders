// JS Traders – interactive 3D broiler shed (three.js, loaded only when the section is near the viewport)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const root = document.getElementById('shed3d');
const section = document.getElementById('shed-3d');
const stage = root.querySelector('.s3d-stage');
const status = root.querySelector('.s3d-status');
const startBtn = root.querySelector('.s3d-start');
const caption = section.querySelector('.s3d-cap');
const chips = [...section.querySelectorAll('.s3d-chip')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V = 'v=2';

// Quality tier: phones/tablets get lighter shadows and no ambient-occlusion pass
const HIGH = !matchMedia('(pointer: coarse)').matches && innerWidth >= 760;

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: !HIGH, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, HIGH ? 2 : 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.25;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

// sky gradient background + haze
function gradientTex() {
  const c = document.createElement('canvas'); c.width = 2; c.height = 256;
  const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#8fb8dc'); gr.addColorStop(0.55, '#d7e6f2'); gr.addColorStop(1, '#eef2ee');
  g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
scene.background = gradientTex();
scene.fog = new THREE.Fog(0xe4ece9, 60, 140);

scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x8a6f48, 0.9));
const sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
sun.position.set(6, 22, 14);
sun.target.position.set(18, 0, -6);
scene.add(sun, sun.target);
sun.castShadow = true;
sun.shadow.mapSize.set(HIGH ? 4096 : 2048, HIGH ? 4096 : 2048);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 16, bottom: -16, near: 1, far: 70 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 3;

// The shed is 36 m x 12 m. glTF axes: x = length, y = up, z = -width
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 2.5;
controls.maxDistance = 60;
controls.enabled = false;
controls.autoRotate = !reduce;
controls.autoRotateSpeed = 0.35;

const VIEWS = {
  overview: [[-3, 14, 13], [17, 0, -6]],
  feeding:  [[4.5, 2.2, -1.2], [11, 0.4, -3.6]],
  drinking: [[6, 1.5, -5.0], [12, 0.4, -6.3]],
  fans:     [[30, 2.2, -4], [36, 1.3, -6.5]],
  pads:     [[6.5, 2.0, -3.5], [0, 1.1, -7]],
};
camera.position.fromArray(VIEWS.overview[0]);
controls.target.fromArray(VIEWS.overview[1]);

// ---------- post-processing (desktop): MSAA + ground-truth ambient occlusion ----------
let composer = null, gtao = null;
if (HIGH) {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  gtao = new GTAOPass(scene, camera, 1, 1);
  gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples: 12 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  gtao.blendIntensity = 0.9;
  composer.addPass(gtao);
  composer.addPass(new OutputPass());
}

// ---------- procedural textures ----------
function canvasTex(size, draw, rep, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
const rnd = Math.random;
// wood-shaving litter (colour + matching bump map)
function shavings(g, s, bump) {
  g.fillStyle = bump ? '#808080' : '#a7814f'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 9000; i++) {
    const l = rnd();
    g.fillStyle = bump ? (l > 0.5 ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.35)')
      : `rgba(${150 + l * 90 | 0},${115 + l * 80 | 0},${60 + l * 60 | 0},${0.35 + rnd() * 0.5})`;
    g.save(); g.translate(rnd() * s, rnd() * s); g.rotate(rnd() * 6.3);
    g.beginPath(); g.ellipse(0, 0, 2 + rnd() * 7, 0.8 + rnd() * 2, 0, 0, 6.3); g.fill(); g.restore();
  }
}
const litterMap = canvasTex(512, (g, s) => shavings(g, s, false), [24, 8]);
const litterBump = canvasTex(512, (g, s) => shavings(g, s, true), [24, 8], false);
// wet cellulose honeycomb pad
const padMap = canvasTex(256, (g, s) => {
  const gr = g.createLinearGradient(0, 0, 0, s);
  gr.addColorStop(0, '#9a6a35'); gr.addColorStop(1, '#c4955a');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
  g.strokeStyle = 'rgba(70,42,15,.75)'; g.lineWidth = 2;
  for (let i = -s; i < s * 2; i += 12) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + s * 0.7, s); g.stroke();
    g.beginPath(); g.moveTo(i, s); g.lineTo(i + s * 0.7, 0); g.stroke();
  }
}, [46, 1]);
// grass/gravel ground outside the shed
const groundMap = canvasTex(512, (g, s) => {
  g.fillStyle = '#9aa38a'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 14000; i++) {
    const l = rnd(); g.fillStyle = `rgba(${110 + l * 70 | 0},${120 + l * 60 | 0},${95 + l * 50 | 0},.5)`;
    g.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 3, 1 + rnd() * 3);
  }
}, [30, 30]);
const ground = new THREE.Mesh(new THREE.CircleGeometry(150, 64).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ map: groundMap, roughness: 1 }));
ground.position.set(18, -0.02, -6);
ground.receiveShadow = true;
scene.add(ground);
// concrete apron around the shed
const apron = new THREE.Mesh(new THREE.PlaneGeometry(44, 20).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0xb9bcbd, roughness: 0.85 }));
apron.position.set(18, -0.01, -6);
apron.receiveShadow = true;
scene.add(apron);

// ---------- load ----------
const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
const loader = new GLTFLoader().setDRACOLoader(draco);
const blades = [];
let wallS = null, wallN = null;
const progress = {};
function onProg(key) {
  return (e) => {
    if (e.lengthComputable) progress[key] = e.loaded / e.total;
    const p = Object.values(progress);
    status.textContent = `Loading 3D shed… ${Math.round(100 * p.reduce((a, b) => a + b, 0) / 3)}%`;
  };
}

// Turn every part that repeats (pans, nipples, hangers, cables…) into one InstancedMesh per
// geometry + material, so thousands of draw calls become a few dozen.
function instanceRepeats(model) {
  model.updateMatrixWorld(true);
  const groups = new Map();
  model.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    for (let p = o; p; p = p.parent) if (/^ConeFan_\d+_Blades$/.test(p.name) || /^SM_SideWall/.test(p.name)) return;
    const k = o.geometry.uuid + '|' + o.material.uuid;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(o);
  });
  for (const list of groups.values()) {
    if (list.length < 4) continue;
    const im = new THREE.InstancedMesh(list[0].geometry, list[0].material, list.length);
    list.forEach((o, i) => im.setMatrixAt(i, o.matrixWorld));
    list.forEach((o) => o.parent.remove(o));
    im.castShadow = true; im.receiveShadow = true;
    im.computeBoundingSphere();
    scene.add(im);
  }
}

const farmP = loader.loadAsync(`models/broiler-farm.glb?${V}`, onProg('farm')).then((g) => {
  g.scene.traverse((o) => {
    if (/^ConeFan_\d+_Blades$/.test(o.name)) blades.push(o);
    if (o.name === 'SM_SideWall_S') wallS = o;
    if (o.name === 'SM_SideWall_N') wallN = o;
    if (/^SM_Exterior/.test(o.name)) o.visible = false;
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const m = o.material;
    switch (m.name) {
      case 'MAT_Litter':
        Object.assign(m, { map: litterMap, bumpMap: litterBump, bumpScale: 1.5, roughness: 1, metalness: 0 });
        m.color.set(0xffffff); o.castShadow = false; break;
      case 'MAT_CoolingPadWet':
        Object.assign(m, { map: padMap, roughness: 0.35, metalness: 0 }); m.color.set(0xffffff); break;
      case 'MAT_WallPanel':
        m.side = THREE.DoubleSide; m.color.set(0xe9edf0); m.metalness = 0.35; m.roughness = 0.45; break;
      case 'MAT_GalvanizedSteel':
        m.color.set(0xd5dade); m.metalness = 0.9; m.roughness = 0.32; break;
      case 'MAT_RedPlastic':
        m.color.set(0xe8401c); m.roughness = 0.38; break;
      case 'MAT_WhitePlastic': case 'MAT_PVC':
        m.color.set(0xf3f3f0); m.roughness = 0.4; break;
    }
    m.needsUpdate = true;
  });
  scene.add(g.scene);
  instanceRepeats(g.scene);
});

// ---------- flock (instanced, two levels of detail, animated) ----------
const LOD_DIST = HIGH ? 16 : 11;
const MAX_HI = HIGH ? 500 : 220;
let flock = null;

function buildInstanced(gltf, n) {
  const out = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const mat = o.material;
    if (mat.name === 'MAT_Feathers') { mat.color.set(0xf6f3ec); mat.roughness = 0.85; }
    if (mat.name === 'MAT_Comb') { mat.color.set(0xd51f12); mat.roughness = 0.5; }
    const im = new THREE.InstancedMesh(geo, mat, n);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.castShadow = HIGH; im.receiveShadow = true;
    im.count = 0;
    scene.add(im);
    out.push(im);
  });
  return out;
}

const flockP = Promise.all([
  loader.loadAsync(`models/broiler-hi.glb?${V}`, onProg('hi')),
  loader.loadAsync(`models/broiler-lo.glb?${V}`, onProg('lo')),
  fetch(`models/flock.json?${V}`).then((r) => r.json()),
]).then(([hi, lo, d]) => {
  const n = d.length / 4;
  const f = {
    n, hi: buildInstanced(hi, n), lo: buildInstanced(lo, n),
    x: new Float32Array(n), z: new Float32Array(n), yaw: new Float32Array(n), s: new Float32Array(n),
    mode: new Uint8Array(n), timer: new Float32Array(n), head: new Float32Array(n), speed: new Float32Array(n),
    ph: new Float32Array(n),
  };
  for (let i = 0; i < n; i++) {
    f.x[i] = d[i * 4]; f.z[i] = d[i * 4 + 1]; f.yaw[i] = d[i * 4 + 2]; f.s[i] = d[i * 4 + 3];
    f.head[i] = f.yaw[i]; f.timer[i] = rnd() * 3; f.mode[i] = (rnd() * 3) | 0; f.ph[i] = rnd() * 10;
    f.speed[i] = 0.12 + rnd() * 0.18;
  }
  flock = f;
  updateFlock(0);
});

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YZX');
const _p = new THREE.Vector3(), _s = new THREE.Vector3();
const X0 = 0.9, X1 = 35.1, Z0 = -11.6, Z1 = -0.4;
function updateFlock(dt) {
  const f = flock; if (!f) return;
  const cx = camera.position.x, cz = camera.position.z, cy = camera.position.y;
  const lod2 = LOD_DIST * LOD_DIST;
  let nh = 0, nl = 0;
  for (let i = 0; i < f.n; i++) {
    // behaviour: 0 idle, 1 walk, 2 peck
    f.timer[i] -= dt;
    if (f.timer[i] <= 0) {
      const r = rnd();
      f.mode[i] = r < 0.35 ? 1 : r < 0.8 ? 2 : 0;
      f.timer[i] = f.mode[i] === 1 ? 1 + rnd() * 3 : 1.5 + rnd() * 3.5;
      if (f.mode[i] === 1) f.head[i] = f.yaw[i] + (rnd() - 0.5) * 2.4;
      if (f.mode[i] === 0) f.head[i] = f.yaw[i] + (rnd() - 0.5) * 0.9;
    }
    f.ph[i] += dt;
    f.yaw[i] += (f.head[i] - f.yaw[i]) * Math.min(1, dt * 3);   // turn smoothly
    let bob = 0, pitch = 0, roll = 0;
    const t = f.ph[i];
    if (f.mode[i] === 1) {
      const v = f.speed[i] * dt;
      f.x[i] += Math.cos(f.yaw[i]) * v;
      f.z[i] -= Math.sin(f.yaw[i]) * v;
      if (f.x[i] < X0 || f.x[i] > X1 || f.z[i] < Z0 || f.z[i] > Z1) {   // turn back at the walls
        f.x[i] = Math.min(X1, Math.max(X0, f.x[i])); f.z[i] = Math.min(Z1, Math.max(Z0, f.z[i]));
        f.head[i] = f.yaw[i] + Math.PI * (0.7 + rnd() * 0.6);
      }
      const step = t * 9;
      bob = Math.abs(Math.sin(step)) * 0.012;
      roll = Math.sin(step) * 0.07;                 // waddle
      pitch = -0.05 + Math.sin(step * 2) * 0.03;
    } else if (f.mode[i] === 2) {
      const k = Math.max(0, Math.sin(t * 7));       // peck at the litter
      pitch = -k * k * 0.5;
    } else {
      pitch = Math.sin(t * 1.3) * 0.03;             // standing, looking around
    }
    _e.set(roll, f.yaw[i], pitch);
    _q.setFromEuler(_e);
    _m.compose(_p.set(f.x[i], bob, f.z[i]), _q, _s.setScalar(f.s[i]));
    // level of detail: full mesh near the camera, light mesh further away
    const dx = f.x[i] - cx, dz = f.z[i] - cz;
    const near = dx * dx + dz * dz + cy * cy < lod2 && nh < MAX_HI;
    const set = near ? f.hi : f.lo;
    const idx = near ? nh++ : nl++;
    for (const im of set) im.setMatrixAt(idx, _m);
  }
  for (const im of f.hi) { im.count = nh; im.instanceMatrix.needsUpdate = true; }
  for (const im of f.lo) { im.count = nl; im.instanceMatrix.needsUpdate = true; }
}

Promise.all([farmP, flockP]).then(() => {
  root.classList.add('ready');
  status.textContent = '';
}).catch((err) => {
  console.error(err);
  status.textContent = 'The 3D view could not load on this device.';
  root.classList.add('failed');
});

// ---------- interaction ----------
let tween = null;
function goTo(key) {
  const [pos, tgt] = VIEWS[key];
  tween = { start: performance.now(), t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(...pos), t1: new THREE.Vector3(...tgt) };
  if (reduce) tween.start -= 5000;
  controls.autoRotate = false;
  chips.forEach((c) => c.setAttribute('aria-pressed', c.dataset.view === key));
  const chip = chips.find((c) => c.dataset.view === key);
  if (chip) caption.innerHTML = chip.dataset.cap;
}
chips.forEach((c) => c.addEventListener('click', () => { activate(); goTo(c.dataset.view); }));

function activate() {
  if (root.classList.contains('live')) return;
  root.classList.add('live');
  controls.enabled = true;
}
startBtn.addEventListener('click', activate);
stage.addEventListener('click', activate);
controls.addEventListener('start', () => { controls.autoRotate = false; tween = null; });

window.__shed3d = { get moving() { return !!tween; } };

// ---------- size + render loop (only while visible) ----------
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);
resize();

let visible = true;
new IntersectionObserver((es) => { visible = es[0].isIntersecting; }, { threshold: 0.01 }).observe(root);

const clock = new THREE.Clock();
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!visible) return;
  for (const b of blades) b.rotation.x -= dt * (reduce ? 2 : 14);
  if (tween) {
    tween.t = Math.min(1, (performance.now() - tween.start) / 1600);
    const k = ease(tween.t);
    camera.position.lerpVectors(tween.p0, tween.p1, k);
    controls.target.lerpVectors(tween.t0, tween.t1, k);
    if (tween.t >= 1) tween = null;
  }
  controls.update();
  if (wallS) wallS.visible = camera.position.z < 0;
  if (wallN) wallN.visible = camera.position.z > -12;
  updateFlock(reduce ? 0 : dt);
  if (composer) composer.render(); else renderer.render(scene, camera);
});
