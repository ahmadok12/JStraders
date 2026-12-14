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
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const root = document.getElementById('shed3d');
const section = document.getElementById('shed-3d');
const stage = root.querySelector('.s3d-stage');
const status = root.querySelector('.s3d-status');
const startBtn = root.querySelector('.s3d-start');
const caption = section.querySelector('.s3d-cap');
const chips = [...section.querySelectorAll('.s3d-chip')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V = 'v=8';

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
controls.minDistance = 0.6;
controls.maxDistance = 45;
controls.enabled = false;
controls.autoRotate = false;          // open on the inside view and hold still
controls.autoRotateSpeed = 0.35;

const VIEWS = {
  overview: [[3.4, 2.25, -3.7], [15, 0.3, -7.1]],
  aerial:   [[-3, 14, 13], [17, 0, -6]],
  feeding:  [[8.53, 1.08, -4.22], [8.53, 0.03, -4.72]],
  drinking: [[7.75, 0.4, -3.02], [8.5, 0.27, -3.4]],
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
  // Real broiler sheds run pans on the litter and nipples at beak height: lower both line types.
  const FEED_Z = [-2.1, -4.7, -7.3, -9.9];
  const LINE = /^(SM_Pan_|SM_FeedPipe_|SM_Hopper_|SM_EndCap_|SM_Motor_|clamp|SM_PVC_|SM_SupportPipe_|SM_Regulator_|SM_Nipple_|SM_Hanger_|roost_wire|cable)/;
  for (const o of g.scene.children) {
    if (!LINE.test(o.name)) continue;
    const feed = FEED_Z.some((z) => Math.abs(o.position.z - z) < 0.3);
    o.position.y -= feed ? FEED_DROP : DRINK_DROP;
  }
  g.scene.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  for (const o of g.scene.children) {
    if (/^SM_Pan_/.test(o.name)) pans.push(o.getWorldPosition(v).clone());
    if (/^SM_Nipple_/.test(o.name)) nipples.push(o.getWorldPosition(v).clone());
  }
  // the old nipple + cup model is replaced by the JS Traders saddle drinker built below
  for (const o of g.scene.children) if (/^SM_Hanger_/.test(o.name)) hangers.push(o.getWorldPosition(v).clone());
  g.scene.children.filter((o) => /^SM_(Nipple|Hanger)_/.test(o.name)).forEach((o) => g.scene.remove(o));
  scene.add(g.scene);
  instanceRepeats(g.scene);
  buildFeedAndWater();
  buildBranding().catch((e) => console.warn('branding', e));
});

// ---------- feed in the pans + water in the drip cups ----------
const FEED_DROP = 0.24, DRINK_DROP = 0.22;
const pans = [], nipples = [];
const B = -0.36;                    // pan bottom, relative to the feed pipe centre
const feedMap = canvasTex(256, (g, s) => {
  g.fillStyle = '#b48a4a'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2600; i++) {
    const l = rnd();
    g.fillStyle = `rgb(${170 + l * 70 | 0},${125 + l * 60 | 0},${55 + l * 40 | 0})`;
    g.beginPath(); g.arc(rnd() * s, rnd() * s, 1.5 + rnd() * 2.2, 0, 6.3); g.fill();
    g.fillStyle = 'rgba(60,35,10,.35)'; g.beginPath(); g.arc(rnd() * s, rnd() * s, 1, 0, 6.3); g.fill();
  }
}, [8, 2]);
const feedMat = new THREE.MeshStandardMaterial({ map: feedMap, bumpMap: feedMap, bumpScale: 2, roughness: 0.9, side: THREE.DoubleSide });
const waterMat = new THREE.MeshStandardMaterial({ color: 0xa9d4ee, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.72 });
const dropMat = new THREE.MeshStandardMaterial({ color: 0xd8eefa, roughness: 0.02, metalness: 0.2, transparent: true, opacity: 0.85, envMapIntensity: 2 });
let pellets = null, drops = null, splashes = null;
const pelletT = [], dropT = [];
const MAX_PELLETS = HIGH ? 900 : 360, MAX_DROPS = HIGH ? 260 : 110, FX_DIST = HIGH ? 15 : 10;

function buildFeedAndWater() {
  // feed mound: a ring of pellets between the distribution cone and the pan rim
  const ring = new THREE.LatheGeometry([
    new THREE.Vector2(0.172, B + 0.034), new THREE.Vector2(0.158, B + 0.046), new THREE.Vector2(0.135, B + 0.057),
    new THREE.Vector2(0.112, B + 0.068), new THREE.Vector2(0.095, B + 0.076),
  ].reverse(), 40);
  const feed = new THREE.InstancedMesh(ring, feedMat, pans.length);
  const m = new THREE.Matrix4();
  pans.forEach((p, i) => feed.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
  feed.receiveShadow = true; feed.computeBoundingSphere();
  scene.add(feed);
  // water in every drip cup
  buildDrinkers(m);
  buildHangers(m);
  buildInlets();
  const disc = new THREE.CircleGeometry(0.0205, 24).rotateX(-Math.PI / 2).scale(1.45, 1, 1);
  const water = new THREE.InstancedMesh(disc, waterMat, nipples.length);
  nipples.forEach((p, i) => water.setMatrixAt(i, m.makeTranslation(p.x + CUP_X, p.y + WATER_Y, p.z)));
  water.computeBoundingSphere();
  scene.add(water);
  // moving pellets, falling drops, splash rings (only near the camera)
  pellets = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.0045, 0), feedMat, MAX_PELLETS);
  drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0036, 10, 8), dropMat, MAX_DROPS);
  splashes = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.08, 4, 20).rotateX(Math.PI / 2), waterMat, MAX_DROPS);
  for (const im of [pellets, drops, splashes]) {
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0; scene.add(im);
  }
  for (let i = 0; i < pans.length * 8; i++) pelletT.push(rnd());
  for (let i = 0; i < nipples.length; i++) dropT.push(rnd());
}

const _fm = new THREE.Matrix4(), _fq = new THREE.Quaternion(), _fp = new THREE.Vector3(), _fs = new THREE.Vector3();
function updateFX(dt) {
  if (!pellets) return;
  const cx = camera.position.x, cz = camera.position.z, cy = camera.position.y;
  const d2 = FX_DIST * FX_DIST;
  feedMap.offset.y -= dt * 0.03;                       // feed surface creeping outward
  // pellets sliding out from under the cone onto the feed ring
  let n = 0;
  for (let i = 0; i < pans.length && n < MAX_PELLETS; i++) {
    const p = pans[i], dx = p.x - cx, dz = p.z - cz;
    if (dx * dx + dz * dz + cy * cy > d2) continue;
    for (let k = 0; k < 8 && n < MAX_PELLETS; k++) {
      const j = i * 8 + k;
      pelletT[j] = (pelletT[j] + dt * 0.45) % 1;
      const t = pelletT[j], a = j * 2.399;
      const r = 0.112 + t * 0.055, y = B + 0.071 - t * 0.03;
      _fq.setFromAxisAngle(_fp.set(0.3, 1, 0.2).normalize(), t * 9 + j);
      pellets.setMatrixAt(n++, _fm.compose(_fp.set(p.x + Math.cos(a) * r, p.y + y, p.z + Math.sin(a) * r), _fq, _fs.setScalar(t < 0.9 ? 1 : (1 - t) * 10)));
    }
  }
  pellets.count = n; pellets.instanceMatrix.needsUpdate = true;
  // drops: form on the pin, fall into the cup, splash
  let nd = 0, ns = 0;
  _fq.identity();
  for (let i = 0; i < nipples.length && nd < MAX_DROPS; i++) {
    const p = nipples[i], dx = p.x - cx, dz = p.z - cz;
    if (dx * dx + dz * dz + cy * cy > d2) continue;
    const busy = drinkUse[i] > 0;
    dropT[i] = (dropT[i] + dt * (busy ? 1.6 : 0.45) * (0.8 + (i % 7) * 0.06)) % 1;
    const t = dropT[i];
    if (t < 0.6) {                                    // drop swelling on the pin
      const s = 0.4 + t / 0.6 * 0.8;
      drops.setMatrixAt(nd++, _fm.compose(_fp.set(p.x, p.y + PIN_Y - 0.002 - s * 0.003, p.z), _fq, _fs.set(s, s * 1.25, s)));
    } else if (t < 0.78) {                            // falling
      const u = (t - 0.6) / 0.18;
      drops.setMatrixAt(nd++, _fm.compose(_fp.set(p.x, p.y + PIN_Y - 0.006 - u * u * (PIN_Y - 0.006 - WATER_Y), p.z), _fq, _fs.set(0.9, 1.6, 0.9)));
    } else {                                          // ring spreading on the water
      const u = (t - 0.78) / 0.22;
      splashes.setMatrixAt(ns++, _fm.compose(_fp.set(p.x, p.y + WATER_Y + 0.0005, p.z), _fq, _fs.set(0.004 + u * 0.018, 0.005 + 0.04 * (1 - u), 0.004 + u * 0.018)));
    }
  }
  drops.count = nd; drops.instanceMatrix.needsUpdate = true;
  splashes.count = ns; splashes.instanceMatrix.needsUpdate = true;
}

// ---------- nipple drinker: red saddle clamp, yellow nipple with steel pin, side-arm oval drip cup ----------
// Coordinates are relative to the centre of the square water pipe; the pipe runs along x.
const PIN_Y = -0.045, WATER_Y = -0.0865, CUP_X = 0.012;
const hangers = [];
function buildDrinkers(m) {
  const red = new THREE.MeshStandardMaterial({ color: 0xe8401c, roughness: 0.36, side: THREE.DoubleSide });
  const redDark = new THREE.MeshStandardMaterial({ color: 0x8e2209, roughness: 0.5 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf4c01a, roughness: 0.32 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xd9dde0, metalness: 1, roughness: 0.25 });
  const at = (geo, x, y, z) => geo.translate(x, y, z);
  // saddle clamp around the pipe
  const saddle = at(new THREE.BoxGeometry(0.034, 0.036, 0.031), 0.006, 0.004, 0);
  // curved web from the saddle down to the arm
  const web = new THREE.Shape();
  web.moveTo(0.016, -0.0139); web.lineTo(0.0425, -0.0139); web.lineTo(0.0425, -0.031); web.lineTo(0.0355, -0.031);
  web.quadraticCurveTo(0.033, -0.017, 0.016, -0.0139);
  const webGeo = new THREE.ExtrudeGeometry(web, { depth: 0.009, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.0045);
  // arm down to the cup
  const arm = at(new THREE.BoxGeometry(0.0065, 0.056, 0.0085), 0.039, -0.058, 0);
  // oval cup (a bowl stretched along the pipe)
  const cup = new THREE.LatheGeometry([
    [0, -0.094], [0.016, -0.0935], [0.021, -0.0905], [0.0238, -0.084], [0.0252, -0.075], [0.026, -0.068], [0.0272, -0.0675],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 32).scale(1.45, 1, 1).translate(CUP_X, 0, 0);
  const redGeo = mergeGeometries([saddle, webGeo, arm, cup].map((g2) => g2.toNonIndexed()));
  redGeo.computeVertexNormals();
  const slot = at(new THREE.BoxGeometry(0.012, 0.0015, 0.009), 0.006, 0.0222, 0);
  // yellow nipple body: collar, hex body, tapered tip
  const yellowGeo = mergeGeometries([
    at(new THREE.CylinderGeometry(0.0057, 0.0057, 0.003, 16), 0, -0.0145, 0),
    at(new THREE.CylinderGeometry(0.0049, 0.0049, 0.016, 6), 0, -0.0235, 0),
    at(new THREE.CylinderGeometry(0.0028, 0.0045, 0.004, 14), 0, -0.0335, 0),
  ].map((g2) => g2.toNonIndexed()));
  const pin = at(new THREE.CylinderGeometry(0.0011, 0.0011, 0.0115, 8), 0, PIN_Y + 0.0057, 0);
  for (const [geo, mat] of [[redGeo, red], [slot, redDark], [yellowGeo, yellow], [pin, steel]]) {
    const im = new THREE.InstancedMesh(geo, mat, nipples.length);
    nipples.forEach((p, i) => im.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
    scene.add(im);
  }
}

// ---------- line hanger: flat clip with a pointed top, round hole for the support pipe,
// square hole for the water pipe and a split down the middle (origin = water pipe centre) ----------
function buildHangers(m) {
  const o = new THREE.Shape();                         // outline in (across the line, up)
  o.moveTo(-0.022, -0.023); o.lineTo(0.022, -0.023);
  o.lineTo(0.022, 0.038); o.quadraticCurveTo(0.026, 0.05, 0.025, 0.066);
  o.lineTo(0.0075, 0.142); o.lineTo(-0.0075, 0.142); o.lineTo(-0.025, 0.066);
  o.quadraticCurveTo(-0.026, 0.05, -0.022, 0.038); o.lineTo(-0.022, -0.023);
  const round = new THREE.Path(); round.absarc(0, 0.065, 0.0166, 0, Math.PI * 2, true);
  const square = new THREE.Path();
  square.moveTo(-0.0125, -0.0125); square.lineTo(-0.0125, 0.0125); square.lineTo(0.0125, 0.0125); square.lineTo(0.0125, -0.0125); square.lineTo(-0.0125, -0.0125);
  const slitA = new THREE.Path();                    // the split above the round hole
  slitA.moveTo(-0.0008, 0.0845); slitA.lineTo(-0.0008, 0.138); slitA.lineTo(0.0008, 0.138); slitA.lineTo(0.0008, 0.0845); slitA.lineTo(-0.0008, 0.0845);
  const slitB = new THREE.Path();                    // and between the two holes
  slitB.moveTo(-0.0008, 0.0145); slitB.lineTo(-0.0008, 0.0465); slitB.lineTo(0.0008, 0.0465); slitB.lineTo(0.0008, 0.0145); slitB.lineTo(-0.0008, 0.0145);
  o.holes.push(round, square, slitA, slitB);
  const geo = new THREE.ExtrudeGeometry(o, { depth: 0.011, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0009, bevelSegments: 2, curveSegments: 24 })
    .translate(0, 0, -0.0055).rotateY(-Math.PI / 2);  // plate stands across the line, pipes pass through it
  const mat = new THREE.MeshStandardMaterial({ color: 0xe8401c, roughness: 0.36 });
  const im = new THREE.InstancedMesh(geo, mat, hangers.length);
  hangers.forEach((p, i) => im.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
  im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
  scene.add(im);
}

// ---------- side-wall air inlets: black box frame, bottom-hinged flap tipped inward, control cable ----------
// Built in wall-local space (x along the wall, y up, z into the shed), then mirrored onto both side walls.
function buildInlets() {
  if (!wallS || !wallN) return;
  const W = 0.6, H = 0.32, D = 0.1, Y = 1.86;
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
  const frame = mergeGeometries([
    box(W + 0.06, 0.03, D, 0, H / 2 + 0.015, D / 2), box(W + 0.06, 0.03, D, 0, -H / 2 - 0.015, D / 2),   // tunnel
    box(0.03, H, D, -W / 2 - 0.015, 0, D / 2), box(0.03, H, D, W / 2 + 0.015, 0, D / 2),
    box(W + 0.12, 0.03, 0.016, 0, H / 2 + 0.045, D), box(W + 0.12, 0.03, 0.016, 0, -H / 2 - 0.045, D),    // flange
    box(0.03, H + 0.12, 0.016, -W / 2 - 0.045, 0, D), box(0.03, H + 0.12, 0.016, W / 2 + 0.045, 0, D),
    box(0.04, 0.05, 0.05, -W / 2 + 0.06, -H / 2 - 0.07, 0.07), box(0.04, 0.05, 0.05, W / 2 - 0.06, -H / 2 - 0.07, 0.07), // cable guides
  ]);
  // flap hinged along its bottom edge, top tipped 38° into the shed
  const flap = new THREE.BoxGeometry(W - 0.02, H - 0.01, 0.01).translate(0, (H - 0.01) / 2, 0)
    .rotateX(0.66).translate(0, -H / 2 + 0.005, D).toNonIndexed();
  const blackGeo = mergeGeometries([frame, flap]);
  const back = new THREE.PlaneGeometry(W, H).translate(0, 0, 0.004);                  // the opening, outside light behind the mesh
  const rope = mergeGeometries([                                                     // rope from flap top down to the pulley
    new THREE.CylinderGeometry(0.0025, 0.0025, 0.42, 6).translate(0, 0, 0).rotateX(-0.42).translate(0, -0.03, D + 0.13).toNonIndexed(),
    new THREE.CylinderGeometry(0.0025, 0.0025, 0.42, 6).translate(0.012, 0, 0).rotateX(-0.42).translate(0, -0.03, D + 0.13).toNonIndexed(),
  ]);
  const pulley = new THREE.CylinderGeometry(0.018, 0.018, 0.014, 16).rotateX(Math.PI / 2).translate(0, -H / 2 - 0.1, 0.1);
  const black = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.42 });
  const backMat = new THREE.MeshStandardMaterial({ color: 0xb8c4cc, roughness: 1, emissive: 0x9fb0bb, emissiveIntensity: 0.35, map: canvasTex(64, (g, s2) => {
    g.fillStyle = '#c9d3da'; g.fillRect(0, 0, s2, s2); g.strokeStyle = 'rgba(30,30,30,.7)'; g.lineWidth = 2;
    for (let i = 0; i <= s2; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, s2); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(s2, i); g.stroke(); }
  }, [6, 3]) });
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.8 });
  const xs = [];
  for (let x = 2.2; x < 34.6; x += 2.4) xs.push(x);
  const q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), mtx = new THREE.Matrix4();
  for (const [wall, z, yaw] of [[wallN, -12 + 0.002, 0], [wallS, -0.002, Math.PI]]) {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    for (const [geo, mat] of [[blackGeo, black], [back, backMat], [rope, ropeMat], [pulley, black]]) {
      const im = new THREE.InstancedMesh(geo, mat, xs.length);
      xs.forEach((x, i) => im.setMatrixAt(i, mtx.compose(new THREE.Vector3(x, Y, z), q, one)));
      im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
      wall.add(im);
    }
    // control cable running the length of the wall, through the pulleys
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 33.5, 6).rotateZ(Math.PI / 2), ropeMat);
    cable.position.set(18.4, Y - H / 2 - 0.1, z + (yaw ? -0.11 : 0.11));
    wall.add(cable);
  }
}

// ---------- JS Traders branding: wall banners, hopper plates and an outdoor signboard ----------
async function buildBranding() {
  const logo = new Image();
  logo.src = 'images/logo-js-clear.png';
  await logo.decode();
  try { await Promise.all([document.fonts.load('700 100px Oswald'), document.fonts.load('600 40px Inter')]); } catch (e) { /* fall back to system fonts */ }
  const HEAD = "'Oswald','Arial Narrow',sans-serif", BODY = "'Inter',system-ui,sans-serif";
  const tex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  };
  const stripe = (g, w, h, y, hh) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, '#1a9fe3'); gr.addColorStop(1, '#1c74c4');
    g.fillStyle = gr; g.fillRect(0, y, w, hh);
  };
  // long wall banner: logo | JS TRADERS | tagline | website
  const banner = tex(2048, 200, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    stripe(g, w, h, h - 16, 16);
    const lh = h * 0.8, lw = lh * logo.width / logo.height;
    g.drawImage(logo, 40, (h - 16 - lh) / 2, lw, lh);
    g.fillStyle = '#0b1a2c'; g.font = `700 ${h * 0.5}px ${HEAD}`; g.textBaseline = 'middle';
    g.fillText('JS TRADERS', 70 + lw, h * 0.45);
    const x2 = 90 + lw + g.measureText('JS TRADERS').width;
    g.fillStyle = '#c7d3df'; g.fillRect(x2, h * 0.2, 3, h * 0.5);
    // website on the right, tagline shrunk to fit the space in between
    g.textAlign = 'right'; g.fillStyle = '#5b6b7d'; g.font = `600 ${h * 0.17}px ${BODY}`;
    g.fillText('jstradersokr.shop', w - 40, h * 0.45);
    const room = w - 40 - g.measureText('jstradersokr.shop').width - 50 - (x2 + 30);
    g.textAlign = 'left'; g.fillStyle = '#1c74c4';
    const tag = 'We Sell Quality  ·  Poultry Equipment & Parts  ·  Okara';
    let fs = h * 0.2;
    do { g.font = `600 ${fs}px ${BODY}`; fs -= 1; } while (g.measureText(tag).width > room && fs > 10);
    g.fillText(tag, x2 + 30, h * 0.45);
  });
  // logo plate for the hoppers
  const plate = tex(256, 360, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(0, 0, w, h, 24); g.fill();
    const lw = w * 0.72, lh = lw * logo.height / logo.width;
    g.drawImage(logo, (w - lw) / 2, 22, lw, lh);
    stripe(g, w, h, h - 14, 14);
  });
  // outdoor signboard
  const board = tex(1024, 480, (g, w, h) => {
    g.fillStyle = '#0b1a2c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(24, 24, 300, h - 48, 22); g.fill();
    const lw = 220, lh = lw * logo.height / logo.width;
    g.drawImage(logo, 24 + (300 - lw) / 2, (h - lh) / 2, lw, lh);
    g.textBaseline = 'alphabetic'; g.fillStyle = '#ffffff';
    g.font = `700 118px ${HEAD}`; g.fillText('JS TRADERS', 360, 150);
    g.fillStyle = '#1cbcfc'; g.font = `600 40px ${BODY}`; g.fillText('We Sell Quality', 364, 205);
    g.fillStyle = '#e3f5fd'; g.font = `500 34px ${BODY}`;
    g.fillText('Ventilation · Drinking · Feeding', 364, 280);
    g.fillText('Controllers · Air Coolers · Spare Parts', 364, 325);
    g.fillStyle = '#ffffff'; g.font = `600 36px ${BODY}`;
    g.fillText('+92 303 944 7337', 364, 410);
    g.fillStyle = '#1cbcfc'; g.fillText('jstradersokr.shop', 690, 410);
    stripe(g, w, h, h - 14, 14);
  });
  const signMat = (t) => new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide });
  const add = (parent, t, w, h, pos, normal) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMat(t));
    m.position.copy(pos); m.lookAt(pos.clone().add(normal));
    m.receiveShadow = true;
    parent.add(m); return m;
  };
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  // above the fans and above the cooling pads
  add(scene, banner, 6.2, 0.6, V3(35.95, 2.4, -6), V3(-1, 0, 0));
  add(scene, banner, 3.7, 0.36, V3(0.24, 2.5, -6), V3(1, 0, 0));
  // along both side walls (children of the walls, so they hide with them in the cut-away view)
  for (const x of [7, 18, 29]) {
    if (wallN) add(wallN, banner, 3.7, 0.36, V3(x, 2.46, -11.96), V3(0, 0, 1));
    if (wallS) add(wallS, banner, 3.7, 0.36, V3(x, 2.46, -0.04), V3(0, 0, -1));
  }
  // logo plate on the sloping front face of each hopper
  const tilt = Math.atan(0.17 / 0.52);
  for (const z of [-2.1, -4.7, -7.3, -9.9]) {
    add(scene, plate, 0.19, 0.27, V3(1.7 + 0.262, 0.62 - FEED_DROP + 0.43, z), V3(Math.cos(tilt), -Math.sin(tilt), 0));
  }
  // outdoor signboard on two galvanised posts, facing the approach to the shed
  const sign = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 0.85, roughness: 0.35 });
  for (const px of [-1.35, 1.35]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 12), postMat);
    post.position.set(px, 1.3, -0.04); post.castShadow = true; sign.add(post);
  }
  const face = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.5, 0.06), [postMat, postMat, postMat, postMat, signMat(board), postMat]);
  face.position.y = 1.85; face.castShadow = true; sign.add(face);
  sign.position.set(3.4, 0, 2.6);
  sign.lookAt(-3, 0, 13);
  scene.add(sign);
}

// ---------- flock (instanced, two levels of detail, animated) ----------
// Each bird is roaming (idle / walk / peck the litter), walking to a free place at a pan or
// nipple, eating or drinking there, or walking away again afterwards.
const LOD_DIST = HIGH ? 16 : 11;
const MAX_HI = HIGH ? 500 : 220;
const IDLE = 0, WALK = 1, PECK = 2, SEEK = 3, EAT = 4, DRINK = 5;
let flock = null;
let slots = [];                 // places a bird can eat or drink: {x, z, yaw, kind, ref, bird}
let drinkUse = [];              // birds currently drinking at each nipple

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
    ph: new Float32Array(n), slot: new Int32Array(n).fill(-1),
  };
  for (let i = 0; i < n; i++) {
    f.x[i] = d[i * 4]; f.z[i] = d[i * 4 + 1]; f.yaw[i] = d[i * 4 + 2]; f.s[i] = d[i * 4 + 3];
    f.head[i] = f.yaw[i]; f.timer[i] = rnd() * 3; f.mode[i] = (rnd() * 3) | 0; f.ph[i] = rnd() * 10;
    f.speed[i] = 0.16 + rnd() * 0.18;
  }
  return f;
});

// Feeding and drinking places, then put part of the flock straight into them
function initRoles(f) {
  const EAT_R = 0.33, DRINK_OFF = 0.19;
  pans.forEach((p, pi) => {
    for (let k = 0; k < 4; k++) {
      const th = Math.PI / 4 + k * Math.PI / 2 + (rnd() - 0.5) * 0.4;     // diagonals, clear of the feed pipe
      slots.push({ x: p.x + Math.cos(th) * EAT_R, z: p.z + Math.sin(th) * EAT_R, yaw: Math.PI - th, kind: EAT, ref: pi, bird: -1 });
    }
  });
  nipples.forEach((p, ni) => {
    for (const side of [1, -1]) slots.push({ x: p.x, z: p.z + side * DRINK_OFF, yaw: side * Math.PI / 2, kind: DRINK, ref: ni, bird: -1 });
  });
  drinkUse = new Array(nipples.length).fill(0);
  const order = [...Array(f.n).keys()].sort(() => rnd() - 0.5);
  let b = 0;
  for (let si = 0; si < slots.length && b < f.n; si++) {
    const fill = slots[si].kind === EAT ? 0.6 : 0.22;
    if (rnd() < fill) occupy(f, order[b++], si, true);
  }
}
function occupy(f, i, si, place) {
  const sl = slots[si];
  sl.bird = i; f.slot[i] = si;
  if (place) { f.x[i] = sl.x; f.z[i] = sl.z; f.yaw[i] = f.head[i] = sl.yaw; }
  f.mode[i] = place ? sl.kind : SEEK;
  f.timer[i] = place ? 6 + rnd() * 40 : 15;
  if (place && sl.kind === DRINK) drinkUse[sl.ref]++;
}
function release(f, i) {
  const si = f.slot[i]; if (si < 0) return;
  const sl = slots[si];
  if (f.mode[i] === DRINK) drinkUse[sl.ref]--;
  sl.bird = -1; f.slot[i] = -1;
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YZX');
const _p = new THREE.Vector3(), _s = new THREE.Vector3();
const X0 = 0.9, X1 = 35.1, Z0 = -11.6, Z1 = -0.4;
function updateFlock(dt) {
  const f = flock; if (!f) return;
  const cx = camera.position.x, cz = camera.position.z, cy = camera.position.y;
  const lod2 = LOD_DIST * LOD_DIST;
  let nh = 0, nl = 0;
  for (let i = 0; i < f.n; i++) {
    let mode = f.mode[i];
    f.timer[i] -= dt;
    f.ph[i] += dt;
    if (f.timer[i] <= 0) {
      if (mode === EAT || mode === DRINK) {          // done: turn round and wander off
        release(f, i);
        mode = WALK; f.timer[i] = 2 + rnd() * 3;
        f.head[i] = f.yaw[i] + Math.PI + (rnd() - 0.5) * 1.2;
      } else if (mode === SEEK) {                    // gave up
        release(f, i); mode = IDLE; f.timer[i] = 1 + rnd() * 2;
      } else {
        // sometimes head for a free place nearby, otherwise keep roaming
        let picked = -1;
        if (rnd() < 0.12 && slots.length) {
          let best = 36;                             // within 6 m
          for (let k = 0; k < 24; k++) {
            const si = (rnd() * slots.length) | 0, sl = slots[si];
            if (sl.bird >= 0) continue;
            const dd = (sl.x - f.x[i]) ** 2 + (sl.z - f.z[i]) ** 2;
            if (dd < best) { best = dd; picked = si; }
          }
        }
        if (picked >= 0) { occupy(f, i, picked, false); mode = SEEK; }
        else {
          const r = rnd();
          mode = r < 0.4 ? WALK : r < 0.8 ? PECK : IDLE;
          f.timer[i] = mode === WALK ? 1 + rnd() * 3 : 1.5 + rnd() * 3.5;
          if (mode === WALK) f.head[i] = f.yaw[i] + (rnd() - 0.5) * 2.4;
          if (mode === IDLE) f.head[i] = f.yaw[i] + (rnd() - 0.5) * 0.9;
        }
      }
      f.mode[i] = mode;
    }
    let bob = 0, pitch = 0, roll = 0;
    const t = f.ph[i];
    if (mode === SEEK) {
      const sl = slots[f.slot[i]];
      const dx = sl.x - f.x[i], dz = sl.z - f.z[i], dist = Math.hypot(dx, dz);
      if (dist < 0.04) {                             // arrived: settle in and start eating/drinking
        f.x[i] = sl.x; f.z[i] = sl.z; f.head[i] = f.yaw[i] + wrap(sl.yaw - f.yaw[i]);
        mode = f.mode[i] = sl.kind; f.timer[i] = 8 + rnd() * 35;
        if (sl.kind === DRINK) drinkUse[sl.ref]++;
      } else {
        f.head[i] = f.yaw[i] + wrap(Math.atan2(-dz, dx) - f.yaw[i]);
        const v = Math.min(dist, f.speed[i] * 1.2 * dt);
        f.x[i] += Math.cos(f.yaw[i]) * v; f.z[i] -= Math.sin(f.yaw[i]) * v;
        const step = t * 10;
        bob = Math.abs(Math.sin(step)) * 0.012; roll = Math.sin(step) * 0.07; pitch = -0.06;
      }
    }
    f.yaw[i] += (f.head[i] - f.yaw[i]) * Math.min(1, dt * 4);   // turn smoothly
    if (mode === WALK) {
      const v = f.speed[i] * dt;
      f.x[i] += Math.cos(f.yaw[i]) * v;
      f.z[i] -= Math.sin(f.yaw[i]) * v;
      if (f.x[i] < X0 || f.x[i] > X1 || f.z[i] < Z0 || f.z[i] > Z1) {   // turn back at the walls
        f.x[i] = Math.min(X1, Math.max(X0, f.x[i])); f.z[i] = Math.min(Z1, Math.max(Z0, f.z[i]));
        f.head[i] = f.yaw[i] + Math.PI * (0.7 + rnd() * 0.6);
      }
      const step = t * 9;
      bob = Math.abs(Math.sin(step)) * 0.012;
      roll = Math.sin(step) * 0.07;                  // waddle
      pitch = -0.05 + Math.sin(step * 2) * 0.03;
    } else if (mode === PECK) {
      const k = Math.max(0, Math.sin(t * 7));        // peck at the litter
      pitch = -k * k * 0.5;
    } else if (mode === EAT) {
      const k = Math.max(0, Math.sin(t * 6.5 + i));  // head down into the pan, pecking feed
      pitch = -0.32 - k * k * 0.3;
      roll = Math.sin(t * 0.7 + i) * 0.03;
    } else if (mode === DRINK) {
      const k = Math.max(0, Math.sin(t * 4 + i));    // neck stretched up, pecking the nipple pin
      pitch = 0.32 + k * 0.08;
      bob = k * 0.006;
    } else if (mode === IDLE) {
      pitch = Math.sin(t * 1.3) * 0.03;              // standing, looking around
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

Promise.all([farmP, flockP]).then(([, f]) => {
  initRoles(f);
  flock = f;
  updateFlock(0);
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

// ---------- zoom slider (log scale: left = far, right = close) ----------
const zRange = root.querySelector('.s3d-zrange');
const ZMIN = controls.minDistance, ZMAX = controls.maxDistance;
const distToSlider = (d) => 100 * Math.log(ZMAX / d) / Math.log(ZMAX / ZMIN);
const sliderToDist = (v) => ZMAX * Math.pow(ZMIN / ZMAX, v / 100);
let zDragging = false;
function setZoom(dist) {
  tween = null;
  const dir = camera.position.clone().sub(controls.target);
  camera.position.copy(controls.target).addScaledVector(dir.normalize(), Math.min(ZMAX, Math.max(ZMIN, dist)));
}
zRange.addEventListener('input', () => { activate(); setZoom(sliderToDist(+zRange.value)); });
zRange.addEventListener('pointerdown', () => { zDragging = true; });
addEventListener('pointerup', () => { zDragging = false; });
const step = (k) => { activate(); setZoom(camera.position.distanceTo(controls.target) * k); };
root.querySelector('.s3d-zin').addEventListener('click', () => step(0.75));
root.querySelector('.s3d-zout').addEventListener('click', () => step(1 / 0.75));
function syncZoom() {
  if (zDragging) return;
  const v = distToSlider(camera.position.distanceTo(controls.target));
  if (Math.abs(+zRange.value - v) > 0.4) zRange.value = v.toFixed(1);
}

window.__shed3d = {
  get moving() { return !!tween; },
  look(p, t) { tween = null; controls.autoRotate = false; camera.position.set(...p); controls.target.set(...t); },
};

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
  syncZoom();
  if (wallS) wallS.visible = camera.position.z < 0;
  if (wallN) wallN.visible = camera.position.z > -12;
  updateFlock(reduce ? 0 : dt);
  updateFX(reduce ? 0 : dt);
  if (composer) composer.render(); else renderer.render(scene, camera);
});
