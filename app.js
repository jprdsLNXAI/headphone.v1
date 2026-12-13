import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
const ease = t => 1 - Math.pow(1 - t, 3);
const TAU = Math.PI * 2;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MODEL = 'arena.glb', MODEL_BYTES = 3376236;

/* ---------- loader UI ---------- */
const loaderEl = $('#loader');
function setProgress(p) { $('#loadfill').style.width = (p * 100) + '%'; $('#loadpct').textContent = Math.round(p * 100) + '%'; }
function fail(msg) { loaderEl.classList.add('err'); $('#loadmsg').textContent = msg; $('#retry').hidden = false; }

/* ---------- renderer / scene ---------- */
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true, alpha: true, powerPreference: 'high-performance' }); }
catch (e) { fail('This browser can’t start WebGL, which the 3D view needs. Try a current version of Chrome, Safari, Firefox or Edge.'); throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.6;

const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
const controls = new OrbitControls(camera, $('#drag'));
Object.assign(controls, { enablePan: false, enableZoom: false, enableDamping: true, dampingFactor: 0.08, rotateSpeed: 0.7 });
$('#drag').style.touchAction = 'pan-y'; // vertical swipes still scroll the page on touch screens

const key = new THREE.DirectionalLight(0xffffff, 2.4), rim = new THREE.DirectionalLight(0xc2bfdc, 1.8), fill = new THREE.DirectionalLight(0xffffff, 0.5);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004;
scene.add(key, key.target, rim, fill);

const pivot = new THREE.Group(); scene.add(pivot);

/* ---------- state ---------- */
const ZERO = new THREE.Vector3();
const st = { sec: 'hero', di: 0, view: 'front', hold: false, over: null, auto: false, spin: 0, zoom: 1, mx: 0, my: 0, intro: 0, introOn: false, imm: false, ready: false };
const P = { hero: 0, fin: 0 };
const cur = { az: -30, el: 8, d: 1, t: new THREE.Vector3(), sx: 0, sy: 0 };
let S = 1, fit = 1, nodes = {}, det = [], views = {}, hotspots = [];

/* ---------- load ---------- */
function load() {
  $('#retry').hidden = true; loaderEl.classList.remove('err'); $('#loadmsg').textContent = 'Loading the model'; setProgress(0);
  new GLTFLoader().load(MODEL, gltf => build(gltf.scene),
    e => setProgress(clamp(e.loaded / (e.total || MODEL_BYTES), 0, .98)),
    err => { console.error(err); fail('Couldn’t load arena.glb. Keep it next to index.html and open the site through a local server (see README).'); });
}
$('#retry').onclick = load;

function build(model) {
  model.traverse(o => {
    if (o.name) nodes[o.name.replace(/_/g, ' ')] = o;
    if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material.map) o.material.map.anisotropy = 8; }
  });
  pivot.add(model);
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3());
  model.position.sub(box.getCenter(new THREE.Vector3())); // centre only; scale and proportions untouched
  pivot.updateMatrixWorld(true);
  S = Math.max(size.x, size.y, size.z);
  fit = (S * 0.5) / Math.tan(rad(15)) * 1.25;
  camera.near = S * 0.03; camera.far = S * 60; camera.updateProjectionMatrix();
  controls.minDistance = S * 0.5; controls.maxDistance = S * 8;

  key.position.set(S * 1.2, S * 2.4, S * 1.5); key.target.position.set(0, 0, 0);
  Object.assign(key.shadow.camera, { left: -S * 1.2, right: S * 1.2, top: S * 1.2, bottom: -S * 1.2, near: S * .2, far: S * 7 }); key.shadow.camera.updateProjectionMatrix();
  rim.position.set(-S * 2, S * .8, -S * 2); fill.position.set(-S * 1.5, S * .3, S * 2);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(S * 10, S * 10), new THREE.ShadowMaterial({ opacity: 0.5 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = box.min.y - box.getCenter(new THREE.Vector3()).y - S * 0.03; ground.receiveShadow = true; scene.add(ground);

  const C = n => nodes[n] ? new THREE.Box3().setFromObject(nodes[n]).getCenter(new THREE.Vector3()) : new THREE.Vector3();
  const hb = nodes['Headband | continuous arched frame'] ? new THREE.Box3().setFromObject(nodes['Headband | continuous arched frame']) : box;
  det = [
    { t: new THREE.Vector3(0, hb.max.y - S * .07, 0), az: 0, el: 18, k: .62 },
    { t: C('Left | padded woven oval cushion'), az: 58, el: 12, k: .5, label: 'Woven cushion' },
    { t: C('Right | sculpted outer shell'), az: 70, el: 10, k: .62, label: 'Sculpted shell' },
    { t: C('Right | hinge pivot'), az: 55, el: 12, k: .36, label: 'Hinge pivot' },
    { t: C('Right | brushed metal connector'), az: 35, el: 8, k: .42, label: 'Brushed metal connector' },
    { t: ZERO, az: 90, el: 0, k: .9 }
  ];
  views = {
    front: { az: 0, el: 0, k: .82, t: ZERO }, side: { az: 90, el: 0, k: .82, t: ZERO }, back: { az: 180, el: 0, k: .82, t: ZERO },
    top: { az: 0, el: 84, k: .85, t: ZERO }, close: { az: 40, el: 16, k: .45, t: det[2].t }
  };
  // hotspots: positions are stored in model space so they follow the model as it turns
  det.filter(d => d.label).forEach(d => {
    const b = document.createElement('button'); b.className = 'hs'; b.innerHTML = `<span>${d.label}</span>`; b.setAttribute('aria-label', d.label + ': zoom in');
    b.onclick = () => { st.over = d; release(); };
    $('#hs').appendChild(b); hotspots.push({ el: b, p: d.t.clone() });
  });

  setProgress(1);
  addEventListener('resize', resize); resize();
  st.ready = true;
  renderer.setAnimationLoop(tick);
  setTimeout(() => { loaderEl.classList.add('done'); document.body.classList.add('ready'); st.introOn = true; }, 450);
}

function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }

/* ---------- camera goals per section ---------- */
function goalFor() {
  const s = st.imm ? 'explore' : st.sec, wide = innerWidth > 860, o = { az: 0, el: 8, k: 1, t: ZERO, sx: 0, sy: 0 };
  if (s === 'hero') Object.assign(o, { az: lerp(-30, 10, P.hero) + st.mx * 8, el: 8 - st.my * 4 + P.hero * 8, k: lerp(.9, .78, P.hero), sx: wide ? .16 : 0, sy: wide ? 0 : .17 });
  else if (s === 'explore') Object.assign(o, st.over || { az: 24, el: 10, k: .8 }, { k: (st.over ? st.over.k : .8) * st.zoom, sx: st.imm ? 0 : wide ? .14 : 0, sy: st.imm ? 0 : wide ? 0 : -.06 });
  else if (s === 'details') Object.assign(o, det[st.di], { sx: wide ? .19 : 0, sy: wide ? 0 : .2 });
  else if (s === 'perspective') Object.assign(o, views[st.view], { sx: wide ? -.17 : 0, sy: wide ? 0 : .17 });
  else Object.assign(o, { az: lerp(-35, 25, P.fin), el: 6, k: .9, sy: .05 });
  return o;
}

// hand the camera back to the scripted path from wherever the visitor left it
function release() {
  if (!st.hold) return;
  st.hold = false;
  const o = camera.position.clone().sub(controls.target);
  cur.d = o.length(); cur.el = deg(Math.asin(o.y / cur.d)); cur.az = deg(Math.atan2(o.x, o.z)); cur.t.copy(controls.target);
}
controls.addEventListener('start', () => { st.hold = true; });

function settleSpin() { st.spin = Math.round(pivot.rotation.y / TAU) * TAU; }

/* ---------- per-frame ---------- */
const sections = ['hero', 'explore', 'details', 'perspective', 'features', 'finale', 'gift'].map(id => $('#' + id));
const detItems = $$('.di'), navLinks = $$('nav div a'), heroCopy = $('#heroCopy');
let last = performance.now();

function setSection(s) {
  st.sec = s; document.body.dataset.sec = s; st.over = null; st.zoom = 1; release();
  if (s === 'details' || s === 'perspective' || s === 'explore') { st.auto = false; $('#bAuto').setAttribute('aria-pressed', 'false'); }
  if (s !== 'finale') settleSpin();
  navLinks.forEach(a => a.classList.toggle('on', a.dataset.for === s));
}
function setDetail(i) { st.di = i; detItems.forEach((el, n) => el.classList.toggle('on', n === i)); }

function tick(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const vh = innerHeight;
  if (!st.imm) {
    let s = 'hero'; for (const e of sections) if (e.getBoundingClientRect().top <= vh * .5) s = e.id;
    if (s !== st.sec) setSection(s);
  }
  P.hero = clamp(scrollY / vh); P.fin = clamp(1 - $('#finale').getBoundingClientRect().top / vh);
  const dr = $('#details').getBoundingClientRect(), dp = clamp(-dr.top / (dr.height - vh));
  const di = Math.min(detItems.length - 1, Math.floor(dp * detItems.length)); if (di !== st.di) setDetail(di);

  if (st.introOn && st.intro < 1) st.intro = Math.min(1, st.intro + dt / (reduce ? .01 : 2.8));
  if (st.auto || (st.sec === 'finale' && !st.imm)) st.spin += dt * (st.auto ? .45 : .16);
  pivot.rotation.y += (st.spin - pivot.rotation.y) * (1 - Math.exp(-dt * 4));

  const g = goalFor(), a = 1 - Math.exp(-dt * 3.2), asp = innerWidth / innerHeight;
  cur.sx = lerp(cur.sx, g.sx, a); cur.sy = lerp(cur.sy, g.sy, a);
  if (!st.hold) {
    cur.az += (((g.az - cur.az + 540) % 360) - 180) * a; cur.el = lerp(cur.el, g.el, a); cur.t.lerp(g.t, a);
    const goalD = fit * g.k * Math.max(1, .95 / asp) * (1 + (1 - ease(st.intro)) * 1.2);
    cur.d = lerp(cur.d, goalD, st.intro < 1 ? 1 : a);
    const az = rad(cur.az), el = rad(cur.el);
    camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(cur.d).add(cur.t);
    controls.target.copy(cur.t);
  }
  controls.update();
  const w = innerWidth, h = innerHeight;
  camera.setViewOffset(w, h, -cur.sx * w, cur.sy * h, w, h);

  // hotspots
  const hsOn = (st.sec === 'explore' || st.imm) && !st.hold || (st.imm && st.hold);
  const cd = camera.position.length(), v = new THREE.Vector3();
  hotspots.forEach(hs => {
    v.copy(hs.p).applyMatrix4(pivot.matrixWorld);
    const front = v.distanceTo(camera.position) < cd + S * .1;
    v.project(camera);
    hs.el.classList.toggle('show', hsOn && front && !st.over);
    hs.el.style.transform = `translate(${(v.x * .5 + .5) * w}px,${(-v.y * .5 + .5) * h}px)`;
  });

  if (!reduce && scrollY < vh * 1.2) { heroCopy.style.transform = `translate3d(0,${-scrollY * .2}px,0)`; heroCopy.style.opacity = clamp(1 - scrollY / (vh * .65)); }
  renderer.render(scene, camera);
}

/* ---------- controls ---------- */
const bar = id => $('#' + id);
function zoomBy(f) {
  if (st.hold) { const o = camera.position.clone().sub(controls.target); o.setLength(clamp(o.length() * f, S * .5, S * 8)); camera.position.copy(controls.target).add(o); }
  else st.zoom = clamp(st.zoom * f, .45, 1.8);
}
bar('bL').onclick = () => { st.spin -= Math.PI / 4; };
bar('bR').onclick = () => { st.spin += Math.PI / 4; };
bar('bO').onclick = () => zoomBy(1.2);
bar('bI').onclick = () => zoomBy(1 / 1.2);
bar('bReset').onclick = () => { st.auto = false; bar('bAuto').setAttribute('aria-pressed', 'false'); st.over = null; st.zoom = 1; settleSpin(); st.hold = true; release(); };
bar('bAuto').onclick = e => { st.auto = !st.auto; e.currentTarget.setAttribute('aria-pressed', st.auto); };
bar('bHs').onclick = e => { const on = document.body.classList.toggle('nohs'); e.currentTarget.setAttribute('aria-pressed', !on); };

async function immersive(on) {
  st.imm = on; document.body.classList.toggle('imm', on); $('#bFs span').textContent = on ? 'Exit full screen' : 'Full screen';
  st.over = null; st.zoom = 1; release();
  if (!on) setSection(st.sec);
  try { if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen(); else if (!on && document.fullscreenElement) await document.exitFullscreen(); } catch (e) { /* the full-window view still works */ }
}
bar('bFs').onclick = () => immersive(!st.imm);
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && st.imm) immersive(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && st.imm) immersive(false); });

$$('#vl button').forEach(b => b.onclick = () => {
  st.view = b.dataset.v; release(); settleSpin();
  $$('#vl button').forEach(x => x.classList.toggle('on', x === b));
});
detItems.forEach((el, i) => el.onclick = () => {
  const r = $('#details'), top = r.getBoundingClientRect().top + scrollY, span = r.offsetHeight - innerHeight;
  scrollTo({ top: top + span * (i + .5) / detItems.length, behavior: reduce ? 'auto' : 'smooth' });
});

/* ---------- pointer, cursor, reveals ---------- */
addEventListener('pointermove', e => { st.mx = (e.clientX / innerWidth - .5) * 2; st.my = (e.clientY / innerHeight - .5) * 2; });
const cur$ = $('#cur'), dragEl = $('#drag');
dragEl.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { cur$.classList.add('on'); cur$.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; } });
dragEl.addEventListener('pointerleave', () => cur$.classList.remove('on'));
dragEl.addEventListener('pointerdown', () => cur$.classList.add('down'));
addEventListener('pointerup', () => cur$.classList.remove('down'));

const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .2 });
$$('.rv').forEach(el => io.observe(el));

/* ---------- the gift ---------- */
const cv = $('#confetti'), cx = cv.getContext('2d'); let bits = [], running = false;
function burst(x, y, n, spread = 1) {
  const cols = ['#c4222f', '#e8dcc2', '#b9c0c8', '#e0b34a', '#f2a7c3'];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - .5) * 2.4 * spread, v = 6 + Math.random() * 12;
    bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 6 + Math.random() * 6, h: 3 + Math.random() * 5, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[i % cols.length], life: 150 + Math.random() * 90 });
  }
  if (!running) { running = true; requestAnimationFrame(confettiFrame); }
}
function confettiFrame() {
  cv.width = innerWidth; cv.height = innerHeight; cx.clearRect(0, 0, cv.width, cv.height);
  bits = bits.filter(b => b.life-- > 0 && b.y < cv.height + 20);
  for (const b of bits) {
    b.vy += .3; b.vx *= .985; b.vy *= .985; b.x += b.vx; b.y += b.vy; b.r += b.vr;
    cx.save(); cx.translate(b.x, b.y); cx.rotate(b.r); cx.globalAlpha = clamp(b.life / 40); cx.fillStyle = b.c; cx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); cx.restore();
  }
  if (bits.length) requestAnimationFrame(confettiFrame); else { running = false; cx.clearRect(0, 0, cv.width, cv.height); }
}
$('#giftBtn').addEventListener('click', e => {
  const g = $('#gift'), r = e.currentTarget.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height * .35;
  g.classList.add('open'); e.currentTarget.setAttribute('aria-expanded', 'true');
  if (reduce) return;
  burst(x, y, 130);
  setTimeout(() => { burst(innerWidth * .08, innerHeight * .9, 60, .5); burst(innerWidth * .92, innerHeight * .9, 60, .5); }, 350);
  // the paper lands a moment later, so give it its own small pop
  setTimeout(() => burst(x, y, 50, 1.4), 900);
});

load();
