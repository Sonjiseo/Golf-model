// 스윙 모델: 키프레임(관절각) -> C2 스플라인 -> 클럽 궤적 -> 미분으로 힘 계산.
// 좌표계(m): +x 타겟 방향, +y 위, +z 골퍼가 바라보는 방향(몸 -> 공). 공은 원점 위. 오른손 골퍼 기준.
export const D = Math.PI / 180;
export const G = 9.81;
export const MPH = 2.23694;

// ---------- 벡터 ----------
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => mul(a, 1 / (len(a) || 1));
export const mix = (a, b, t) => add(a, mul(sub(b, a), t));
export const rot = (v, k, a) => { // k축(단위벡터) 기준 회전
  const c = Math.cos(a), s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
};
const UP = [0, 1, 0];

// ---------- C2 3차 스플라인 (양 끝 속도 0) ----------
function spline(ts, ys) {
  const n = ts.length, a = [], b = [], c = [], d = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      const h = ts[1] - ts[0];
      a[i] = 0; b[i] = 2 * h; c[i] = h; d[i] = 6 * (ys[1] - ys[0]) / h;
    } else if (i === n - 1) {
      const h = ts[i] - ts[i - 1];
      a[i] = h; b[i] = 2 * h; c[i] = 0; d[i] = -6 * (ys[i] - ys[i - 1]) / h;
    } else {
      const h0 = ts[i] - ts[i - 1], h1 = ts[i + 1] - ts[i];
      a[i] = h0; b[i] = 2 * (h0 + h1); c[i] = h1;
      d[i] = 6 * ((ys[i + 1] - ys[i]) / h1 - (ys[i] - ys[i - 1]) / h0);
    }
  }
  for (let i = 1; i < n; i++) { const m = a[i] / b[i - 1]; b[i] -= m * c[i - 1]; d[i] -= m * d[i - 1]; }
  const M = []; M[n - 1] = d[n - 1] / b[n - 1];
  for (let i = n - 2; i >= 0; i--) M[i] = (d[i] - c[i] * M[i + 1]) / b[i];
  return (t) => {
    if (t <= ts[0]) return ys[0];
    if (t >= ts[n - 1]) return ys[n - 1];
    let i = 0; while (t > ts[i + 1]) i++;
    const h = ts[i + 1] - ts[i], u = (ts[i + 1] - t) / h, v = (t - ts[i]) / h;
    return u * ys[i] + v * ys[i + 1] + ((u ** 3 - u) * M[i] + (v ** 3 - v) * M[i + 1]) * h * h / 6;
  };
}
// 단조 보간(오버슈트 없음) - 체중, 근육 활성도처럼 범위를 넘으면 안 되는 값에 사용
function pchip(ts, ys) {
  const n = ts.length, m = new Array(n).fill(0), s = [];
  for (let i = 0; i < n - 1; i++) s[i] = (ys[i + 1] - ys[i]) / (ts[i + 1] - ts[i]);
  for (let i = 1; i < n - 1; i++) m[i] = s[i - 1] * s[i] <= 0 ? 0 : 2 * s[i - 1] * s[i] / (s[i - 1] + s[i]);
  return (t) => {
    if (t <= ts[0]) return ys[0];
    if (t >= ts[n - 1]) return ys[n - 1];
    let i = 0; while (t > ts[i + 1]) i++;
    const h = ts[i + 1] - ts[i], x = (t - ts[i]) / h, x2 = x * x, x3 = x2 * x;
    return (2 * x3 - 3 * x2 + 1) * ys[i] + (x3 - 2 * x2 + x) * h * m[i] + (3 * x2 - 2 * x3) * ys[i + 1] + (x3 - x2) * h * m[i + 1];
  };
}

// ---------- 키프레임: P1 ... P10 ----------
export const T = [0, 0.34, 0.56, 0.84, 1.00, 1.075, 1.12, 1.168, 1.27, 1.80];
export const T_IMPACT = T[6], T_TOP = T[3], T_END = T[9];

const BODY = {
  // 골반: 회전(+ 백스윙), 타겟방향 이동, 높이 변화
  pelvis: [0, 16, 32, 42, -2, -28, -36, -43, -60, -88],
  px: [0, -0.015, -0.02, -0.005, 0.06, 0.085, 0.10, 0.11, 0.13, 0.17],
  pz: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  py: [0, 0, -0.005, -0.01, -0.035, -0.015, 0.01, 0.02, 0.025, 0.03],
  // 흉곽: 회전, 앞숙임, 옆기울기(+ 타겟 반대쪽)
  thorax: [0, 36, 68, 88, 50, 3, -22, -40, -70, -112],
  fwd: [36, 36, 35, 33, 36, 34, 31, 29, 23, 3],
  side: [5, 1, -4, -7, 5, 22, 32, 34, 27, 5],
  // 리드암 / 샤프트: 스윙 플레인 위 각도(0 = 공쪽, 90 = 타겟 반대쪽 수평)
  arm: [null, 44, 90, 146, 90, 32, null, -32, -84, -152],
  armOut: [null, -28, -14, 0, -8, -24, null, -24, -10, 6],
  reach: [null, .655, .655, .65, .655, .655, null, .655, .60, .40],
  shaft: [null, 90, 175, 262, 192, 90, null, -90, -190, -300],
  shaftOut: [0, 0, -2, -4, -4, 0, 0, 0, 2, 14],
  // 페이스 롤: 궤도 접선 기준(+ 오픈)
  roll: [null, 0, 2, 4, 14, 20, null, -18, -14, 0],
  // 발: 뒤꿈치 들림
  heelT: [0, 0, 0, 0, 4, 16, 28, 38, 55, 76],
  // 지면 반력(체중 대비, 수직). 문헌에서 흔히 보고되는 패턴을 단순화한 교육용 값
  grfL: [.50, .38, .27, .25, 1.45, 1.30, 1.05, .85, .80, .90],
  grfT: [.50, .62, .74, .75, .42, .30, .22, .18, .15, .10],
};
// 문제 동작: 기본 키프레임에 더하는 변화량(강도 1 기준). 임팩트 값은 아마추어 자료 쪽으로 맞춤
export const FAULTS = {
  // 골반이 공 쪽으로 약 10cm 밀리고 상체가 일어섬. 골반 회전은 20° 부근에서 멈춤
  extension: { pz: [0, 0, 0, .01, .045, .085, .10, .10, .08, 0], py: [0, 0, 0, 0, .025, .04, .04, .03, .01, 0], fwd: [0, 0, 0, 0, -6, -12, -15, -14, -8, 0], pelvis: [0, 0, 0, 0, 6, 13, 16, 14, 8, 0], side: [0, 0, 0, 0, 0, -6, -10, -9, -4, 0] },
  // 전환부터 가슴이 들리며 왼쪽 어깨가 먼저 올라감. 임팩트 어깨 기울기는 오히려 줄어듦
  shoulder: { fwd: [0, 0, 0, -3, -13, -15, -15, -12, -6, 0], side: [0, 0, 0, 4, 12, -2, -13, -14, -8, 0], thorax: [0, 0, 0, 0, -18, -14, -10, -6, 0, 0], py: [0, 0, 0, .005, .015, .02, .02, .01, 0, 0] },
  // 손목 각이 일찍 풀림
  casting: { shaft: [0, 0, 0, -6, -48, -24, 0, 0, 0, 0], pelvis: [0, 0, 0, 0, 8, 9, 7, 5, 0, 0] },
  // 백스윙에서 골반이 오른쪽으로 밀림
  sway: { px: [0, -.05, -.095, -.11, -.08, -.05, -.03, -.02, 0, 0], pelvis: [0, -4, -10, -12, -4, 0, 4, 4, 0, 0], side: [0, 0, 2, 4, 0, -4, -6, -5, 0, 0] },
};
// 부위별 힘 사용 강도(0~1). 측정값이 아닌 교육용 개념값
export const MUSCLES = {
  leadLeg:  [.25, .2, .2, .25, .8, 1, .9, .7, .5, .35],
  trailLeg: [.25, .45, .65, .75, .6, .5, .4, .3, .2, .1],
  hips:     [.15, .25, .4, .5, .95, .9, .7, .5, .35, .2],
  core:     [.2, .35, .55, .7, .85, 1, .85, .65, .45, .25],
  chest:    [.1, .3, .4, .5, .6, .85, .9, .7, .4, .2],
  leadArm:  [.15, .3, .35, .4, .6, .7, .8, .6, .35, .15],
  trailArm: [.1, .15, .25, .35, .4, .7, .9, .8, .4, .15],
  hands:    [.3, .3, .35, .4, .4, .5, .7, .55, .4, .25],
};

export const CLUBS = {
  driver: {
    name: '드라이버', L: 1.07, lie: 48, lean: -1, leanAddr: -3, loft: 10.5, teeY: .055, headM: .200, shaftM: .11,
    stance: .56, ballFwd: .22, pelvisY: .90, speed: 95, aoaText: '+1 ~ +4° (올려치기)', sweet: .028,
  },
  iron: {
    name: '7번 아이언', L: .87, lie: 58, lean: 9, leanAddr: 4, loft: 33, teeY: .0213, headM: .270, shaftM: .13,
    stance: .42, ballFwd: .06, pelvisY: .885, speed: 80, aoaText: '-2 ~ -5° (내려치기)', sweet: .024,
  },
};

const LEAD_SH = .19, TORSO = .49, FULL_REACH = .665;
export const GRIP_GAP = .085; // 리드손 -> 트레일손 간격

export class Swing {
  constructor(clubKey, fault = null, amount = 1) {
    const c = this.club = CLUBS[clubKey];
    this.key = clubKey;
    this.path = 0; this.face = 0; this.mph = c.speed;
    const P = (c.lie - 2) * D;
    this.e1 = [1, 0, 0];
    this.e2 = [0, Math.sin(P), -Math.cos(P)];      // 플레인 위쪽
    this.en = norm(cross(this.e1, this.e2));         // 플레인 법선
    if (this.en[1] < 0) this.en = mul(this.en, -1);

    const key = (k, on = true) => BODY[k].map((v, i) => v === null ? null : v + (on && fault ? (FAULTS[fault][k]?.[i] ?? 0) * amount : 0));
    const sp = (k, on) => spline(T, key(k, on));
    this.f = {};
    const BK = ['pelvis', 'px', 'py', 'pz', 'thorax', 'fwd', 'side', 'heelT'];
    for (const k of BK) this.f[k] = sp(k, false); // 공과의 거리는 정상 동작 기준으로 정함
    for (const k of ['grfL', 'grfT']) this.f[k] = pchip(T, BODY[k]);
    this.m = {};
    for (const k in MUSCLES) this.m[k] = pchip(T, MUSCLES[k]);

    // 임팩트에서 리드암이 거의 펴지도록 공과의 거리를 결정
    this.pz = 0;
    const impDir = norm([-Math.sin(c.lean * D), -Math.sin(c.lie * D), Math.cos(c.lie * D)]);
    const h7 = sub([-c.sweet, c.teeY, 0], mul(impDir, c.L)), s7 = this.body(T_IMPACT).hub;
    const gx = h7[0] - s7[0], gy = h7[1] - s7[1];
    this.pz = h7[2] - s7[2] - Math.sqrt(Math.max(0, .65 ** 2 - gx * gx - gy * gy));
    for (const k of BK) this.f[k] = sp(k);

    // 어드레스·임팩트에서는 헤드가 정확히 공 뒤에 오도록 팔 각도를 역산
    const arm = [...BODY.arm], out = [...BODY.armOut], reach = [...BODY.reach], shaft = key('shaft'), so = [...BODY.shaftOut];
    for (const [i, lean] of [[0, c.leanAddr], [6, c.lean]]) {
      const head = [-c.sweet - (i ? 0 : .02), i ? c.teeY : Math.min(c.teeY, .03), 0];
      const dir = norm([-Math.sin(lean * D), -Math.sin(c.lie * D), Math.cos(c.lie * D)]);
      const hands = sub(head, mul(dir, c.L));
      const v = sub(hands, this.body(T[i]).hub);
      const n = norm(v);
      arm[i] = Math.atan2(-dot(n, this.e1), -dot(n, this.e2)) / D;
      out[i] = Math.asin(dot(n, this.en)) / D;
      reach[i] = len(v);
      shaft[i] = Math.atan2(-dot(dir, this.e1), -dot(dir, this.e2)) / D;
      so[i] = Math.asin(dot(dir, this.en)) / D;
    }
    this.keys = { arm, out, reach, shaft, so };
    this.f.arm = spline(T, arm); this.f.armOut = spline(T, out);
    this.f.reach = pchip(T, reach);
    this.f.shaft = spline(T, shaft); this.f.shaftOut = spline(T, so);
    this.f.roll = spline(T, BODY.roll.map((r) => r ?? 0));
    this.setDelivery(0, 0);
  }

  // 교정용 자세 수치
  posture(t) {
    const b = this.body(t), a = this.body(0);
    return {
      thrust: (b.pelvis[2] - a.pelvis[2]) * 100, sway: (b.pelvis[0] - a.pelvis[0]) * 100,
      tilt: Math.asin((b.shL[1] - b.shT[1]) / (2 * LEAD_SH)) / D, lead: (b.shL[1] - a.shL[1]) * 100,
      hip: -this.f.pelvis(t), fwd: this.f.fwd(t), lag: this.at(t).hinge,
    };
  }
  inPlane(a, o) { // 플레인 각도 -> 방향벡터
    const ca = Math.cos(a * D), sa = Math.sin(a * D), co = Math.cos(o * D), so = Math.sin(o * D);
    return add(mul(add(mul(this.e2, -ca), mul(this.e1, -sa)), co), mul(this.en, so));
  }

  body(t) {
    const c = this.club, f = this.f, cx = -c.ballFwd;
    const pelvis = [cx + f.px(t), c.pelvisY + f.py(t), this.pz + f.pz(t)];
    const fw = f.fwd(t) * D, sd = f.side(t) * D;
    const spine = norm([-Math.sin(sd), Math.cos(fw) * Math.cos(sd), Math.sin(fw) * Math.cos(sd)]);
    const turnP = -f.pelvis(t) * D, turnT = -f.thorax(t) * D;
    // 골반은 척추보다 절반쯤 덜 숙인 축으로 회전
    const pUp = norm(add(mul(spine, .45), mul(UP, .55)));
    const frame = (up, a) => {
      const x0 = norm(sub([1, 0, 0], mul(up, up[0])));
      const x = rot(x0, up, a);
      return { x, y: up, z: cross(x, up) }; // x: 리드쪽, z: 몸 앞쪽
    };
    const pf = frame(pUp, turnP), tf = frame(spine, turnT);
    const neck = add(pelvis, mul(spine, TORSO + .07));
    const shMid = add(pelvis, mul(spine, TORSO));
    const shL = add(shMid, add(mul(tf.x, LEAD_SH), mul(tf.z, .02)));
    const shT = add(shMid, add(mul(tf.x, -LEAD_SH), mul(tf.z, .02)));
    // 팔이 도는 중심: 리드 어깨
    return { pelvis, spine, pf, tf, neck, shMid, shL, shT, hub: shL };
  }

  base(t) { // 딜리버리(페이스/패스) 적용 전 클럽
    const f = this.f, b = this.body(t);
    const hands = add(b.hub, mul(this.inPlane(f.arm(t), f.armOut(t)), f.reach(t)));
    const s = this.inPlane(f.shaft(t), f.shaftOut(t));
    const head = add(hands, mul(s, this.club.L));
    // 낮게 끄는 테이크어웨이에서 헤드가 지면을 파고들지 않게 살짝 들어줌
    const low = Math.min(.03, this.club.teeY) - head[1], q = .012, w = Math.min(1, Math.max(0, (T[2] - t) / (T[2] - T[1])));
    const lift = t < T[2] ? q * (Math.log1p(Math.exp(low / q)) - Math.LN2) * w * w * (3 - 2 * w) : Math.max(0, low);
    hands[1] += lift; head[1] += lift;
    return { b, hands, s, head };
  }
  weight(t) { // 임팩트 부근에서만 패스/페이스 편차 적용
    const g = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (6 * x - 15) + 10); };
    return t < T_IMPACT ? g((t - T[3]) / (T[5] - T[3])) : 1 - g((t - T[7]) / (T[9] - T[7]));
  }
  club3(t) {
    const r = this.base(t), y = this.yaw * this.weight(t);
    if (y) {
      // 공을 지나는 수직축으로 궤도만 회전 -> 클럽 패스가 정확히 그만큼 바뀜
      r.hands = rot(r.hands, UP, y); r.s = rot(r.s, UP, y); r.head = rot(r.head, UP, y);
    }
    const tan = this.inPlane(this.f.shaft(t) - 90, 0);
    let n = y ? rot(tan, UP, y) : tan;
    n = norm(sub(n, mul(r.s, dot(n, r.s))));
    const roll = this.f.roll(t) + this.faceRoll * this.weight(t) + this.sq(t);
    r.n0 = rot(n, r.s, roll * D);
    r.roll = roll;
    return r;
  }
  sq(t) { // 어드레스/임팩트 리딩엣지를 수평으로 맞추는 보정
    return this.sqI ? this.sqA * Math.max(0, 1 - t / T[1]) ** 2 + this.sqI * this.weight(t) : 0;
  }
  // 로프트를 눕힌 실제 페이스 법선
  faceNormal(r) {
    const toe = cross(r.s, r.n0);
    return norm(rot(r.n0, toe, this.club.loft * D));
  }
  vel(t, h = 2e-4) { return mul(sub(this.club3(t + h).head, this.club3(t - h).head), 1 / (2 * h)); }

  setDelivery(path, face) { // 도(+ 인투아웃 / + 오픈). 타겟라인 기준
    this.path = path; this.face = face;
    this.yaw = 0; this.faceRoll = 0; this.sqA = 0; this.sqI = 0;
    // +x에서 타겟 오른쪽은 +z 쪽(골퍼가 +z를 봄: 오른쪽이 -x, 타겟을 볼 때 오른쪽은 +z)
    const v = this.vel(T_IMPACT);
    const nat = Math.atan2(v[2], v[0]);
    this.yaw = nat - path * D; // Y축 회전은 +z를 줄이는 방향이 +
    const yawOf = (t, r) => { const n = this.club3(t).n0; return Math.atan2(n[2], n[0]) / D; };
    const solve = (t, set, goal) => {
      let x0 = 0, x1 = 5; set(x0); let y0 = yawOf(t) - goal; set(x1); let y1 = yawOf(t) - goal;
      for (let i = 0; i < 20 && Math.abs(y1) > 1e-7; i++) {
        const x2 = x1 - y1 * (x1 - x0) / (y1 - y0); x0 = x1; y0 = y1; x1 = x2; set(x1); y1 = yawOf(t) - goal;
      }
      return x1;
    };
    // 스퀘어 기준 롤을 구한 뒤, 거기에 사용자가 준 페이스 편차를 더한다
    solve(T_IMPACT, (x) => { this.sqI = x; }, 0);
    solve(0, (x) => { this.sqA = x; }, 0);
    solve(T_IMPACT, (x) => { this.faceRoll = x; }, face);
    this.sample();
  }

  // ---------- 시계열: 속도, 힘, 각속도 ----------
  sample() {
    const dt = this.dt = .002, n = this.n = Math.round(T_END / dt) + 1, c = this.club;
    const S = this.S = [];
    const mT = c.headM + c.shaftM, bal = (c.headM + c.shaftM * .42) / mT; // 무게중심 위치(샤프트 비율)
    for (let i = 0; i < n; i++) {
      const t = i * dt, r = this.club3(t);
      S.push({ t, head: r.head, hands: r.hands, s: r.s, n0: r.n0, com: add(r.hands, mul(r.s, c.L * bal)), roll: r.roll });
    }
    const at = (i) => S[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < n; i++) {
      const a = at(i - 1), b = at(i + 1), h = b.t - a.t, t = S[i].t;
      S[i].v0 = mul(sub(b.head, a.head), 1 / h);
      S[i].hv0 = len(sub(b.hands, a.hands)) / h;
      const w = (k) => (this.f[k](t + dt) - this.f[k](t - dt)) / (2 * dt);
      S[i].w0 = { pelvis: Math.abs(w('pelvis')), thorax: Math.abs(w('thorax')), arm: Math.abs(w('arm')), club: Math.abs(w('shaft')) };
      const p = at(i - 2).com, q = at(i + 2).com, m = S[i].com;
      S[i].a0 = i < 2 || i > n - 3 ? [0, 0, 0] : mul(add(sub(p, m), sub(q, m)), 1 / (4 * dt * dt));
    }
    // 가속도 잔떨림 제거(5점 이동평균)
    const raw = S.map((s) => s.a0);
    for (let i = 3; i < n - 3; i++) {
      let s = [0, 0, 0]; for (let k = -3; k <= 3; k++) s = add(s, raw[i + k]);
      S[i].a0 = mul(s, 1 / 7);
    }
    this.v0 = len(this.vel(T_IMPACT)) * MPH; // 모델 고유 헤드스피드
    this.aoa = Math.atan2(this.vel(T_IMPACT)[1], Math.hypot(this.vel(T_IMPACT)[0], this.vel(T_IMPACT)[2])) / D;
  }
  get k() { return this.mph / this.v0; } // 시간 배율: 힘은 k²에 비례

  at(t) { // 화면 표시용 상태 전부
    const r = this.club3(t), k = this.k, x = Math.max(0, Math.min(this.n - 1.001, t / this.dt)), i = Math.floor(x), f = x - i;
    const p = this.S[i], q = this.S[i + 1], lin = (a, b) => a + (b - a) * f;
    const S = { a0: mix(p.a0, q.a0, f), v0: mix(p.v0, q.v0, f), hv0: lin(p.hv0, q.hv0), w0: {} };
    for (const j in p.w0) S.w0[j] = lin(p.w0[j], q.w0[j]);
    const mT = this.club.headM + this.club.shaftM;
    const F = mul(add(mul(S.a0, k * k), [0, G, 0]), mT); // 손이 클럽에 주는 힘
    r.v = mul(S.v0, k);
    r.speed = len(r.v) * MPH; r.handSpeed = S.hv0 * k * MPH;
    r.F = F; r.Fn = len(F); r.Fpull = -dot(F, r.s);
    r.w = { pelvis: S.w0.pelvis * k, thorax: S.w0.thorax * k, arm: S.w0.arm * k, club: S.w0.club * k };
    r.face = this.faceNormal(r);
    r.grfL = this.f.grfL(t); r.grfT = this.f.grfT(t);
    r.turnP = this.f.pelvis(t); r.turnT = this.f.thorax(t);
    r.hinge = 180 - Math.acos(Math.max(-1, Math.min(1, -dot(norm(sub(r.hands, r.b.shL)), r.s)))) / D;
    r.heelT = this.f.heelT(t);
    r.reach = FULL_REACH;
    return r;
  }
}

// ---------- 공 비행 (D-plane + 항력/양력 적분) ----------
export function flight({ mph, path, face, aoa, club }) {
  const c = CLUBS[club], v = mph / MPH;
  const dyn = club === 'driver' ? 13 + .67 * aoa : c.loft - 9; // 다이내믹 로프트
  const wF = club === 'driver' ? .85 : .75;
  const launch = dyn * wF + aoa * (1 - wF), dir = face * wF + path * (1 - wF);
  const ftp = face - path, spinLoft = dyn - aoa;
  const smash = Math.max(1.1, (club === 'driver' ? 1.48 : 1.34) - .006 * Math.abs(ftp));
  const vb = v * smash;
  const spin = club === 'driver' ? 205 * spinLoft : 222 * spinLoft * mph / 80; // rpm
  const axis = Math.atan2(Math.sin(ftp * D), Math.sin(spinLoft * D)) * (club === 'driver' ? .8 : 1); // 스핀축 기울기(+ 오른쪽 휨)
  const m = .0459, A = Math.PI * .02135 ** 2, rho = 1.2, w = spin * 2 * Math.PI / 60;
  let p = [0, 0, 0], u = [vb * Math.cos(launch * D) * Math.cos(dir * D), vb * Math.sin(launch * D), vb * Math.cos(launch * D) * Math.sin(dir * D)];
  const pts = [p], h = .01; let apex = 0;
  for (let i = 0; i < 1200; i++) {
    const s = len(u), S = w * .02135 / s * Math.exp(-i * h / 25);
    const cl = Math.min(.32, 1.0 * S / (.4 + S) * .85), cd = .22 + .28 * S;
    const q = .5 * rho * A * s * s / m;
    // 양력 방향: 진행방향에 수직, 스핀축만큼 기울임
    const fwd = mul(u, 1 / s), side = norm(cross(fwd, UP)), up = cross(side, fwd);
    const lift = add(mul(up, Math.cos(axis)), mul(side, Math.sin(axis)));
    const a = add(add(mul(fwd, -q * cd), mul(lift, q * cl)), [0, -G, 0]);
    u = add(u, mul(a, h)); p = add(p, mul(u, h));
    apex = Math.max(apex, p[1]);
    if (p[1] <= 0) break;
    pts.push(p);
  }
  return { pts, launch, dir, spin, axis: axis / D, ftp, carry: p[0], side: p[2], apex, ball: vb * MPH };
}

export function shotName(face, path, flightSide) {
  const ftp = face - path;
  const start = face > 2 ? 'R' : face < -2 ? 'L' : 'C';
  const curve = ftp > 5 ? 'RR' : ftp > 1 ? 'R' : ftp < -5 ? 'LL' : ftp < -1 ? 'L' : 'C';
  if (curve === 'C') return { R: '푸시', L: '풀', C: '스트레이트' }[start];
  if (curve === 'R') return { R: '푸시 페이드', L: '풀 페이드', C: '페이드' }[start];
  if (curve === 'RR') return { R: '푸시 슬라이스', L: '풀 슬라이스', C: '슬라이스' }[start];
  if (curve === 'L') return { R: '푸시 드로우', L: '풀 드로우', C: '드로우' }[start];
  return { R: '푸시 훅', L: '풀 훅', C: '훅' }[start];
}
