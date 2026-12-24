// 整機計算：風 → 葉片（葉片元素動量法）→ 齒輪 → 直流發電機 → 負載電阻。
// 只做計算，不碰畫面，所以瀏覽器和 npm test 用的是同一份。
import { liftDrag } from './airfoil.js';

export const RHO = 1.2; // kg/m³，和支架設計器 calc.mjs 的 RHO_AIR 相同
const NU = 1.5e-5; // 空氣運動黏度 m²/s
const RAD = Math.PI / 180;
export const TUNNEL_SIDE = 1.2; // 風洞內部邊長 m
export const RPM = 60 / (2 * Math.PI);

// 站位取自 blade-mold-designer v1.8.0 js/model.js 的 DEFAULT_STATIONS、EXPO_STATIONS（mm、度）。
export const BLADES = {
  large: {
    label: '大葉輪',
    diameter: 0.9,
    root: 35,
    stations: [
      [30, 73, 64.4], [75, 73, 41.9], [150, 73, 23.1], [225, 68, 14.6],
      [300, 63, 9.9], [375, 58, 7.0], [450, 53, 5.1],
    ],
  },
  expo: {
    label: '博覽會小葉輪',
    diameter: 0.5,
    root: 60,
    stations: [
      [30, 55, 55], [60, 72, 34.4], [90, 75, 27], [125, 71, 20.8],
      [165, 63, 15.8], [205, 55, 12.3], [250, 47, 9.5],
    ],
  },
};

// 由大會規格表（5.9 V 當馬達轉的數據）推算，尚未實測。
export const OFFICIAL_GENERATOR = { k: 0.0261, coil: 40, friction: 2.9 };
const GCM = 9.80665e-5; // 1 g·cm = 9.80665e-5 N·m

export const DEFAULTS = {
  env: 'open', // open 戶外、A 風洞 A、B 風洞 B
  wind: 3,
  yaw: 0,
  blade: 'large',
  count: 5,
  diameter: 0.9,
  chord: 100, // 弦長，原設計的 %
  twist: 100, // 扭角，原設計的 %
  pitch: 0, // 安裝角，加在每一站的扭角上
  gear: 25,
  gearEff: 70,
  k: OFFICIAL_GENERATOR.k,
  coil: OFFICIAL_GENERATOR.coil,
  friction: OFFICIAL_GENERATOR.friction,
  load: 30,
  tunnelK: 2, // 風洞阻力係數（假設值），越大代表風速越不受風機影響
  fix: 100, // 葉片修正，用實測校正
};

export const ENVS = {
  open: { label: '戶外', wind: [1, 6], load: [2, 200] },
  A: { label: '風洞 A', wind: [2, 3], load: [2, 200] },
  B: { label: '風洞 B', wind: [3, 4], load: [30, 30] },
};

const lerp = (a, b, t) => a + (b - a) * t;

// 葉片某個半徑（m）的弦長（m）和對旋轉面的角度（rad）。
export function section(d, r) {
  const b = BLADES[d.blade];
  const scale = d.diameter / b.diameter;
  const mm = (r / scale) * 1000;
  const s = b.stations;
  let i = 0;
  while (i < s.length - 2 && mm > s[i + 1][0]) i++;
  const t = Math.min(1, Math.max(0, (mm - s[i][0]) / (s[i + 1][0] - s[i][0])));
  return {
    chord: (lerp(s[i][1], s[i + 1][1], t) / 1000) * scale * (d.chord / 100),
    beta: (lerp(s[i][2], s[i + 1][2], t) * (d.twist / 100) + d.pitch) * RAD,
  };
}

export function rootRadius(d) {
  const b = BLADES[d.blade];
  return (b.root / 1000) * (d.diameter / b.diameter);
}

// 一小段葉片：找出讓「葉片受力」和「氣流減速」互相吻合的入流角 φ（Ning 2014 的單變數解法）。
function solveElement({ r, chord, beta, R, hub, B, U, omega }) {
  const sigma = (B * chord) / (2 * Math.PI * r);
  const at = (phi) => {
    const s = Math.sin(phi);
    const c = Math.cos(phi);
    // 相對風速隨誘導量變，雷諾數用未受擾動的合速度估即可。
    const re = (Math.hypot(U, omega * r) * chord) / NU;
    const { cl, cd } = liftDrag((phi - beta) / RAD, re);
    const cn = cl * c + cd * s;
    const ct = cl * s - cd * c;
    const f = (B / 2) / Math.max(1e-6, Math.abs(s));
    const loss = (x) => (2 / Math.PI) * Math.acos(Math.min(1, Math.exp(-x)));
    const F = Math.max(1e-4, loss((f * (R - r)) / r) * loss((f * (r - hub)) / hub));
    const k = (sigma * cn) / (4 * F * s * s);
    let a;
    if (k <= 2 / 3) {
      a = k <= -0.99 ? -99 : k / (1 + k);
    } else {
      // 推力過大時動量理論失效，改用 Buhl 的經驗修正。
      const g1 = 2 * F * k - (10 / 9 - F);
      const g2 = Math.max(1e-12, 2 * F * k - F * (4 / 3 - F));
      const g3 = 2 * F * k - (25 / 9 - 2 * F);
      a = Math.abs(g3) < 1e-6 ? 1 - 1 / (2 * Math.sqrt(g2)) : (g1 - Math.sqrt(g2)) / g3;
    }
    const kp = (sigma * ct) / (4 * F * s * c);
    const ap = kp === 1 ? 0 : kp / (1 - kp);
    const lam = (omega * r) / U;
    return { a, ap, cn, ct, residual: s / (1 - a) - (c / lam) * (1 - kp) };
  };
  let lo = 1e-4;
  let hi = Math.PI / 2 - 1e-6;
  let fLo = at(lo).residual;
  if (fLo * at(hi).residual > 0) return { dT: 0, dQ: 0 };
  for (let i = 0; i < 34; i++) {
    const mid = (lo + hi) / 2;
    const fm = at(mid).residual;
    if (fm * fLo > 0) { lo = mid; fLo = fm; } else hi = mid;
  }
  const phi = (lo + hi) / 2;
  const { a, cn, ct } = at(phi);
  const W = (U * (1 - a)) / Math.sin(phi);
  const q = 0.5 * RHO * W * W * chord * B;
  return { dT: q * cn, dQ: q * ct * r, alpha: (phi - beta) / RAD, speed: W };
}

const LAMBDAS = [0.02];
for (let x = 0.2; x <= 4.001; x += 0.2) LAMBDAS.push(x);
for (let x = 4.4; x <= 10.001; x += 0.4) LAMBDAS.push(x);
const ELEMENTS = 14;

// 空曠環境的葉輪特性：每個葉尖速比 λ 的扭力係數 cq 和推力係數 ct。
export function rotorCurve(d, U) {
  const R = d.diameter / 2;
  const hub = rootRadius(d);
  const area = Math.PI * R * R;
  const q = 0.5 * RHO * U * U * area;
  const dr = (R - hub) / ELEMENTS;
  const parts = Array.from({ length: ELEMENTS }, (_, i) => {
    const r = hub + (i + 0.5) * dr;
    return { r, ...section(d, r) };
  });
  return LAMBDAS.map((lam) => {
    let T = 0;
    let Q = 0;
    for (const p of parts) {
      const e = solveElement({ ...p, R, hub, B: d.count, U, omega: (lam * U) / R });
      T += e.dT * dr;
      Q += e.dQ * dr;
    }
    return { lam, cq: Q / (q * R), ct: T / q, s: 1 };
  });
}

// 有牆壁的風洞（Garrett & Cummins 2007 的封閉流道致動盤）。
// m 是尾流風速 ÷ 旁邊氣流的風速，eps 是阻塞比；回傳都以葉輪上游風速為 1。
export function confinedDisc(m, eps) {
  const b = (1 + m + Math.sqrt(m * m + eps * (1 - m * m))) / (1 + 2 * m - eps * (1 - m * m));
  const ct = b * b * (1 - m * m);
  const disc = ((b - 1) * m) / ((1 - m) * eps); // 葉輪處的風速
  return { ct, disc, cp: ct * disc };
}

// 把空曠結果換成風洞結果，做兩件事：
// 1. 牆壁讓氣流不能向外散開：找「推力和葉輪處風速都相同」的等效空曠風速（Bahaj 等人 2007）。
//    m 小於 1/3（推力很大）以後，加速量不再增加，避免把公式用到範圍外。
// 2. 風機擋風，風扇抽到的風變少：假設風扇壓力固定，風洞本身的阻力係數是 K。
// 換算後的係數都以「空風洞的風速」為準。
export function confine(curve, eps, K) {
  const table = [{ free: 0, q: 1 }];
  for (let i = 1; i <= 60; i++) {
    const { ct, disc } = confinedDisc(1 - (i / 60) * (2 / 3), eps);
    const q = disc + ct / (4 * disc);
    table.push({ free: ct / (q * q), q });
  }
  const boostFor = (ct) => {
    if (ct <= 0) return 1;
    for (let i = 1; i < table.length; i++) {
      if (ct <= table[i].free) {
        const t = (ct - table[i - 1].free) / (table[i].free - table[i - 1].free);
        return lerp(table[i - 1].q, table[i].q, t);
      }
    }
    return table.at(-1).q;
  };
  return curve.map((p) => {
    const q = boostFor(p.ct);
    const slow = Math.sqrt(K / (K + Math.max(0, p.ct) * q * q * eps));
    const s = q * slow;
    return { lam: p.lam * s, cq: p.cq * s * s, ct: p.ct * s * s, s };
  });
}

export function blockage(d) {
  return (Math.PI * d.diameter ** 2) / 4 / TUNNEL_SIDE ** 2;
}

const WIND_NODES = [1, 1.6, 2.5, 4, 6.5];
const cache = new Map();

function curvesFor(d) {
  const key = [d.blade, d.count, d.diameter, d.chord, d.twist, d.pitch, d.env === 'open' ? 0 : d.tunnelK].join('|');
  let hit = cache.get(key);
  if (!hit) {
    hit = WIND_NODES.map((U) => {
      const c = rotorCurve(d, U);
      return d.env === 'open' ? c : confine(c, blockage(d), d.tunnelK);
    });
    if (cache.size > 40) cache.delete(cache.keys().next().value);
    cache.set(key, hit);
  }
  return hit;
}

function lookup(curve, lam) {
  const end = curve[curve.length - 1];
  if (lam >= end.lam) return { cq: end.cq - 0.02 * (lam - end.lam), ct: end.ct, s: end.s };
  if (lam <= curve[0].lam) return curve[0];
  let i = 0;
  while (lam > curve[i + 1].lam) i++;
  const t = (lam - curve[i].lam) / (curve[i + 1].lam - curve[i].lam);
  return {
    cq: lerp(curve[i].cq, curve[i + 1].cq, t),
    ct: lerp(curve[i].ct, curve[i + 1].ct, t),
    s: lerp(curve[i].s, curve[i + 1].s, t),
  };
}

// 某風速下葉輪的 cq、ct。雷諾數效應用風速節點之間內插。
export function rotorAt(d, U, lam) {
  const all = curvesFor(d);
  const u = Math.min(WIND_NODES.at(-1), Math.max(WIND_NODES[0], U));
  let i = 0;
  while (i < WIND_NODES.length - 2 && u > WIND_NODES[i + 1]) i++;
  const t = Math.log(u / WIND_NODES[i]) / Math.log(WIND_NODES[i + 1] / WIND_NODES[i]);
  const a = lookup(all[i], lam);
  const b = lookup(all[i + 1], lam);
  return { cq: lerp(a.cq, b.cq, t) * (d.fix / 100), ct: lerp(a.ct, b.ct, t), s: lerp(a.s, b.s, t) };
}

// 電解槽當負載：超過起始電壓才有電流，之後像一個電阻。數值是假設，待實測。
export const CELL = { volt: 2, ohm: 10, eff: 100 };
const FARADAY = 96485; // C/mol
const MOLAR = 24.47; // 25 °C、1 大氣壓的氣體莫耳體積 L/mol
const H2_HEAT = 285.8e3; // 氫氣燃燒熱 J/mol

// 從靜止開始加速，停在第一個「葉片扭力＝發電機扭力」的轉速。
// 給了 cell 就把負載電阻換成電解槽。
export function solve(design, cell = null) {
  const base = cell ? cell.volt : 0;
  const ohm = cell ? cell.ohm : design.load ?? DEFAULTS.load;
  const d = { ...DEFAULTS, ...design };
  const R = d.diameter / 2;
  const area = Math.PI * R * R;
  const U = d.wind * Math.cos(d.yaw * RAD);
  const eff = d.gearEff / 100;
  const tf = d.friction * GCM;
  const q = 0.5 * RHO * U * U * area;
  const windPower = 0.5 * RHO * area * d.wind ** 3;
  const current = (emf) => Math.max(0, emf - base) / (ohm + d.coil);
  const net = (w) => {
    const drive = (rotorAt(d, U, (w * R) / U).cq * q * R * eff) / d.gear;
    return drive - tf - d.k * current(d.k * w * d.gear);
  };

  const step = (0.05 * U) / R;
  const roots = [];
  let prev = net(0);
  const starts = prev > 0;
  for (let i = 1; i <= 280; i++) {
    const now = net(i * step);
    if (prev > 0 && now <= 0) {
      let lo = (i - 1) * step;
      let hi = i * step;
      for (let n = 0; n < 40; n++) {
        const m = (lo + hi) / 2;
        if (net(m) > 0) lo = m; else hi = m;
      }
      roots.push((lo + hi) / 2);
    }
    prev = now;
  }

  const w = starts && roots.length ? roots[0] : 0;
  const lam = (w * R) / U;
  const c = rotorAt(d, U, lam);
  const rotorTorque = c.cq * q * R;
  const genW = w * d.gear;
  const emf = d.k * genW;
  const amp = current(emf);
  const volt = cell ? emf - amp * d.coil : amp * ohm;
  const rotorPower = w > 0 ? rotorTorque * w : 0;
  const flow = {
    wind: windPower,
    rotor: rotorPower,
    gearLoss: rotorPower * (1 - eff),
    friction: tf * genW,
    coil: amp * amp * d.coil,
    load: amp * volt,
  };
  return {
    starts,
    // 起動後停在低轉速，但如果先推一把，能停在更高的轉速
    stuck: starts && roots.length > 1 && roots.at(-1) > 1.3 * roots[0],
    omega: w,
    rpm: w * RPM,
    genRpm: genW * RPM,
    lam: (w * R) / d.wind,
    torque: rotorTorque,
    startTorque: rotorAt(d, U, 0).cq * q * R,
    needTorque: (tf * d.gear) / eff,
    thrust: c.ct * q,
    emf,
    volt,
    amp,
    power: flow.load,
    cp: rotorPower / windPower,
    total: flow.load / windPower,
    flow,
  };
}

export function sweep(design, key, from, to, n = 40) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = lerp(from, to, i / n);
    return { x, y: solve({ ...design, [key]: x }).power };
  });
}

// 功率係數對葉尖速比，只和葉片、風速有關。
export function cpCurve(design, max = 7, n = 56) {
  const d = { ...DEFAULTS, ...design };
  const U = d.wind * Math.cos(d.yaw * RAD);
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = (max * i) / n;
    return { x, y: rotorAt(d, U, x).cq * x };
  });
}

// 找一個葉片修正值，讓預測電壓最接近實測。每筆實測是 { wind, load, volt }。
export function calibrate(design, rows) {
  const error = (fix) => rows.reduce((sum, row) => {
    const p = solve({ ...design, fix, wind: row.wind, load: row.load }).volt;
    return sum + (p - row.volt) ** 2;
  }, 0);
  let best = 100;
  let least = Infinity;
  for (let fix = 20; fix <= 200; fix += 2) {
    const e = error(fix);
    if (e < least) { least = e; best = fix; }
  }
  return { fix: best, rms: Math.sqrt(least / rows.length), before: Math.sqrt(error(design.fix ?? 100) / rows.length) };
}

// 把負載換成電解槽，算產氫量。氫氣 2 個電子 1 個分子，氧氣體積是氫氣的一半。
export function hydrogen(design, cell = CELL) {
  const r = solve(design, cell);
  const mol = ((r.amp * cell.eff) / 100) / (2 * FARADAY); // mol/s
  return {
    ...r,
    rate: mol * 60 * MOLAR * 1000, // mL/min
    chemical: mol * H2_HEAT, // W
  };
}

// 目前轉速下，葉片某個半徑看到的相對風速、攻角和雷諾數。
export function bladeSection(design, result, r) {
  const d = { ...DEFAULTS, ...design };
  const R = d.diameter / 2;
  const U = d.wind * Math.cos(d.yaw * RAD);
  const { chord, beta } = section(d, r);
  const free = U * rotorAt(d, U, (result.omega * R) / U).s;
  const omega = Math.max(result.omega, (0.02 * U) / R);
  const e = solveElement({ r, chord, beta, R, hub: rootRadius(d), B: d.count, U: free, omega });
  if (e.speed === undefined) return null;
  const re = (e.speed * chord) / NU;
  return { alpha: e.alpha, speed: e.speed, re, chord, ...liftDrag(e.alpha, re) };
}
