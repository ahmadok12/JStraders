// JS Traders – interactive 3D broiler shed (three.js, loaded only when the section is near the viewport)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const root = document.getElementById('shed3d');
const stage = root.querySelector('.s3d-stage');
const status = root.querySelector('.s3d-status');
const startBtn = root.querySelector('.s3d-start');
const section = document.getElementById('shed-3d');
const caption = section.querySelector('.s3d-cap');
const chips = [...section.querySelectorAll('.s3d-chip')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V = 'v=1';

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe7ef);
scene.fog = new THREE.Fog(0xdfe7ef, 45, 90);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7452, 1.1));
const sun = new THREE.DirectionalLight(0xfff2dd, 1.6);
sun.position.set(10, 25, 12);
scene.add(sun);

// The shed is 36 m x 12 m. glTF axes: x = length, y = up, z = -width
const C = new THREE.Vector3(18, 0.6, -6);
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 3;
controls.maxDistance = 55;
controls.enabled = false;
controls.autoRotate = !reduce;
controls.autoRotateSpeed = 0.35;

// Camera presets: [camera position, look-at target]
const VIEWS = {
  overview: [[-3, 14, 13], [17, 0, -6]],
  feeding:  [[4.5, 2.6, -1.0], [12, 0.5, -3.4]],
  drinking: [[6, 1.7, -5.1], [13, 0.5, -6.2]],
  fans:     [[30, 2.3, -4], [36, 1.3, -6.5]],
  pads:     [[6.5, 2.3, -3.5], [0, 1.2, -7]],
};
camera.position.fromArray(VIEWS.overview[0]);
controls.target.fromArray(VIEWS.overview[1]);

// ---------- procedural textures (litter + wet honeycomb pad) ----------
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]); t.anisotropy = 4;
  return t;
}
const litterTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#9c7a4d'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    const l = 120 + Math.random() * 80 | 0;
    g.fillStyle = `rgba(${l + 40},${l + 10},${l - 40},${0.25 + Math.random() * 0.4})`;
    g.save(); g.translate(Math.random() * w, Math.random() * h); g.rotate(Math.random() * 6.3);
    g.fillRect(-3, -1, 3 + Math.random() * 6, 1 + Math.random() * 2); g.restore();
  }
}, [36, 12]);
const padTex = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#b98a4e'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#6e4a22'; g.lineWidth = 2.5;
  for (let i = -w; i < w * 2; i += 16) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
    g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke();
  }
}, [90, 14]);

// ---------- load ----------
const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
const loader = new GLTFLoader().setDRACOLoader(draco);
const blades = [];
let wallS = null, wallN = null;
let loaded = 0;
const progress = {};
function onProg(key) {
  return (e) => {
    if (e.lengthComputable) progress[key] = e.loaded / e.total;
    const p = Object.values(progress);
    status.textContent = `Loading 3D shed… ${Math.round(100 * p.reduce((a, b) => a + b, 0) / 2)}%`;
  };
}

const farmP = loader.loadAsync(`models/broiler-farm.glb?${V}`, onProg('farm')).then((g) => {
  g.scene.traverse((o) => {
    if (/^ConeFan_\d+_Blades$/.test(o.name)) blades.push(o);
    if (o.name === 'SM_SideWall_S') wallS = o;
    if (o.name === 'SM_SideWall_N') wallN = o;
    if (/^SM_Exterior/.test(o.name)) o.visible = false;
    if (!o.isMesh) return;
    const m = o.material;
    if (m.name === 'MAT_Litter') { m.map = litterTex; m.color.set(0xffffff); m.roughness = 0.95; }
    if (m.name === 'MAT_CoolingPadWet') { m.map = padTex; m.color.set(0xffffff); m.roughness = 0.3; }
    if (m.name === 'MAT_WallPanel') { m.side = THREE.DoubleSide; }
  });
  scene.add(g.scene);
});

const flockP = Promise.all([
  loader.loadAsync(`models/broiler.glb?${V}`, onProg('bird')),
  fetch(`models/flock.json?${V}`).then((r) => r.json()),
]).then(([g, d]) => {
  const n = d.length / 4;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const im = new THREE.InstancedMesh(geo, o.material, n);
    for (let i = 0; i < n; i++) {
      const [x, z, yaw, sc] = d.slice(i * 4, i * 4 + 4);
      im.setMatrixAt(i, m4.compose(p.set(x, 0, z), q.setFromAxisAngle(up, yaw), s.setScalar(sc)));
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    scene.add(im);
  });
});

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
  // dollhouse: hide a side wall while the camera is outside it
  if (wallS) wallS.visible = camera.position.z < 0;
  if (wallN) wallN.visible = camera.position.z > -12;
  renderer.render(scene, camera);
});
