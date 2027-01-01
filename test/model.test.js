// node --test : 모델이 물리적으로 말이 되는지 확인
import test from 'node:test'; import assert from 'node:assert/strict';
import { Swing, T, T_IMPACT, T_TOP, D, flight, shotName } from '../js/model.js';
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} ≉ ${b}`);
for (const key of ['driver', 'iron']) test(key, () => {
  const s = new Swing(key);
  for (const [path, face] of [[0, 0], [6, -2], [-6, 2], [8, 8]]) {
    s.setDelivery(path, face);
    const r = s.club3(T_IMPACT), v = s.vel(T_IMPACT);
    near(Math.atan2(v[2], v[0]) / D, path, .01, '패스'); near(Math.atan2(r.n0[2], r.n0[0]) / D, face, .01, '페이스');
    near(r.head[0], -s.club.sweet, .01, '헤드 x'); near(r.head[1], s.club.teeY, .002, '헤드 y');
  }
  s.setDelivery(0, 0);
  near(s.at(T_IMPACT).speed, s.mph, 1.5, '헤드 스피드');
  const f1 = s.at(T_IMPACT).Fn; s.mph *= 1.2; near(s.at(T_IMPACT).Fn / f1, 1.44, .03, '힘은 속도의 제곱'); s.mph /= 1.2;
  const peak = {}; for (const x of s.S) if (x.t > T_TOP) for (const k in x.w0) if (!peak[k] || x.w0[k] > peak[k].w) peak[k] = { w: x.w0[k], t: x.t };
  assert.ok(peak.pelvis.t < peak.thorax.t && peak.thorax.t <= peak.arm.t && peak.arm.t < peak.club.t, JSON.stringify(peak));
  for (const x of s.S) assert.ok(x.head[1] > .01, `헤드가 땅속: ${x.t}`);
  assert.ok(key === 'driver' ? s.aoa > 0 : s.aoa < 0);
});
test('구질 방향', () => {
  const f = (path, face) => flight({ mph: 95, path, face, aoa: 2, club: 'driver' });
  near(f(0, 0).side, 0, .01, '직선'); assert.ok(f(-6, 2).side > 15); assert.ok(f(6, -1).side < -10);
  assert.equal(shotName(0, 0), '스트레이트'); assert.equal(shotName(2, 4), '드로우'); assert.equal(shotName(2, -6), '슬라이스');
});
test('문제 동작은 자료의 방향으로 벗어난다', () => {
  for (const c of ['driver', 'iron']) {
    const ok = new Swing(c).posture(T_IMPACT), ee = new Swing(c, 'extension').posture(T_IMPACT), sh = new Swing(c, 'shoulder');
    near(ok.hip, 36, 1, '프로 골반'); near(ok.tilt, 39, 3, '프로 어깨'); near(ok.thrust, 0, 2.3, '골반 밀림');
    assert.ok(ee.thrust > 6); near(ee.hip, 20, 2, '아마추어 골반'); near(sh.posture(T_IMPACT).tilt, 27.5, 4, '아마추어 어깨');
    const a = new Swing(c).posture(T[4]), b = sh.posture(T[4]);
    assert.ok(a.tilt < -10 && b.tilt > a.tilt + 8 && b.lead > a.lead + 4, JSON.stringify([a, b]));
    for (const f of ['extension', 'shoulder', 'casting', 'sway']) { const s = new Swing(c, f); near(s.club3(T_IMPACT).head[1], s.club.teeY, .002, f); near(s.at(T_IMPACT).speed, s.mph, 2, f + ' 속도'); }
  }
});
test('비거리가 투어 평균과 5% 이내', () => {
  const y = (mph, aoa, club) => flight({ mph, path: 0, face: 0, aoa, club }).carry * 1.0936;
  near(y(115, -.9, 'driver'), 282, 14, '드라이버'); near(y(92, -3.9, 'iron'), 176, 9, '7번');
});
