import assert from 'node:assert/strict';
import {
  BLADES, CELL, DEFAULTS, OFFICIAL_GENERATOR, bladeSection, calibrate, confinedDisc, cpCurve, hydrogen, solve,
} from '../docs/simulator/js/model.js';
import { liftDrag } from '../docs/simulator/js/airfoil.js';
import { pressure } from '../docs/simulator/js/pressure.js';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b) + 1e-12, `${what}：${a} 應接近 ${b}`);
const BETZ = 16 / 27;

// 封閉流道的最大效率要等於 Garrett & Cummins 的解析解 16/27 ÷ (1 − 阻塞比)²；沒有牆壁時就是貝茲極限。
for (const eps of [1e-4, 0.1, 0.3, 0.442]) {
  let best = 0;
  for (let m = 0.01; m < 1; m += 0.001) best = Math.max(best, confinedDisc(m, eps).cp);
  near(best, BETZ / (1 - eps) ** 2, 1e-3, `阻塞比 ${eps} 的最大效率`);
}

// 空曠時任何葉片都不能超過貝茲極限。
for (const blade of Object.keys(BLADES)) {
  for (const count of [3, 6]) {
    const top = Math.max(...cpCurve({ blade, diameter: BLADES[blade].diameter, count, wind: 4 }).map((p) => p.y));
    assert.ok(top > 0.15 && top < BETZ, `${blade} ${count} 片的最大效率 ${top}`);
  }
}

// 能量守恆與歐姆定律。
for (const design of [{}, { gear: 16 }, { env: 'A', wind: 2.5, load: 80, gear: 20 }, { env: 'B', wind: 4 }, { blade: 'expo', diameter: 0.5, gear: 8 }]) {
  const r = solve(design);
  const f = r.flow;
  assert.ok(r.power > 0);
  near(f.gearLoss + f.friction + f.coil + f.load, f.rotor, 1e-5, '損失加負載');
  near(r.volt * r.amp, r.power, 1e-9, '電壓乘電流');
}

// 發電機參數要能算回大會規格表：5.9 V 時無負載 2000 rpm、失速 0.147 A。
const g = OFFICIAL_GENERATOR;
near(((5.9 - 0.011 * g.coil) / g.k) * (30 / Math.PI), 2000, 0.01, '無負載轉速');
near(5.9 / g.coil, 0.147, 0.01, '失速電流');

// 起動不了時不能發電；風向轉 90 度時也一樣。
for (const design of [{ friction: 15, gear: 40, wind: 1 }, { yaw: 90 }]) {
  const r = solve(design);
  assert.equal(r.starts, false);
  assert.equal(r.power, 0);
}

// 學習任務的目標（A 0.8 W、B 2.5 W、10 V 以內）只用基本模式就做得到，而預設設計還做不到。
const task = (design, watt) => {
  const r = solve(design);
  return r.power >= watt && r.volt <= 10;
};
assert.ok(task({ env: 'A', wind: 2.5, count: 5, pitch: -6, gear: 20, load: 60 }, 0.8));
assert.ok(task({ env: 'B', wind: 3.5, count: 6, pitch: -6, gear: 20 }, 2.5));
assert.ok(!task({ ...DEFAULTS, env: 'A', wind: 2.5 }, 0.8));
assert.ok(!task({ ...DEFAULTS, env: 'B', wind: 3.5 }, 2.5));

// 用已知修正值產生的數據，校正要找回同一個值。
const rows = [2, 3, 4, 5].map((wind) => ({ wind, load: 50, volt: solve({ gear: 16, fix: 70, wind, load: 50 }).volt }));
assert.equal(calibrate({ gear: 16 }, rows).fix, 70);

// 第一版上線的數字不能因為改版而變（學習單照這些數字寫）。
near(solve({}).power, 0.36332, 1e-3, '預設設計功率');
near(solve({ gear: 20 }).power, 1.134, 2e-3, '20 倍功率');

// 上下表面壓力差積分起來，要接近升力係數。
for (const re of [25e3, 5e4, 1e5]) {
  for (const alpha of [2, 6, 10]) {
    const { upper, lower } = pressure(alpha, re);
    const gap = upper.map((p, i) => ({ x: p.x, y: lower[i].cp - p.cp }));
    let sum = gap[0].x * gap[0].y;
    for (let i = 1; i < gap.length; i++) sum += ((gap[i].x - gap[i - 1].x) * (gap[i].y + gap[i - 1].y)) / 2;
    const { cl } = liftDrag(alpha, re);
    assert.ok(Math.abs(sum - cl) < 0.12, `攻角 ${alpha}、雷諾數 ${re}：壓力積分 ${sum}，升力係數 ${cl}`);
  }
}
assert.equal(pressure(40, 5e4), null);

// 齒輪比降低、轉得快以後，攻角要變小。
const angle = (gear, env = 'open') => bladeSection({ gear, env }, solve({ gear, env }), 0.3).alpha;
assert.ok(angle(25) > angle(16) && angle(25, 'A') > angle(16, 'A'));

// 產氫：能量守恆、法拉第定律（1 A 一分鐘約 7.6 mL），電壓不夠時不產氫。
const h = hydrogen({ gear: 16 });
near(h.flow.gearLoss + h.flow.friction + h.flow.coil + h.flow.load, h.flow.rotor, 1e-5, '電解槽能量');
near(h.volt, CELL.volt + h.amp * CELL.ohm, 1e-9, '電解槽電壓');
near(h.rate / h.amp, 7.61, 2e-3, '每安培產氫');
assert.ok(h.chemical < h.power);
assert.equal(hydrogen({ gear: 3, wind: 1.5 }).rate, 0);

console.log('風機模擬檢查通過');
