import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { Swing, T, T_TOP, T_IMPACT, T_END, D, MPH, CLUBS, flight, shotName, add, sub, mul, norm, len } from './model.js';
import { Figure } from './figure.js';
import { PHASES, PRESETS, SHOT_TIPS, FIXES, SOURCES, TIP_LINKS } from './content.js';

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const COL = { face: '#257de0', path: '#eb6834', hand: '#4a3aa7', grf: '#0d8f63' };
const mobile = matchMedia('(max-width:860px)');

// ---------- 상태 ----------
const swings = { driver: new Swing('driver'), iron: new Swing('iron') };
let sw = swings.driver, t = 0, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, rate = .1, hold = 0;
let phase = -1, cam = 'front', shot = null, range = 'down', sound = false, dirty = true;
const show = {}; $$('#layers input').forEach((i) => { show[i.dataset.l] = i.checked; });

// ---------- 장면 ----------
const canvas = $('#gl');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); } catch (e) {
  const d = document.createElement('div'); d.className = 'fail'; d.textContent = '이 브라우저에서 3D(WebGL)를 켤 수 없습니다. 하드웨어 가속을 켜거나 다른 브라우저로 열어 주세요.';
  $('#stage').append(d); throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), SKY = 0xdfe9e6;
scene.background = new THREE.Color(SKY); scene.fog = new THREE.Fog(SKY, 14, 90);
const camera = new THREE.PerspectiveCamera(34, 1, .03, 400), pipCam = new THREE.PerspectiveCamera(30, 1.24, .02, 50);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.maxPolarAngle = Math.PI * .53; controls.minDistance = .5; controls.maxDistance = 14; controls.enablePan = false;
controls.addEventListener('start', () => { tween = null; if (cam === 'pov') setCam('front'); });
controls.addEventListener('change', () => { dirty = true; });

scene.add(new THREE.HemisphereLight(0xffffff, 0x8fae98, 1.9));
const sun = new THREE.DirectionalLight(0xfff3e0, 2.5); sun.position.set(2.2, 5, 3.2); sun.target.position.set(0, .6, -.6);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 12 });
scene.add(sun, sun.target);

{ // 잔디 + 타겟라인
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#9dc0a2'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#94b99a'; x.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 2600; i++) { x.fillStyle = i % 2 ? '#ffffff14' : '#1f6f4a14'; x.fillRect(Math.random() * 256, Math.random() * 256, 1, 4); }
  const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(75, 75); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const g = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; scene.add(g);
  const l = new THREE.Mesh(new THREE.PlaneGeometry(60, .012), new THREE.MeshBasicMaterial({ color: 0xffffff })); l.rotation.x = -Math.PI / 2; l.position.set(28, .002, 0); scene.add(l);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 3.2), new THREE.MeshBasicMaterial({ color: 0xffffff })); pole.position.set(32, 1.6, 0);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(1.1, .7), new THREE.MeshBasicMaterial({ color: 0xc0330c, side: 2 })); fl.position.set(32, 2.85, .55); fl.rotation.y = Math.PI / 2; scene.add(pole, fl);
}
const fig = new Figure(); scene.add(fig.group);
const ghost = new Figure().ghost(0xf2a600, .5); ghost.group.visible = false; scene.add(ghost.group);
let fix = null, ref = null; // 교정 탭에서 재현 중인 문제와 비교용 정상 스윙
const ball = new THREE.Mesh(new THREE.SphereGeometry(.02135, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .35 })); ball.castShadow = true;
const tee = new THREE.Mesh(new THREE.CylinderGeometry(.006, .003, .034, 10), new THREE.MeshStandardMaterial({ color: 0xc98d4b })); tee.position.y = .017;
scene.add(ball, tee);

// 궤적
const SPEED_LO = new THREE.Color('#f6c9a8'), SPEED_HI = new THREE.Color('#b32a06');
const N = 450;
const mkRibbon = (n, vc) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
  if (vc) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
  const ix = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(ix);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: !!vc, side: 2, transparent: true, opacity: .92, depthWrite: false, forceSinglePass: true })); m.frustumCulled = false; scene.add(m); return m;
};
const trail = mkRibbon(N, true);
const handMat = new THREE.MeshBasicMaterial({ color: COL.hand, transparent: true, opacity: .85 });
const handTube = new THREE.Mesh(new THREE.BufferGeometry(), handMat); handTube.frustumCulled = false; scene.add(handTube);
const flightLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff })); flightLine.frustumCulled = false; scene.add(flightLine);
const plane = new THREE.Mesh(new THREE.RingGeometry(.02, 2.25, 72), new THREE.MeshBasicMaterial({ color: 0x1f6f4a, transparent: true, opacity: .14, side: 2, depthWrite: false })); plane.matrixAutoUpdate = false; scene.add(plane);
const strobe = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x46565c, transparent: true, opacity: .5 })); strobe.frustumCulled = false; scene.add(strobe);

// 어드레스 때 엉덩이 뒤에 세운 기준선(벽)
const hipLine = new THREE.Mesh(new THREE.PlaneGeometry(.9, 1.3), new THREE.MeshBasicMaterial({ color: 0x1f6f4a, transparent: true, opacity: .3, side: 2, depthWrite: false })); hipLine.visible = false; scene.add(hipLine);

// 화살표
class Arrow {
  constructor(color, w = .011) {
    this.g = new THREE.Group(); this.w = w;
    const m = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true });
    this.s = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12).translate(0, .5, 0), m); this.c = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 18).translate(0, .5, 0), m);
    this.s.renderOrder = this.c.renderOrder = 10; this.g.add(this.s, this.c); scene.add(this.g);
  }
  set(p, d, L, on, k = 1) {
    this.g.visible = on && L > .015; if (!this.g.visible) return;
    const w = this.w * k, h = Math.min(L * .45, w * 6); this.g.position.set(...p); this.g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...d));
    this.s.scale.set(w, L - h, w); this.c.position.y = L - h; this.c.scale.set(w * 2.5, h, w * 2.5); this.tip = add(p, mul(d, L));
  }
}
const A = { face: new Arrow(COL.face), path: new Arrow(COL.path), force: new Arrow(COL.hand, .014), grfL: new Arrow(COL.grf, .02), grfT: new Arrow(COL.grf, .02) };
const lab = {}; for (const [k, c] of [['face', COL.face], ['path', COL.path], ['force', COL.hand], ['grfL', COL.grf], ['grfT', COL.grf]]) { const e = document.createElement('span'); e.style.setProperty('--c', c); $('#labels').append(e); lab[k] = e; }

// ---------- 시점 ----------
let tween = null, W = 1, H = 1;
function camPose(name) {
  const asp = W / H, far = Math.max(1, 1.15 / asp);
  return {
    front: [[.05, 1.35, 5.1 * far], [-.05, 1.06, -.35]], dtl: [[-5.3 * far, 1.35, -.25], [0, 1.02, -.55]], top: [[-.15, 7.4 * far, .35], [0, .6, -.45]],
    impact: [[.55, .62, 1.15 * Math.max(1, far * .8)], [.02, .16, 0]],
  }[name];
}
function setCam(name, instant) {
  cam = name; $$('#cams button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cam === name));
  fig.head.visible = fig.neckM.visible = name !== 'pov'; camera.fov = name === 'pov' ? 68 : 34; camera.updateProjectionMatrix(); dirty = true;
  if (name === 'pov') { tween = null; return; }
  const [p, q] = camPose(name).map((a) => new THREE.Vector3(...a));
  if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) { camera.position.copy(p); controls.target.copy(q); controls.update(); tween = null; } else tween = { p0: camera.position.clone(), q0: controls.target.clone(), p, q, u: 0 };
}
new ResizeObserver(() => {
  const r = $('#stage').getBoundingClientRect(); if (!r.width) return; W = r.width; H = r.height;
  renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); setCam(cam, true);
}).observe($('#stage'));

// ---------- 스윙이 바뀔 때 다시 만드는 것 ----------
function rebuild() {
  const S = sw.S;
  const vmax = Math.max(...S.map((s) => len(s.v0))), pos = trail.geometry.attributes.position.array, col = trail.geometry.attributes.color.array, c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    // 구간마다 같은 개수로 샘플링 -> 빠른 임팩트 구간도 매끈함
    const x = fromBar(i / (N - 1)), s = sw.club3(x), q = add(s.head, mul(s.s, -.075)); pos.set([...s.head, ...q], i * 6);
    c.copy(SPEED_LO).lerp(SPEED_HI, (len(S[Math.round(x / sw.dt)].v0) / vmax) ** .8); col.set([c.r, c.g, c.b, c.r, c.g, c.b], i * 6);
  }
  trail.geometry.attributes.position.needsUpdate = trail.geometry.attributes.color.needsUpdate = true;
  const pts = []; for (let i = 0; i <= 150; i++) pts.push(new THREE.Vector3(...sw.club3(fromBar(i / 150)).hands));
  // 곡선을 시간 균등으로 유지하려고 TubeGeometry의 길이 재매개화를 끈다
  const cv = new THREE.CatmullRomCurve3(pts); cv.getPointAt = cv.getPoint; cv.getTangentAt = cv.getTangent;
  handTube.geometry.dispose(); handTube.geometry = new THREE.TubeGeometry(cv, 300, .006, 6);
  const sg = []; for (let x = T_TOP; x <= T[8]; x += .014) { const s = S[Math.round(x / sw.dt)]; sg.push(...s.hands, ...s.head); }
  strobe.geometry.dispose(); strobe.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(sg, 3));
  const y = new THREE.Matrix4().makeRotationY(sw.yaw), v3 = (a) => new THREE.Vector3(...a);
  plane.matrix.makeBasis(v3(sw.e1), v3(sw.e2), v3(mul(sw.en, 1))).setPosition(...mul(sw.e2, 1.0)).premultiply(y); plane.matrixWorldNeedsUpdate = true;
  shot = flight({ mph: sw.mph, path: sw.path, face: sw.face, aoa: sw.aoa, club: sw.key });
  flightLine.geometry.dispose(); flightLine.geometry = new THREE.BufferGeometry().setFromPoints(shot.pts.map((p) => new THREE.Vector3(p[0], p[1] + sw.club.teeY, p[2])));
  tee.visible = sw.key === 'driver';
  drawCharts(); drawTable(); drawShot(); phase = -1; dirty = true;
}

// ---------- 프레임 ----------
const kgf = (n) => n / 9.81;
const faceWord = (r) => Math.abs(r) < 2 ? '스퀘어' : `${Math.abs(r).toFixed(0)}° ${r > 0 ? '열림' : '닫힘'}`;
// 페이스-궤도 각: 구간별 롤 + 사용자가 바꾼 (페이스 - 패스)
const ftp = (r) => sw.f.roll(Math.min(t, T_END)) + (sw.face - sw.path) * sw.weight(t);
function frame() {
  const r = sw.at(t), k = sw.k, impactCam = cam === 'impact';
  fig.heat = show.heat; fig.update(r, sw, t);
  ghost.group.visible = !!fix && $('#ghost').checked && cam !== 'pov' && cam !== 'impact';
  if (ghost.group.visible) ghost.update(ref.at(t), ref, t);
  hipLine.visible = !!fix && fix.id === 'extension' && cam !== 'pov';
  if (fix) fixNums();
  const u = toBar(t);
  trail.visible = show.trail; trail.geometry.setDrawRange(0, Math.floor(u * (N - 1)) * 6);
  handTube.visible = show.handPath; handTube.geometry.setDrawRange(0, Math.floor(u * 300) * 36);
  plane.visible = show.plane; strobe.visible = show.strobe;

  const since = (t - T_IMPACT) / k;
  if (since > 0) { const i = Math.min(shot.pts.length - 1, since / .01), a = shot.pts[Math.floor(i)], b = shot.pts[Math.min(shot.pts.length - 1, Math.floor(i) + 1)], f = i % 1; ball.position.set(a[0] + (b[0] - a[0]) * f, sw.club.teeY + a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f); } else ball.position.set(0, sw.club.teeY, 0);
  flightLine.visible = since > 0;

  const az = impactCam ? .5 : 1;
  A.face.set(add(r.head, mul(r.face, .01)), r.face, .42 * az, show.face, az * .85);
  const vd = norm(r.v); A.path.set(r.head, vd, .42 * az, (show.path || impactCam) && r.speed > 4, az * .85);
  A.force.set(r.hands, norm(r.F), Math.min(1.1, r.Fn / 420), show.force && !fix && !impactCam, 1);
  const fo = fig.sides, up = [0, 1, 0], side = .14;
  A.grfL.set(add(fo.lead.foot, [side, 0, .12]), up, r.grfL * .5, show.grf && !fix && !impactCam && cam !== 'pov'); A.grfT.set(add(fo.trail.foot, [-side, 0, .12]), up, r.grfT * .5, show.grf && !fix && !impactCam && cam !== 'pov');

  $('#hSpeed').textContent = r.speed.toFixed(0); $('#hForce').textContent = kgf(r.Fn).toFixed(r.Fn < 98 ? 1 : 0);
  $('#hFace').textContent = faceWord(ftp(r)); $('#hTurn').textContent = `${Math.abs(r.turnT).toFixed(0)}° / ${Math.abs(r.turnP).toFixed(0)}°`;
  lab.face.textContent = '페이스'; lab.path.textContent = '헤드 진행'; lab.force.textContent = `손 ${kgf(r.Fn).toFixed(r.Fn < 98 ? 1 : 0)}kgf`;
  lab.grfL.textContent = `왼발 ${Math.round(r.grfL * 100)}%`; lab.grfT.textContent = `오른발 ${Math.round(r.grfT * 100)}%`;

  // 현재 구간 (다음 구간에 도달하기 전까지는 이전 구간)
  let p = 0; for (let i = 0; i < 10; i++) if (t >= T[i] - .004) p = i;
  if (p !== phase) { phase = p; drawCoach(); $$('#ticks button').forEach((b, i) => b.setAttribute('aria-current', i === p)); }
  if (document.activeElement !== $('#time') || playing) $('#time').value = toBar(t) * 1000;
  $('#time').setAttribute('aria-valuetext', `${PHASES[p].id} ${PHASES[p].name}`);
  moveCursors();
}
function pov() {
  const r = sw.club3(t), b = r.b, hc = new THREE.Vector3(); hc.setFromMatrixPosition(fig.head.matrix);
  const f = new THREE.Vector3().setFromMatrixColumn(fig.head.matrix, 2), up = new THREE.Vector3().setFromMatrixColumn(fig.head.matrix, 1);
  camera.position.copy(hc).addScaledVector(f, .1); camera.up.copy(up);
  camera.lookAt(camera.position.clone().addScaledVector(f, 1).addScaledVector(up, -.45)); camera.up.set(0, 1, 0);
}
function labels() {
  const v = new THREE.Vector3(), used = [];
  for (const k in lab) {
    const a = A[k], e = lab[k]; let on = a.g.visible;
    if (on) { v.set(...a.tip).project(camera); on = v.z < 1 && Math.abs(v.x) < .97 && Math.abs(v.y) < .97; }
    if (on) {
      let x = (v.x + 1) / 2 * W + 8, y = (1 - v.y) / 2 * H - 11; const w = e.offsetWidth || 80;
      if (k === 'grfT') x -= w + 16; x = Math.min(W - w - 4, Math.max(4, x));
      for (const q of used) if (Math.abs(q[1] - y) < 23 && x < q[0] + q[2] && q[0] < x + w) y = q[1] + 24;
      used.push([x, y, w]); e.style.transform = `translate(${x}px,${y}px)`;
    }
    e.style.visibility = on ? '' : 'hidden';
  }
}
function render() {
  renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); renderer.render(scene, camera); labels();
  const s = canvas.getBoundingClientRect(), p = $('#pip').getBoundingClientRect(); if (!p.width) return;
  const x = p.left - s.left + 2, w = p.width - 4, h = p.height - 4, y = s.bottom - p.bottom + 2;
  const hd = fig.heads[sw.key].matrix, c = new THREE.Vector3().setFromMatrixPosition(hd);
  pipCam.aspect = w / h; pipCam.position.set(c.x + .33, c.y + .16, c.z + .42); pipCam.lookAt(c); pipCam.updateProjectionMatrix();
  const hide = [ghost.group, hipLine, trail, handTube, strobe, plane, A.force.g, A.path.g].map((o) => [o, o.visible]); hide.forEach(([o]) => { o.visible = false; });
  const g0 = A.face.g.scale.x, fs = cam === 'impact' ? .6 : .33; A.face.g.scale.setScalar(fs);
  renderer.setScissorTest(true); renderer.setScissor(x, y, w, h); renderer.setViewport(x, y, w, h); renderer.render(scene, pipCam);
  A.face.g.scale.setScalar(g0); hide.forEach(([o, v]) => { o.visible = v; });
}
let last = performance.now();
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (playing) {
    if (hold > 0) { hold -= dt; if (hold <= 0) { t = 0; dirty = true; } } else {
      const prev = t; t = Math.min(T_END, t + dt * rate * sw.k); dirty = true;
      for (const [x, f] of [[0, 440], [T_TOP, 440], [T_IMPACT, 880]]) if (prev <= x && t > x) beep(f);
      if (t >= T_END) hold = 1.4;
    }
  }
  if (tween) {
    tween.u = Math.min(1, tween.u + dt / .7); const e = 1 - (1 - tween.u) ** 3;
    camera.position.lerpVectors(tween.p0, tween.p, e); controls.target.lerpVectors(tween.q0, tween.q, e); if (tween.u >= 1) tween = null; dirty = true;
  }
  if (cam !== 'pov') controls.update();
  if (dirty) { dirty = false; frame(); if (cam === 'pov') pov(); render(); }
  requestAnimationFrame(loop);
}

// ---------- 소리 ----------
let ac; function beep(f) { if (!sound || !ac) return; const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.25, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .12); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .13); }

// ---------- 타임라인: 짧은 다운스윙을 넓게 펴서 구간을 등간격으로 ----------
function toBar(x) { let i = 0; while (i < 8 && x > T[i + 1]) i++; return (i + (x - T[i]) / (T[i + 1] - T[i])) / 9; }
function fromBar(b) { const i = Math.min(8, Math.floor(b * 9)); return T[i] + (b * 9 - i) * (T[i + 1] - T[i]); }
$('#ticks').innerHTML = PHASES.map((p, i) => `<button style="left:${i / 9 * 100}%" data-i="${i}" aria-label="${p.id} ${p.name}"><b>${p.id}</b><span>${p.name}</span></button>`).join('');
function setPlaying(v) { playing = v; $('#play').textContent = v ? '❚❚' : '▶'; $('#play').setAttribute('aria-label', v ? '일시정지' : '재생'); }
function go(x) { setPlaying(false); hold = 0; t = Math.max(0, Math.min(T_END, x)); dirty = true; }
$('#ticks').onclick = (e) => { const b = e.target.closest('button'); if (b) go(T[b.dataset.i]); };
$('#time').oninput = (e) => go(fromBar(e.target.value / 1000));
$('#prev').onclick = () => go(T[Math.max(0, t > T[phase] + .006 ? phase : phase - 1)]); $('#next').onclick = () => go(T[Math.min(9, phase + 1)]);
$('#play').onclick = () => { if (!playing && t >= T_END) t = 0; hold = 0; setPlaying(!playing); };
$('#rate').onchange = (e) => { rate = +e.target.value; };
$('#sound').onclick = (e) => { sound = !sound; ac ??= new AudioContext(); ac.resume(); e.currentTarget.setAttribute('aria-pressed', sound); };
$('#cams').onclick = (e) => { const b = e.target.closest('button'); if (b) setCam(b.dataset.cam); };
$('#layers').onchange = (e) => { show[e.target.dataset.l] = e.target.checked; dirty = true; };
if (mobile.matches) $('#layers').open = false;
$('#clubs').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return; const { path, face } = sw; sw = swings[b.dataset.club]; sw.setDelivery(path, face); if (fix) setFix(fix);
  $$('#clubs button').forEach((x) => x.setAttribute('aria-pressed', x === b)); syncSpeed(); rebuild();
};
function syncSpeed() { $('#mph').value = sw.mph; $('#mphOut').textContent = `${sw.mph} mph (${(sw.mph / MPH).toFixed(0)} m/s)`; }
$('#mph').oninput = (e) => { sw.mph = swings[sw.key].mph = +e.target.value; syncSpeed(); rebuild(); };

// ---------- 탭 ----------
const tabs = $$('[role=tab]');
function tab(b) { tabs.forEach((x) => { const on = x === b; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $('#' + x.getAttribute('aria-controls')).hidden = !on; }); dirty = true; }
tabs.forEach((b, i) => {
  b.onclick = () => { tab(b); setFix(b.id === 'tab-fix' ? (fix ?? lastFix) : null, true); if (b.id === 'tab-fix') return; if (b.id === 'tab-lab') { go(T_IMPACT); setCam('impact'); } else if (cam === 'impact') setCam('front'); };
  b.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); n.click(); } };
});

// ---------- 코칭 패널 ----------
function drawCoach() {
  const p = PHASES[phase], r = sw.at(T[phase]);
  $('#coach').innerHTML = `<h2>${p.name}</h2><p>${p.id} · ${p.sub}</p>
  <div class="feel"><h3 style="margin-top:0">느낌</h3><p>${p.feel}</p></div>
  <div class="nums"><div><span>헤드 스피드</span><b>${r.speed.toFixed(0)}</b> mph</div><div><span>손의 힘</span><b>${kgf(r.Fn).toFixed(r.Fn < 98 ? 1 : 0)}</b> kgf</div><div><span>왼발 / 오른발</span><b>${Math.round(r.grfL * 100)} / ${Math.round(r.grfT * 100)}</b> %</div></div>
  <h3>실제 동작</h3><p>${p.real}</p><h3>힘</h3><p>${p.force}</p><h3>페이스 방향</h3><p>${p.face}</p>
  <div class="fix"><h3 class="bad">흔한 실수</h3><p>${p.miss}</p><h3>연습법</h3><p>${p.drill}</p></div>`;
}

// ---------- 그래프 ----------
const CH = [
  { title: '회전 속도', note: '골반 → 가슴 → 팔 → 클럽 순서로 정점에 오르는지 보세요', unit: '°/s', ser: [['골반', '#2a78d6', (r) => r.w.pelvis], ['가슴', '#eb6834', (r) => r.w.thorax], ['팔', '#1baf7a', (r) => r.w.arm], ['클럽', '#4a3aa7', (r) => r.w.club]] },
  { title: '손이 클럽에 쓰는 힘', note: '대부분은 달아나는 헤드를 몸 쪽으로 당기는 힘입니다', unit: 'kgf', ser: [['두 손 합계', '#4a3aa7', (r) => kgf(r.Fn)]] },
  { title: '발이 땅을 누르는 힘', note: '체중 대비 비율. 임팩트 전에 왼발이 먼저 정점에 오릅니다', unit: '%', ser: [['왼발', '#1baf7a', (r) => r.grfL * 100], ['오른발', '#eb6834', (r) => r.grfT * 100]] },
];
const CW = 366, CHH = 168, PL = 38, PR = 8, PT = 20, PB = 20;
let dom = [0, 1]; const cx = (x) => PL + (x - dom[0]) / (dom[1] - dom[0]) * (CW - PL - PR);
function drawCharts() {
  dom = range === 'all' ? [0, T_END] : [T_TOP - .04, T[8] + .06];
  const M = 150, xs = Array.from({ length: M + 1 }, (_, i) => dom[0] + i / M * (dom[1] - dom[0])), R = xs.map((x) => sw.at(x));
  const marks = range === 'all' ? [[1, 'P2'], [3, '탑'], [6, '임팩트'], [9, '피니시']] : [[3, '탑'], [4, 'P5'], [6, '임팩트'], [8, 'P9']];
  $('#charts').innerHTML = CH.map((c, n) => {
    const d = c.ser.map((s) => R.map(s[2])), mx = Math.max(...d.flat()), raw = mx / 3, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((q) => q * mag).find((q) => q >= raw), top = step * Math.ceil(mx / step);
    const cy = (v) => PT + (1 - v / top) * (CHH - PT - PB); let g = '';
    for (let v = 0; v <= top + 1e-6; v += step) g += `<line x1="${PL}" x2="${CW - PR}" y1="${cy(v)}" y2="${cy(v)}" stroke="#e3e9e5"/><text x="${PL - 6}" y="${cy(v) + 4}" text-anchor="end">${Math.round(v)}</text>`;
    for (const [i, l] of marks) g += `<line x1="${cx(T[i])}" x2="${cx(T[i])}" y1="${PT}" y2="${CHH - PB}" stroke="#c4cfc8" stroke-dasharray="2 3"/><text x="${cx(T[i])}" y="${CHH - 5}" text-anchor="${i === 9 ? 'end' : 'middle'}">${l}</text>`;
    const L = d.map((a, i) => `<path fill="none" stroke="${c.ser[i][1]}" stroke-width="2" stroke-linejoin="round" d="M${a.map((v, j) => `${cx(xs[j]).toFixed(1)},${cy(v).toFixed(1)}`).join('L')}"/>`).join('');
    const pk = d.map((a, i) => { const j = a.indexOf(Math.max(...a)); return `<circle cx="${cx(xs[j])}" cy="${cy(a[j])}" r="4" fill="${c.ser[i][1]}" stroke="#fff" stroke-width="2"/>`; }).join('');
    return `<figure data-n="${n}"><figcaption>${c.title}<small>${c.note}</small></figcaption><div class="lg">${c.ser.map((s) => `<span><i style="background:${s[1]}"></i>${s[0]}<b></b></span>`).join('')}</div><svg viewBox="0 0 ${CW} ${CHH}" role="img" aria-label="${c.title} 그래프"><text x="0" y="10">${c.unit}</text>${g}${L}${pk}<line class="cur" y1="${PT}" y2="${CHH - PB}" stroke="#16231d" stroke-width="1.5"/></svg></figure>`;
  }).join('');
  $$('#charts svg').forEach((s) => {
    const mv = (e) => { const b = s.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * CW; go(Math.max(dom[0], Math.min(dom[1], dom[0] + (x - PL) / (CW - PL - PR) * (dom[1] - dom[0])))); };
    s.onpointerdown = (e) => { s.setPointerCapture(e.pointerId); mv(e); }; s.onpointermove = (e) => { if (e.pointerType === 'mouse' || e.buttons) mv(e); };
  });
}
function moveCursors() {
  if ($('#graph').hidden) return; const r = sw.at(t), on = t >= dom[0] && t <= dom[1];
  $$('#charts figure').forEach((f, n) => {
    const l = f.querySelector('.cur'); l.setAttribute('x1', cx(t)); l.setAttribute('x2', cx(t)); l.style.display = on ? '' : 'none';
    f.querySelectorAll('.lg b').forEach((b, i) => { b.textContent = CH[n].ser[i][2](r).toFixed(0) + (n === 2 ? '%' : ''); });
  });
}
function drawTable() {
  $('#table').innerHTML = `<table><thead><tr><th>구간</th><th>시간(초)</th><th>헤드 mph</th><th>손 kgf</th><th>왼발 %</th><th>오른발 %</th><th>페이스</th></tr></thead><tbody>${PHASES.map((p, i) => { const r = sw.at(T[i]), f = sw.f.roll(T[i]) + (sw.face - sw.path) * sw.weight(T[i]); return `<tr><td>${p.id} ${p.name}</td><td>${(T[i] / sw.k).toFixed(2)}</td><td>${r.speed.toFixed(0)}</td><td>${kgf(r.Fn).toFixed(1)}</td><td>${Math.round(r.grfL * 100)}</td><td>${Math.round(r.grfT * 100)}</td><td>${faceWord(f)}</td></tr>`; }).join('')}</tbody></table>`;
}
$('#range').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; range = b.dataset.r; $$('#range button').forEach((x) => x.setAttribute('aria-pressed', x === b)); drawCharts(); dirty = true; };

// ---------- 구질 ----------
$('#presets').innerHTML = PRESETS.map((p, i) => `<button data-i="${i}">${p.name}</button>`).join('');
const deliver = (path, face) => { swings[sw.key].setDelivery(path, face); if (fix) sw.setDelivery(path, face); $('#path').value = path; $('#face').value = face; rebuild(); };
$('#presets').onclick = (e) => { const b = e.target.closest('button'); if (b) { const p = PRESETS[b.dataset.i]; deliver(p.path, p.face); } };
$('#path').oninput = $('#face').oninput = () => deliver(+$('#path').value, +$('#face').value);
$('#mod button').onclick = () => deliver(0, 0);
const lr = (v, u = '°') => Math.abs(v) < .05 ? '정면 0' + u : `${v > 0 ? '오른쪽' : '왼쪽'} ${Math.abs(v).toFixed(u === 'm' ? 0 : 1)}${u}`;
function drawShot() {
  const { path, face } = sw, d = face - path, name = shotName(face, path);
  $('#faceOut').textContent = lr(face); $('#pathOut').textContent = lr(path);
  $$('#presets button').forEach((b, i) => b.setAttribute('aria-pressed', PRESETS[i].path === path && PRESETS[i].face === face));
  $('#mod').hidden = !path && !face; $('#mod span').textContent = `${name} 스윙 적용 중`;
  const tip = SHOT_TIPS[d > 5 ? 'slice' : d > 1 ? 'fade' : d < -5 ? 'hook' : d < -1 ? 'draw' : face > 2 ? 'push' : face < -2 ? 'pull' : 'straight'];
  // 위에서 본 그림: 왼쪽 = 임팩트 확대, 오른쪽 = 공 비행 (위쪽이 타겟)
  const w = 366, h = 300, ox = 92, oy = 190, a = (deg, L) => [ox + Math.sin(deg * 2 * D) * L, oy - Math.cos(deg * 2 * D) * L];
  const arr = (deg, L, c) => { const [x, y] = a(deg, L), [bx, by] = a(deg, L - 11), n = deg * 2 * D, px = Math.cos(n) * 5, py = Math.sin(n) * 5; return `<line x1="${ox}" y1="${oy}" x2="${bx}" y2="${by}" stroke="${c}" stroke-width="3"/><path d="M${x},${y}L${bx + px},${by + py}L${bx - px},${by - py}Z" fill="${c}"/>`; };
  const fx = 270, sc = 232 / Math.max(160, shot.carry), lat = Math.min(sc * 2, 84 / Math.max(1, ...shot.pts.map((p) => Math.abs(p[2])))), P = shot.pts.filter((_, i) => i % 8 === 0).concat([shot.pts.at(-1)]), pt = (p) => [Math.max(192, Math.min(w - 8, fx + p[2] * lat)), h - 24 - p[0] * sc];
  const end = pt(shot.pts.at(-1)), fa = face * 2;
  $('#shot').innerHTML = `<h2>${name}</h2><p>${tip}</p>
  <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="위에서 본 임팩트와 공 비행: ${name}">
  <text x="12" y="20">임팩트 (각도 2배 과장)</text><text x="196" y="20">공 비행 (좌우 확대)</text><line x1="184" x2="184" y1="0" y2="${h}" stroke="#fff" stroke-width="2"/>
  <line x1="${ox}" x2="${ox}" y1="46" y2="${h - 20}" stroke="#9fb3a8" stroke-dasharray="3 4"/><text x="${ox}" y="40" text-anchor="middle">타겟</text>
  <g transform="rotate(${fa} ${ox} ${oy})"><rect x="${ox - 30}" y="${oy + 9}" width="60" height="30" rx="13" fill="#1a2126"/><rect x="${ox - 30}" y="${oy + 9}" width="60" height="5" rx="2" fill="${COL.face}"/></g>
  ${arr(path, 104, COL.path)}${arr(face, 128, COL.face)}<circle cx="${ox}" cy="${oy}" r="8" fill="#fff" stroke="#51625a"/>
  <rect x="12" y="${h - 36}" width="14" height="4" rx="2" fill="${COL.face}"/><text x="32" y="${h - 30}">페이스</text><rect x="12" y="${h - 19}" width="14" height="4" rx="2" fill="${COL.path}"/><text x="32" y="${h - 13}">궤도</text>
  <line x1="${fx}" x2="${fx}" y1="34" y2="${h - 24}" stroke="#9fb3a8" stroke-dasharray="3 4"/>
  <path fill="none" stroke="#16231d" stroke-width="2.5" d="M${P.map((p) => pt(p).map((v) => v.toFixed(1)).join()).join('L')}"/><circle cx="${end[0]}" cy="${end[1]}" r="5" fill="#fff" stroke="#16231d" stroke-width="2"/></svg>
  <div class="nums"><div><span>캐리</span><b>${shot.carry.toFixed(0)}</b> m</div><div><span>출발</span><b>${lr(shot.dir)}</b></div><div><span>낙하지점</span><b>${lr(shot.side, 'm')}</b></div></div>
  <h3>읽는 법</h3><p>공은 파란 화살표(페이스) 쪽으로 출발해, 주황 화살표(궤도)에서 멀어지는 쪽으로 휩니다. 두 화살표가 겹치면 휘지 않습니다.</p>
  <p>${sw.club.name} 모델의 입사각은 ${sw.aoa > 0 ? '+' : ''}${sw.aoa.toFixed(1)}°입니다. 일반적인 범위는 ${sw.club.aoaText}.</p>`;
}

// ---------- 교정 ----------
let lastFix = FIXES[0];
$('#faults').innerHTML = FIXES.map((f) => `<button data-id="${f.id}">${f.name}</button>`).join('');
function setFix(f, jump) {
  const was = fix, base = swings[sw.key]; fix = f;
  if (!f) { if (was) { sw = base; rebuild(); setCam('front'); } return; }
  lastFix = f; ref = base;
  const a = +$('#amt').value; sw = new Swing(base.key, f.id, a); sw.mph = base.mph; sw.setDelivery(base.path, base.face);
  // 어드레스 엉덩이 뒤쪽 면
  const b = base.body(0); hipLine.position.set(b.pelvis[0], .78, b.pelvis[2] - .135);
  $('#amtOut').textContent = a ? `${Math.round(a * 100)}%` : '없음';
  rebuild(); if (jump) { drawFix(); setCam(f.cam); go(T[f.at]); }
}
function drawFix() {
  const f = fix; $$('#faults button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === f.id));
  $('#fixBody').innerHTML = `<h2>${f.name}</h2><p>${f.what}</p><p>${f.result}</p>
  <div class="jump">${[...new Set([f.at, 4, 5, 6])].sort().map((i) => `<button data-p="${i}">${PHASES[i].id} ${PHASES[i].name}</button>`).join('')}</div>
  <table class="cmp"><thead><tr><th>지금 화면</th><th>문제</th><th>바름</th><th>프로 기준</th><th>문제 기준</th></tr></thead><tbody>${f.rows.map((r) => `<tr><td>${r[0]}</td><td><b data-k="${r[1]}" data-w="bad"></b></td><td><b data-k="${r[1]}" data-w="ok"></b></td><td>${r[3]}</td><td>${r[4]}</td></tr>`).join('')}</tbody></table>
  <div class="feel"><h3 style="margin-top:0">느낌</h3><p>${f.feel}</p></div>
  <h3>스스로 확인하기</h3><p>${f.check}</p><h3>왜 생기나요</h3><ul>${f.why.map((w) => `<li>${w}</li>`).join('')}</ul>
  <h3>연습법</h3><ol>${f.drills.map((d) => `<li><b>${d[0]}</b>${d[1]}</li>`).join('')}</ol>`;
}
function fixNums() {
  const P = { bad: sw.posture(t), ok: ref.posture(t) }, u = Object.fromEntries(fix.rows.map((r) => [r[1], r[2]]));
  $$('#fixBody [data-k]').forEach((e) => { const k = e.dataset.k, v = Math.round(P[e.dataset.w][k]); e.textContent = `${['thrust', 'sway', 'lead', 'tilt'].includes(k) && v > 0 ? '+' : ''}${v || 0}${u[k]}`; });
}
$('#faults').onclick = (e) => { const b = e.target.closest('button'); if (b) setFix(FIXES.find((f) => f.id === b.dataset.id), true); };
$('#amt').oninput = () => setFix(fix); $('#ghost').onchange = () => { dirty = true; };
$('#fixBody').onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) go(T[b.dataset.p]); };

{ // 자료 비교표: 모델 값은 그 자리에서 계산
  const s = new Swing('driver'), i = new Swing('iron'), I = s.posture(T_IMPACT), P = s.posture(T_TOP); s.mph = 115;
  const pk = (k) => Math.max(...s.S.filter((x) => x.t > T_TOP).map((x) => x.w0[k])) * s.k, f0 = (v) => v.toFixed(0);
  const yd = (mph, aoa, club) => f0(flight({ mph, path: 0, face: 0, aoa, club }).carry * 1.0936) + 'yd';
  const M = { hipI: f0(I.hip) + '°', tiltI: f0(I.tilt) + '°', tiltT: f0(Math.abs(P.tilt)) + '°', top: `${f0(s.f.thorax(T_TOP))}° / ${f0(s.f.pelvis(T_TOP))}°`, pelvisW: f0(pk('pelvis')) + ' °/s', upperW: `${f0(pk('thorax'))} / ${f0(pk('arm'))} °/s`, carryD: yd(115, -.9, 'driver'), carryI: yd(92, -3.9, 'iron'), grf: `체중의 ${Math.max(...T.map((x) => s.f.grfL(x)))}배`, thrust: `${f0(I.thrust)}cm` };
  $('#sources').innerHTML = SOURCES.map((r) => `<div class="src"><b>${r[0]}</b><span>자료: ${r[1]}</span><span>이 모델: ${M[r[2]]}</span><a href="${r[4]}" target="_blank" rel="noopener">${r[3]}</a></div>`).join('') + `<h3>교정 팁 참고</h3>${TIP_LINKS.map((l) => `<p><a href="${l[1]}" target="_blank" rel="noopener">${l[0]}</a></p>`).join('')}`;
}

// 디버그·자동 점검용
window.swingApp = { go, setCam, T, get t() { return t; } };
syncSpeed(); setPlaying(playing); rebuild(); requestAnimationFrame(loop);
