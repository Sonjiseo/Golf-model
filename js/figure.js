// 마네킹 + 클럽 메시. 매 프레임 model.js의 상태를 받아 자세만 갱신한다.
import * as THREE from 'three';
import { D, add, sub, mul, dot, cross, len, norm, mix, GRIP_GAP, T_IMPACT } from './model.js';

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const UP = [0, 1, 0];

function limbGeo(r1, r2, L) { // 양 끝이 둥근 테이퍼 기둥, +Y 방향
  const pts = [], n = 7;
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + i / n * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(1e-4, r1 * Math.cos(a)), r1 * Math.sin(a))); }
  const bulge = (u) => r1 + (r2 - r1) * u + Math.sin(u * Math.PI) * Math.min(r1, r2) * .13;
  for (let i = 1; i < 8; i++) pts.push(new THREE.Vector2(bulge(i / 8), L * i / 8));
  for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(1e-4, r2 * Math.cos(a)), L + r2 * Math.sin(a))); }
  return new THREE.LatheGeometry(pts, 20);
}
const yAxis = new THREE.Vector3(0, 1, 0);
function place(mesh, a, b) {
  mesh.position.set(...a);
  mesh.quaternion.setFromUnitVectors(yAxis, V(norm(sub(b, a))));
}
function basis(obj, x, y, z, pos) {
  obj.matrixAutoUpdate = false;
  obj.matrix.makeBasis(V(x), V(y), V(z)).setPosition(...pos);
  obj.matrixWorldNeedsUpdate = true;
}
function ik(a, b, l1, l2, pole) {
  let v = sub(b, a), d = Math.min(len(v), (l1 + l2) * .9995); d = Math.max(d, Math.abs(l1 - l2) + .02);
  const u = norm(v), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  return add(add(a, mul(u, x)), mul(norm(sub(pole, mul(u, dot(pole, u)))), h));
}

const RINGS = 9, SEG = 32;
function skin() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RINGS * (SEG + 1) * 3), 3));
  const idx = [];
  for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < SEG; j++) {
    const a = i * (SEG + 1) + j, b = a + SEG + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  g.setIndex(idx); return g;
}

export class Figure {
  constructor() {
    this.group = new THREE.Group();
    const mat = (c, r = .8) => new THREE.MeshStandardMaterial({ color: c, roughness: r, side: THREE.DoubleSide });
    this.parts = {};
    const SHIRT = 0xf4f5f2, PANTS = 0x33424d, SKIN = 0xd9a582;
    const part = (key, color) => { const m = mat(color); m.userData.base = new THREE.Color(color); (this.parts[key] ??= []).push(m); return m; };
    const mk = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; this.group.add(o); return o; };

    this.chest = mk(skin(), part('chest', SHIRT));
    this.core = mk(skin(), part('core', SHIRT));
    this.hips = mk(skin(), part('hips', PANTS));
    this.belt = mk(skin(), mat(0x1b2328, .5));
    this.neckM = mk(limbGeo(.05, .046, .10), mat(SKIN));

    this.sides = {};
    for (const k of ['lead', 'trail']) {
      const arm = part(k + 'Arm', SHIRT), fore = part(k + 'Arm', SKIN), leg = part(k + 'Leg', PANTS), shin = part(k + 'Leg', PANTS);
      const shoe = new THREE.Group(); this.group.add(shoe);
      const sm = mat(0xfafafa, .5), sole = mat(0x24303a);
      const g1 = new THREE.SphereGeometry(1, 24, 14), b1 = new THREE.Mesh(g1, sm); b1.scale.set(.048, .05, .135); b1.position.set(0, .038, .055);
      const b2 = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, .02, 28), sole); b2.scale.set(.05, 1, .14); b2.position.set(0, .01, .055);
      const b3 = new THREE.Mesh(g1, sm); b3.scale.set(.044, .055, .055); b3.position.set(0, .06, -.02);
      for (const b of [b1, b2, b3]) { b.castShadow = true; shoe.add(b); }
      this.sides[k] = {
        shoulder: mk(new THREE.SphereGeometry(.066, 20, 14), arm),
        upper: mk(limbGeo(.058, .045, .30), arm), fore: mk(limbGeo(.041, .029, .27), fore),
        hand: mk(new THREE.SphereGeometry(.04, 18, 12), k === 'lead' ? part('hands', 0xffffff) : part('hands', SKIN)),
        thigh: mk(limbGeo(.083, .058, .42), leg), shin: mk(limbGeo(.055, .037, .41), shin), shoe,
      };
    }
    // 머리
    this.head = new THREE.Group(); this.group.add(this.head);
    const sk = mat(SKIN), cap = mat(0x1f6f4a), h = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), sk);
    h.scale.set(.074, .105, .09);
    const c1 = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), cap); c1.scale.set(.084, .088, .1); c1.position.y = .028;
    const c2 = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, .008, 28), cap); c2.scale.set(.068, 1, .075); c2.position.set(0, .032, .095); c2.rotation.x = .12;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(.013, .035, 10), sk); nose.position.set(0, -.012, .092); nose.rotation.x = -.35;
    for (const o of [h, c1, c2, nose]) { o.castShadow = true; this.head.add(o); }

    // 클럽
    this.shaft = mk(new THREE.CylinderGeometry(.0065, .0048, 1, 12), new THREE.MeshStandardMaterial({ color: 0x8f989e, metalness: .55, roughness: .35 }));
    this.grip = mk(new THREE.CylinderGeometry(.0145, .011, .27, 14), mat(0x20272c));
    this.heads = { driver: this.driverHead(), iron: this.ironHead() };
    this.group.add(this.heads.driver, this.heads.iron);
    this.heat = false; this.hot = new THREE.Color(0xe5481d);
  }

  // 바른 자세를 겹쳐 보여 주는 반투명 마네킹
  ghost(color, opacity) {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: true, polygonOffset: true, polygonOffsetFactor: 6, polygonOffsetUnits: 400 });
    this.group.traverse((o) => { if (o.isMesh) { o.material = m; o.castShadow = o.receiveShadow = false; o.renderOrder = -1; } });
    this.parts = {}; return this;
  }
  faceMat() { return new THREE.MeshStandardMaterial({ color: 0x257de0, roughness: .45, metalness: .1, side: THREE.DoubleSide }); }
  driverHead() {
    const g = new THREE.Group(), geo = new THREE.SphereGeometry(1, 40, 28), p = geo.attributes.position, tl = Math.tan(10.5 * D);
    for (let i = 0; i < p.count; i++) {
      let x = -.045 + p.getX(i) * .064, y = p.getY(i) * .031, z = p.getZ(i) * .061;
      if (y < -.02) y = -.02 + (y + .02) * .3;
      const lim = .005 - y * tl; if (x > lim) x = lim;
      p.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x1a2126, roughness: .3, metalness: .35 })));
    const f = new THREE.Mesh(new THREE.CircleGeometry(1, 32), this.faceMat());
    f.scale.set(.043, .021, 1); f.rotation.order = 'ZYX'; f.rotation.set(0, Math.PI / 2, 10.5 * D); f.position.set(.0065, .001, 0); g.add(f);
    g.traverse((o) => { o.castShadow = true; }); return g;
  }
  ironHead() {
    const g = new THREE.Group(), s = new THREE.Shape();
    s.moveTo(-.036, -.018); s.lineTo(.028, -.02); s.quadraticCurveTo(.044, -.017, .043, .012); s.quadraticCurveTo(.041, .036, .028, .034); s.lineTo(-.036, .004); s.closePath();
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .010, bevelEnabled: true, bevelSize: .0015, bevelThickness: .0015, bevelSegments: 2 }), new THREE.MeshStandardMaterial({ color: 0x9aa4aa, metalness: .55, roughness: .35 }));
    const face = new THREE.Mesh(new THREE.ShapeGeometry(s), this.faceMat()); face.position.z = .0125; face.scale.set(.94, .94, 1);
    const inner = new THREE.Group(); inner.add(body, face);
    for (let i = 0; i < 5; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(.046, .0009, .0006), new THREE.MeshBasicMaterial({ color: 0xffffff })); l.position.set(.006, -.012 + i * .0055, .0131); inner.add(l); }
    // 도형 평면(XY) -> 토우(Z)/위(Y), 앞면 = +X
    inner.matrixAutoUpdate = false;
    const a = 33 * D;
    inner.matrix.makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-Math.sin(a), Math.cos(a), 0), new THREE.Vector3(Math.cos(a), Math.sin(a), 0)).setPosition(-.012, 0, 0);
    // 행렬식이 -1(거울상)이 되지 않도록: x×y = z 확인됨(-)이면 DoubleSide로 충분
    g.add(inner); g.traverse((o) => { o.castShadow = true; }); return g;
  }

  fill(mesh, prof, st) {
    const p = mesh.geometry.attributes.position; let q = 0;
    for (let i = 0; i < RINGS; i++) {
      const u = i / (RINGS - 1) * (prof.length - 1), k = Math.min(prof.length - 2, Math.floor(u)), f = u - k, e = f * f * (3 - 2 * f);
      const A = prof[k], B = prof[k + 1], h = A[0] + (B[0] - A[0]) * f, w = A[1] + (B[1] - A[1]) * e, d = A[2] + (B[2] - A[2]) * e;
      const m = Math.min(1, Math.max(0, (h + .02) / .34)), tw = m * m * (3 - 2 * m);
      const y = norm(mix(st.pf.y, st.tf.y, tw)); let x = norm(mix(st.pf.x, st.tf.x, tw)); x = norm(sub(x, mul(y, dot(x, y)))); const z = cross(x, y);
      // 허리 쪽은 약간 뒤로 (S자 척추)
      const c = add(st.pelvis, add(mul(h < 0 ? st.pf.y : st.spine, h), mul(z, -.008)));
      for (let j = 0; j <= SEG; j++) {
        const a = j / SEG * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), sq = Math.pow(Math.abs(ca) ** 2.5 + Math.abs(sa) ** 2.5, -1 / 2.5);
        const v = add(c, add(mul(x, ca * sq * w), mul(z, sa * sq * d)));
        p.array[q++] = v[0]; p.array[q++] = v[1]; p.array[q++] = v[2];
      }
    }
    p.needsUpdate = true; mesh.geometry.computeVertexNormals();
  }

  update(r, swing, t) {
    const b = r.b, c = swing.club;
    this.fill(this.hips, [[-.13, .125, .09], [-.06, .172, .125], [.02, .165, .12], [.09, .148, .105]], b);
    this.fill(this.belt, [[.072, .1535, .1115], [.085, .1525, .1105], [.1, .1505, .1085]], b);
    this.fill(this.core, [[.085, .15, .107], [.18, .143, .103], [.29, .163, .114]], b);
    this.fill(this.chest, [[.285, .163, .114], [.37, .181, .124], [.45, .186, .115], [.515, .135, .085], [.55, .058, .056]], b);

    // 머리: 임팩트 직후까지 공을 보고, 이후 타겟을 따라감
    const hb = add(b.neck, mul(b.spine, .01)), look = Math.min(1, Math.max(0, (t - T_IMPACT - .03) / .35)), e = look * look * (3 - 2 * look);
    const hc = add(add(hb, mul(norm(mix(b.spine, UP, .35)), .155)), mul(b.tf.z, .012 * (1 - e)));
    const gz = norm(mix(norm(sub([-.05, 0, 0], hc)), norm([1, .05, .25]), e));
    let hx = norm(cross(mix(b.spine, UP, e * .6), gz)); const hy = cross(gz, hx);
    // 얼굴은 시선보다 조금 덜 숙인다
    const hz = norm(add(gz, mul(hy, .45 * (1 - e)))), hy2 = cross(hz, hx);
    basis(this.head, hx, hy2, hz, hc);
    place(this.neckM, hb, hc);

    const H = { lead: r.hands, trail: add(r.hands, mul(r.s, GRIP_GAP)) };
    for (const k of ['lead', 'trail']) {
      const o = this.sides[k], sg = k === 'lead' ? 1 : -1;
      let sh = k === 'lead' ? b.shL : b.shT; const hp = H[k];
      const wr = add(hp, mul(norm(add(norm(sub(sh, hp)), mul(r.s, -.45))), .06));
      const gap = len(sub(wr, sh)) - .565; if (gap > 0) sh = add(sh, mul(norm(sub(wr, sh)), gap));
      const pole = add(add([0, -1, 0], mul(b.tf.x, sg * .25)), mul(b.tf.z, -.25));
      const el = ik(sh, wr, .30, .27, pole);
      o.shoulder.position.set(...sh); place(o.upper, sh, el); place(o.fore, el, wr);
      const hz = norm(sub(hp, wr)); let hxx = norm(cross(r.s, hz));
      basis(o.hand, mul(hxx, .85), mul(cross(hz, hxx), 1.15), mul(hz, 1.15), mix(wr, hp, .85));

      // 다리
      const hip = add(b.pelvis, add(mul(b.pf.x, sg * .092), mul(b.pf.y, -.035)));
      const cx = -c.ballFwd, zf = swing.pz + .11, lift = k === 'trail' ? r.heelT : 0;
      const yaw = (k === 'lead' ? 22 : -8 + lift * .75) * D; // + : 타겟 쪽으로 열림
      const fz = [Math.sin(yaw), 0, Math.cos(yaw)], fx = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const ank0 = [cx + sg * c.stance / 2, 0, zf], toe0 = add(ank0, mul([Math.sin(-8 * D), 0, Math.cos(-8 * D)], .13));
      const la = lift * D, zz = add(mul(fz, Math.cos(la)), mul(UP, -Math.sin(la))), yy = cross(zz, fx);
      const org = k === 'trail' ? sub(toe0, mul(zz, .13)) : ank0;
      if (k === 'trail') org[1] = Math.max(0, org[1]);
      basis(o.shoe, fx, yy, zz, org);
      const ank = add(org, mul(yy, .085));
      let hipP = hip; const over = len(sub(ank, hip)) - .825; if (over > 0) hipP = add(hip, mul(norm(sub(ank, hip)), over));
      const kn = ik(hipP, ank, .42, .41, add(mul(fz, 1), mul(b.pf.z, .35)));
      place(o.thigh, hipP, kn); place(o.shin, kn, ank);
      o.foot = org;
    }

    // 클럽
    const toe = cross(r.s, r.n0), lie = c.lie * D;
    const U = add(mul(r.s, -Math.sin(lie)), mul(toe, Math.cos(lie))), Z = add(mul(r.s, Math.cos(lie)), mul(toe, Math.sin(lie)));
    for (const k in this.heads) this.heads[k].visible = k === swing.key;
    basis(this.heads[swing.key], r.n0, U, Z, r.head);
    const heel = add(r.head, add(mul(Z, swing.key === 'driver' ? -.04 : -.034), add(mul(U, swing.key === 'driver' ? .018 : -.004), mul(r.n0, -.014))));
    const butt = add(r.hands, mul(r.s, -.065)), sd = norm(sub(heel, butt)), L = len(sub(heel, butt));
    this.shaft.scale.y = L; this.shaft.position.set(...add(butt, mul(sd, L / 2))); this.shaft.quaternion.setFromUnitVectors(yAxis, V(mul(sd, -1)));
    this.grip.position.set(...add(butt, mul(sd, .135))); this.grip.quaternion.copy(this.shaft.quaternion);

    for (const k in this.parts) {
      const a = this.heat ? swing.m[k](t) : 0;
      for (const m of this.parts[k]) m.color.copy(m.userData.base).lerp(this.hot, this.heat ? Math.max(0, (a - .2) / .8) ** 1.3 * .95 : 0);
    }
  }
}
