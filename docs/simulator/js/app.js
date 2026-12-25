import {
  BLADES, CELL, DEFAULTS, ENVS, OFFICIAL_GENERATOR, TUNNEL_SIDE, bladeSection, blockage, calibrate, cpCurve, hydrogen,
  rootRadius, solve, sweep, RHO,
} from './model.js';
import { makeChart } from './chart.js';
import { outline, pressure } from './pressure.js';
import { makeScene } from './scene.js';

const $ = (id) => document.getElementById(id);
const STORE = 'wind-simulator-v1';

const fix = (v, n) => (Math.abs(v) < 0.5 * 10 ** -n ? 0 : v).toFixed(n);
const watt = (p) => (p < 1 ? `${fix(p * 1000, p < 0.1 ? 1 : 0)} mW` : `${fix(p, 2)} W`);
const percent = (x) => `${fix(x * 100, x < 0.1 ? 1 : 0)}%`;

const FIELDS = [
  { key: 'wind', name: '風速', unit: 'm/s', step: 0.1, digits: 1, hint: '還沒放風機時的風速。' },
  { key: 'count', name: '葉片數', unit: '片', min: 3, max: 6, step: 1 },
  { key: 'pitch', name: '安裝角', unit: '°', min: -10, max: 30, step: 1, hint: '整片葉片多轉幾度。正值讓葉面更正對風，好起動；負值較平，轉得快。' },
  { key: 'gear', name: '齒輪比', unit: '倍', min: 3, max: 40, step: 1, hint: '葉輪轉 1 圈，發電機轉幾圈。' },
  { key: 'load', name: '負載電阻', unit: 'Ω', step: 1 },
  { group: '葉片', key: 'diameter', name: '葉輪直徑', unit: 'cm', min: 0.3, max: 1, step: 0.01, show: (v) => fix(v * 100, 0) },
  { group: '葉片', key: 'chord', name: '弦長', unit: '%', min: 50, max: 160, step: 5, hint: '葉片寬度，原設計是 100%。' },
  { group: '葉片', key: 'twist', name: '扭角', unit: '%', min: 0, max: 150, step: 5, hint: '葉根到葉尖的扭轉。0% 是平的葉片，100% 是原設計。' },
  { group: '風', key: 'yaw', name: '風向偏角', unit: '°', min: 0, max: 90, step: 1, hint: '風機沒有正對風的角度。' },
  { group: '風', key: 'tunnelK', name: '風洞阻力係數', unit: '', min: 0.5, max: 20, step: 0.5, digits: 1, only: 'tunnel', hint: '假設值。越大，放進風機後風速掉得越少。' },
  { group: '傳動', key: 'gearEff', name: '齒輪效率', unit: '%', min: 40, max: 98, step: 1, hint: '三級列印齒輪先假設 70%。' },
  { group: '發電機', key: 'k', name: '每 1000 轉的電壓', unit: 'V', min: 0.005, max: 0.1, step: 0.0001, show: (v) => fix((v * 1000 * Math.PI) / 30, 2) },
  { group: '發電機', key: 'coil', name: '線圈內阻', unit: 'Ω', min: 1, max: 100, step: 1 },
  { group: '發電機', key: 'friction', name: '摩擦扭力', unit: 'g·cm', min: 0, max: 15, step: 0.1, digits: 1 },
  { group: '校正', key: 'fix', name: '葉片修正', unit: '%', min: 20, max: 200, step: 2, hint: '100% 是理論值。下面的實測比對可以幫你算。' },
];
const BASIC = ['wind', 'count', 'pitch', 'gear', 'load'];

const METRICS = [
  {
    id: 'power', name: '發電功率', show: (r) => watt(r.power),
    formula: (d, r) => `P = I² × R = ${fix(r.amp, 3)}² × ${d.load} = ${watt(r.power)}`,
    text: '負載電阻真正拿到的電功率，也是比賽量的數字。',
  },
  {
    id: 'rpm', name: '葉輪轉速', show: (r) => `${fix(r.rpm, 0)} rpm`,
    formula: (d, r) => `發電機轉速 = ${fix(r.rpm, 0)} × ${d.gear} = ${fix(r.genRpm, 0)} rpm`,
    text: '葉片的扭力和發電機的阻力相等時，轉速就不再變。葉尖速度是風速的幾倍，叫葉尖速比，太低時葉片會失速。',
    extra: (d, r) => `目前葉尖速比：${fix(r.lam, 2)}`,
  },
  {
    id: 'torque', name: '葉輪扭力', show: (r) => `${fix(r.torque * 1000, 0)} mN·m`,
    formula: (d, r) => `起動時有 ${fix(r.startTorque * 1000, 0)}，至少需要 ${fix(r.needTorque * 1000, 0)} mN·m`,
    text: '葉片推動主軸的力量。齒輪比越大，發電機的摩擦傳回主軸就越重，需要更大的扭力才能起動。',
  },
  {
    id: 'volt', name: '負載電壓', show: (r) => `${fix(r.volt, 2)} V`,
    formula: (d, r) => `V = 電動勢 × R ÷ (R + 內阻) = ${fix(r.amp * (d.load + d.coil), 2)} × ${d.load} ÷ (${d.load} + ${d.coil}) = ${fix(r.volt, 2)} V`,
    text: '發電機轉越快，電動勢越高。一部分電壓會被發電機自己的線圈用掉。',
  },
  {
    id: 'amp', name: '電流', show: (r) => `${fix(r.amp * 1000, 0)} mA`,
    formula: (d, r) => `I = V ÷ R = ${fix(r.volt, 2)} ÷ ${d.load} = ${fix(r.amp * 1000, 0)} mA`,
    text: '電流越大，發電機越難轉。所以接上負載後，風機會變慢。',
  },
  {
    id: 'total', name: '總效率', show: (r) => percent(r.total),
    formula: (d, r) => `${watt(r.power)} ÷ 風能 ${watt(r.flow.wind)} = ${percent(r.total)}`,
    text: '風能 = ½ × 空氣密度 × 葉輪面積 × 風速³。在空曠的地方，葉片最多只能抓到 59.3%（貝茲極限），之後齒輪和發電機還會再損失。',
    extra: (d, r) => `葉片抓到：${percent(r.cp)}`,
  },
];

let state = {
  mode: 'basic', design: { ...DEFAULTS }, kept: null, best: { A: 0, B: 0 }, rows: [], axis: 'wind', demo: false,
  cut: 70, minutes: 10, cell: { ...CELL },
};
let openMetric = null;

try {
  const saved = JSON.parse(localStorage.getItem(STORE));
  if (saved?.design && ENVS[saved.design.env] && BLADES[saved.design.blade]) {
    state = { ...state, ...saved, design: { ...DEFAULTS, ...saved.design }, cell: { ...CELL, ...saved.cell } };
  }
} catch { /* 沒有存檔或瀏覽器不給存，就從預設開始 */ }

function save() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* 不能存也照常使用 */ }
}

const limits = (f) => (ENVS[state.design.env][f.key] || [f.min, f.max]);
const showValue = (f, v) => (f.show ? f.show(v) : fix(v, f.digits ?? 0));
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

// ── 設定面板 ──
function button(text, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

const inputs = new Map();

function buildControls() {
  for (const [key, env] of Object.entries(ENVS)) {
    const b = button(env.label, () => {
      state.design.env = key;
      state.design.wind = clamp(state.design.wind, env.wind);
      state.design.load = clamp(state.design.load, env.load);
      update();
    });
    b.dataset.env = key;
    $('envs').append(b);
  }

  let group = null;
  let box = $('sliders');
  for (const f of FIELDS) {
    if (f.group && f.group !== group) {
      group = f.group;
      box = document.createElement('fieldset');
      box.className = 'pro';
      const legend = document.createElement('legend');
      legend.textContent = group;
      box.append(legend);
      if (group === '葉片') box.append(bladePicker());
      if (group === '發電機') {
        box.append(button('用大會指定發電機', () => { Object.assign(state.design, OFFICIAL_GENERATOR); update(); }));
      }
      $('sliders').append(box);
    }
    const field = document.createElement('div');
    field.className = 'field';
    const label = document.createElement('label');
    label.htmlFor = `f-${f.key}`;
    const out = document.createElement('output');
    label.append(f.name, out);
    const pair = document.createElement('div');
    pair.className = 'pair';
    const input = document.createElement('input');
    input.type = 'range';
    input.id = `f-${f.key}`;
    const set = (v) => {
      const [lo, hi] = limits(f);
      state.design[f.key] = +clamp(Math.round(v / f.step) * f.step, [lo, hi]).toFixed(4);
      update();
    };
    input.addEventListener('input', () => set(+input.value));
    const less = button('−', () => set(state.design[f.key] - f.step));
    const more = button('+', () => set(state.design[f.key] + f.step));
    less.setAttribute('aria-label', `${f.name}減少`);
    more.setAttribute('aria-label', `${f.name}增加`);
    pair.append(less, input, more);
    field.append(label, pair);
    const small = document.createElement('small');
    small.textContent = f.hint || '';
    field.append(small);
    box.append(field);
    inputs.set(f.key, { f, field, input, out, small, less, more });
  }
}

function bladePicker() {
  const seg = document.createElement('div');
  seg.className = 'seg wide';
  seg.style.clear = 'both';
  seg.style.marginTop = '46px';
  for (const [key, b] of Object.entries(BLADES)) {
    const n = button(b.label, () => {
      state.design.blade = key;
      state.design.diameter = b.diameter;
      update();
    });
    n.dataset.blade = key;
    seg.append(n);
  }
  return seg;
}

function press(selector, test) {
  for (const b of document.querySelectorAll(selector)) b.setAttribute('aria-pressed', String(test(b)));
}

function renderControls() {
  const d = state.design;
  const pro = state.mode === 'pro';
  $('mode-basic').setAttribute('aria-pressed', String(!pro));
  $('mode-pro').setAttribute('aria-pressed', String(pro));
  press('[data-env]', (b) => b.dataset.env === d.env);
  press('[data-blade]', (b) => b.dataset.blade === d.blade);
  press('[data-axis]', (b) => b.dataset.axis === state.axis);
  for (const box of document.querySelectorAll('.pro')) box.hidden = !pro;
  for (const { f, field, input, out, small, less, more } of inputs.values()) {
    const [lo, hi] = limits(f);
    field.hidden = f.only === 'tunnel' && d.env === 'open';
    input.min = lo;
    input.max = hi;
    input.step = f.step;
    input.value = d[f.key];
    input.disabled = less.disabled = more.disabled = lo === hi;
    out.textContent = `${showValue(f, d[f.key])} ${f.unit}`;
    input.setAttribute('aria-valuetext', out.textContent);
    if (f.key === 'load') small.textContent = lo === hi ? '風洞 B 規定固定 30 Ω。' : '接在發電機上的用電器。';
  }

  const changed = FIELDS.filter((f) => !BASIC.includes(f.key) && d[f.key] !== DEFAULTS[f.key]);
  const note = $('hidden-pro');
  note.hidden = pro || !changed.length;
  if (!note.hidden) {
    note.replaceChildren(
      `進階設定還在作用：${changed.map((f) => `${f.name} ${showValue(f, d[f.key])}${f.unit}`).join('、')}`,
      button('改回預設', () => {
        const keep = Object.fromEntries(['env', ...BASIC].map((k) => [k, d[k]]));
        state.design = { ...DEFAULTS, ...keep };
        update();
      }),
    );
  }

  $('kept').hidden = !state.kept;
  if (state.kept) {
    $('kept').replaceChildren(`記住的設計：${describe(state.kept)}`, button('清除', () => { state.kept = null; update(); }));
  }
}

function describe(d) {
  return `${ENVS[d.env].label}、${fix(d.wind, 1)} m/s、${d.count} 片、安裝角 ${d.pitch}°、齒輪 ${d.gear} 倍、${d.load} Ω`;
}

// ── 結果 ──
function message(d, r) {
  if (!r.starts) {
    return [true, `起動不了。葉片靜止時的扭力只有 ${fix(r.startTorque * 1000, 1)} mN·m，至少要 ${fix(r.needTorque * 1000, 1)}。試試增加安裝角、增加片數，或降低齒輪比。`];
  }
  if (r.stuck) {
    return [true, '卡在低轉速。葉片還在失速，扭力不夠把發電機拉快。試試降低齒輪比，或加大電阻。'];
  }
  if (r.volt > 10 || r.amp > 0.3) {
    return [true, '超出大會發電機標示的輸出範圍（10 V、0.3 A）。這裡的數字只能參考。'];
  }
  if (r.lam < 2) return [false, '有在發電，但轉得偏慢，葉片容易失速。降低齒輪比可能更好。'];
  return [false, '運轉正常。改一項設定，看看功率怎麼變。'];
}

function renderResult(d, r, old) {
  const [warn, text] = message(d, r);
  $('message').textContent = text;
  $('message').className = warn ? 'warn' : '';

  $('metrics').replaceChildren(...METRICS.map((m) => {
    const b = button('', () => { openMetric = openMetric === m.id ? null : m.id; renderResult(d, r, old); $(`m-${m.id}`).focus(); });
    b.id = `m-${m.id}`;
    if (m.id === 'power') b.className = 'hero';
    b.setAttribute('aria-expanded', String(openMetric === m.id));
    const name = document.createElement('span');
    name.textContent = m.name;
    const value = document.createElement('b');
    value.textContent = m.show(r);
    b.append(name, value);
    if (old) {
      const was = document.createElement('span');
      was.textContent = `記住的 ${m.show(old)}`;
      b.append(was);
    }
    return b;
  }));

  const m = METRICS.find((x) => x.id === openMetric);
  $('explain').hidden = !m;
  if (m) {
    const line = (t, c) => { const p = document.createElement('p'); p.textContent = t; if (c) p.className = c; return p; };
    const parts = [line(m.formula(d, r), 'formula'), line(m.text)];
    if (m.extra) parts.push(line(m.extra(d, r)));
    $('explain').replaceChildren(...parts);
  }

  $('strip').replaceChildren(...[watt(r.power), `${fix(r.rpm, 0)} rpm`, `${fix(r.volt, 2)} V`].map((t) => {
    const s = document.createElement('span');
    s.textContent = t;
    return s;
  }));

  const lines = [`葉輪直徑 ${fix(d.diameter * 100, 0)} cm`];
  if (d.env !== 'open') {
    const gap = (TUNNEL_SIDE - d.diameter) / 2;
    lines.push(`離風洞壁約 ${fix(gap * 100, 0)} cm，占截面 ${percent(blockage(d))}`);
  }
  lines.push('畫面是 ¼ 倍慢動作');
  $('scene-note').textContent = lines.join('\n');
}

function renderFlow(r) {
  const f = r.flow;
  $('flow-lead').textContent = f.rotor > 0
    ? `吹向葉輪的風能是 ${watt(f.wind)}，葉片抓到 ${watt(f.rotor)}（${percent(r.cp)}）。`
    : `吹向葉輪的風能是 ${watt(f.wind)}，但風機沒有轉，所以沒有發電。`;
  const bar = (name, value, whole, take) => {
    const row = document.createElement('div');
    row.className = take ? 'bar take' : 'bar';
    const label = document.createElement('span');
    label.textContent = name;
    const cell = document.createElement('div');
    const i = document.createElement('i');
    i.style.width = `${(value / whole) * 65}%`;
    const num = document.createElement('span');
    num.textContent = `${watt(value)}（${percent(value / whole)}）`;
    cell.append(i, num);
    row.append(label, cell);
    return row;
  };
  const title = (t) => { const h = document.createElement('h3'); h.textContent = t; return h; };
  const parts = [
    title('風能到葉片'),
    bar('葉片抓到', f.rotor, f.wind, true),
    bar('沒抓到，隨風離開', Math.max(0, f.wind - f.rotor), f.wind),
  ];
  if (f.rotor > 0) {
    parts.push(
      title('葉片抓到的能量去了哪裡'),
      bar('齒輪損失', f.gearLoss, f.rotor),
      bar('發電機摩擦', f.friction, f.rotor),
      bar('線圈發熱', f.coil, f.rotor),
      bar('負載得到的電', f.load, f.rotor, true),
    );
  }
  $('flow').replaceChildren(...parts);
}

// ── 曲線圖 ──
const CHARTS = [
  { id: 'wind', title: '功率和風速', x: '風速 m/s', range: (d) => ENVS[d.env].wind, n: 40 },
  { id: 'load', title: '功率和負載電阻', x: '負載電阻 Ω', range: () => [2, 200], n: 66 },
  { id: 'gear', title: '功率和齒輪比', x: '齒輪比', range: () => [3, 40], n: 37, pro: true },
  { id: 'cp', title: '葉片效率和葉尖速比', x: '葉尖速比', pro: true },
];

function buildCharts() {
  for (const c of CHARTS) {
    c.host = document.createElement('div');
    $('charts').append(c.host);
    c.set = makeChart(c.host, { title: c.title });
  }
}

function renderCharts(d, r) {
  for (const n of document.querySelectorAll('.compare')) n.hidden = !state.kept;
  for (const c of CHARTS) {
    c.host.hidden = c.pro && state.mode !== 'pro';
    if (c.host.hidden) continue;
    const isCp = c.id === 'cp';
    const points = (design) => (isCp ? cpCurve(design) : sweep(design, c.id, ...c.range(d), c.n));
    const series = [{ name: '目前', color: 'now', points: points(d) }];
    if (state.kept) series.push({ name: '記住的', color: 'old', points: points(state.kept) });
    c.set({
      xLabel: c.x,
      yLabel: isCp ? '葉片效率' : 'W',
      format: (v) => (isCp ? percent(Math.max(0, v)) : fix(v, 3)),
      series,
      mark: isCp ? { x: r.lam, y: r.cp } : { x: d[c.id], y: r.power },
    });
  }
}

// ── 任務 ──
function setupTasks() {
  $('t1').addEventListener('click', () => {
    const d = state.design;
    if (d.env === 'B') { $('t1-out').textContent = '風洞 B 的電阻固定，請先換成戶外或風洞 A。'; return; }
    const now = solve(d).power;
    const best = sweep(d, 'load', 2, 200, 198).reduce((a, b) => (b.y > a.y ? b : a));
    if (best.y <= 0) { $('t1-out').textContent = '這組設計起動不了，先讓它轉起來。'; return; }
    const ratio = now / best.y;
    $('t1-out').textContent = ratio >= 0.97
      ? `過關！${d.load} Ω 得到 ${watt(now)}，最大值在 ${best.x} Ω 附近。`
      : `還沒到。現在是最大功率的 ${percent(ratio)}，看看「功率和負載電阻」的曲線。`;
  });

  for (const n of [3, 4, 5, 6]) {
    const b = button(`${n} 片`, () => {
      const all = [3, 4, 5, 6].map((count) => ({
        count, p: solve({ ...state.design, env: 'open', wind: 2, count }).power,
      }));
      const best = all.reduce((a, x) => (x.p > a.p ? x : a));
      const list = all.map((x) => `${x.count} 片：${watt(x.p)}`).join('\n');
      const head = best.p <= 0 ? '四種都起動不了，換個齒輪比再試。'
        : best.count === n ? `猜對了，${n} 片最多。` : `這次是 ${best.count} 片最多。`;
      $('t2-out').textContent = `${head}（戶外、齒輪 ${state.design.gear} 倍）\n${list}`;
    });
    $('t2-pick').append(b);
  }

  $('t3').addEventListener('click', () => {
    const goal = { A: { wind: 2.5, watt: 0.8 }, B: { wind: 3.5, watt: 2.5 } };
    const env = state.design.env;
    if (env === 'open') { $('t3-out').textContent = '先在設定裡選風洞 A 或風洞 B。'; return; }
    const r = solve({ ...state.design, wind: goal[env].wind });
    const ok = r.volt <= 10;
    if (ok) state.best[env] = Math.max(state.best[env], r.power);
    const line = (k) => `${ENVS[k].label}最佳：${watt(state.best[k])}${state.best[k] >= goal[k].watt ? '，達標' : `，目標 ${watt(goal[k].watt)}`}`;
    $('t3-out').textContent = `${ok ? `這次 ${watt(r.power)}。` : `電壓 ${fix(r.volt, 1)} V 超過 10 V，這次不算。`}\n${line('A')}\n${line('B')}`;
    save();
  });
}

// ── 實測比對 ──
const complete = () => state.rows.map((r) => ({ wind: +r.wind, load: +r.load, volt: +r.volt, ok: r.wind !== '' && r.load !== '' && r.volt !== '' }))
  .filter((r) => r.ok && r.wind > 0 && r.load > 0 && r.volt >= 0);

let setReal;

function renderRows() {
  $('rows').replaceChildren(...state.rows.map((row, i) => {
    const tr = document.createElement('tr');
    for (const [key, name] of [['wind', '風速'], ['load', '電阻'], ['volt', '電壓']]) {
      const input = document.createElement('input');
      input.type = 'number';
      input.inputMode = 'decimal';
      input.min = 0;
      input.step = 'any';
      input.value = row[key];
      input.id = `r-${i}-${key}`;
      input.setAttribute('aria-label', `第 ${i + 1} 筆${name}`);
      input.addEventListener('input', () => {
        row[key] = input.value;
        $('fit-out').textContent = '';
        renderReal();
        save();
      });
      tr.insertCell().append(input);
    }
    tr.insertCell();
    tr.insertCell();
    const del = button('×', () => {
      state.rows.splice(i, 1);
      if (!state.rows.length) state.demo = false;
      renderRows();
      renderReal();
      save();
    });
    del.setAttribute('aria-label', `刪除第 ${i + 1} 筆`);
    tr.insertCell().append(del);
    return tr;
  }));
}

function renderReal() {
  const d = state.design;
  [...$('rows').rows].forEach((tr, i) => {
    const row = state.rows[i];
    const [w, l, v] = [+row.wind, +row.load, +row.volt];
    tr.cells[3].textContent = l > 0 && row.volt !== '' ? watt((v * v) / l) : '';
    tr.cells[4].textContent = w > 0 && l > 0 ? watt(solve({ ...d, wind: w, load: l }).power) : '';
  });

  const rows = complete();
  const axis = state.axis;
  const other = axis === 'wind' ? 'load' : 'wind';
  const same = rows.filter((r) => Math.abs(r[other] - d[other]) < 0.051);
  const xs = same.map((r) => r[axis]);
  const base = axis === 'wind' ? ENVS[d.env].wind : [2, 200];
  const range = [Math.min(base[0], ...xs), Math.max(base[1], ...xs)];
  setReal({
    xLabel: axis === 'wind' ? '風速 m/s' : '負載電阻 Ω',
    yLabel: 'W',
    format: (v) => fix(v, 3),
    series: [{ name: '預測', color: 'now', points: sweep(d, axis, ...range, 50) }],
    dots: same.map((r) => ({ x: r[axis], y: (r.volt * r.volt) / r.load })),
  });
  const cond = axis === 'wind' ? `${d.load} Ω` : `${fix(d.wind, 1)} m/s`;
  const skipped = rows.length - same.length;
  $('real-note').textContent = `綠線是預測，藍點是${state.demo ? '示範數據（不是真的量測）' : '實測'}，條件是 ${cond}。`
    + (skipped ? `另外 ${skipped} 筆的${axis === 'wind' ? '電阻' : '風速'}不同，沒有畫出來。` : '');
}

function setupReal() {
  const holder = document.createElement('div');
  $('real-chart').append(holder);
  setReal = makeChart(holder, { title: '預測和實測', table: false });
  for (const b of document.querySelectorAll('[data-axis]')) {
    b.addEventListener('click', () => { state.axis = b.dataset.axis; update(); });
  }
  $('add').addEventListener('click', () => {
    state.rows.push({ wind: fix(state.design.wind, 1), load: String(state.design.load), volt: '' });
    renderRows();
    renderReal();
    save();
    $(`r-${state.rows.length - 1}-volt`).focus();
  });
  $('demo').addEventListener('click', () => {
    if (complete().length && !state.demo) {
      $('fit-out').textContent = '表格裡已經有數據。要看示範，請先把它們刪掉。';
      return;
    }
    const d = state.design;
    const [lo, hi] = ENVS[d.env].wind;
    state.rows = [0, 0.25, 0.5, 0.75, 1].map((t, i) => {
      const wind = +(lo + (hi - lo) * t).toFixed(1);
      const volt = solve({ ...d, fix: 70, wind }).volt * [1.04, 0.97, 1.02, 0.98, 1.01][i];
      return { wind: String(wind), load: String(d.load), volt: volt.toFixed(2) };
    });
    state.demo = true;
    state.axis = 'wind';
    $('fit-out').textContent = '';
    renderRows();
    update();
  });
  $('fit').addEventListener('click', () => {
    const rows = complete();
    if (rows.length < 2) { $('fit-out').textContent = '至少要兩筆完整的數據。'; return; }
    const before = state.design.fix;
    const c = calibrate(state.design, rows);
    state.design.fix = c.fix;
    update();
    $('fit-out').replaceChildren(
      `葉片修正從 ${before}% 改成 ${c.fix}%，電壓平均誤差從 ${fix(c.before, 2)} V 變成 ${fix(c.rms, 2)} V。上面的所有預測都已更新。`,
      button('取消修正', () => { state.design.fix = 100; $('fit-out').textContent = ''; update(); }),
    );
  });
  renderRows();
}

// ── 翼型壓力 ──
let setPress;
let setAlpha;

function setupPressure() {
  const add = (id, title) => makeChart($(id), { title });
  setPress = add('press-chart', '表面壓力（和周圍空氣相比）');
  setAlpha = add('alpha-chart', '攻角沿著葉片的變化');
  $('cut').addEventListener('input', () => { state.cut = +$('cut').value; update(); });
}

function svgEl(tag, attrs, text) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
}

function arrow(from, to, color) {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const len = Math.hypot(dx, dy);
  if (len < 2) return [];
  const h = Math.min(7, len * 0.6);
  const [ux, uy] = [dx / len, dy / len];
  const back = [to[0] - ux * h, to[1] - uy * h];
  const w = h * 0.5;
  return [
    svgEl('line', { x1: from[0], y1: from[1], x2: back[0], y2: back[1], stroke: color, 'stroke-width': 2 }),
    svgEl('path', { d: `M${to[0]} ${to[1]}L${back[0] - uy * w} ${back[1] + ux * w}L${back[0] + uy * w} ${back[1] - ux * w}Z`, fill: color }),
  ];
}

function drawFoil(cut, cp) {
  const svg = $('foil');
  const W = svg.clientWidth;
  const H = svg.clientHeight;
  if (!W) return;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.replaceChildren();
  // 相對風水平由左往右吹，翼型依攻角抬頭。
  const size = Math.min(W * 0.56, 330);
  const a = (cut.alpha * Math.PI) / 180;
  const place = ([x, y]) => {
    const [px, py] = [(x - 0.4) * size, y * size];
    return [W * 0.54 + px * Math.cos(a) + py * Math.sin(a), H * 0.56 + px * Math.sin(a) - py * Math.cos(a)];
  };
  const xs = Array.from({ length: 41 }, (_, i) => (1 - Math.cos((Math.PI * i) / 40)) / 2);
  const ring = [...xs.map((x) => outline(x).upper), ...xs.reverse().map((x) => outline(x).lower)].map(place);
  svg.append(svgEl('path', { d: `M${ring.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`, fill: '#e6cfa5', stroke: '#8a6a35' }));

  if (cp) {
    const peak = Math.max(1, ...cp.upper.map((p) => Math.abs(p.cp)), ...cp.lower.map((p) => Math.abs(p.cp)));
    const scale = Math.min(32, 78 / peak);
    for (const side of ['upper', 'lower']) {
      for (const { x, cp: c } of cp[side]) {
        const p = place(outline(x)[side]);
        const [b, e] = [place(outline(Math.max(0, x - 0.01))[side]), place(outline(Math.min(1, x + 0.01))[side])];
        const t = [e[0] - b[0], e[1] - b[1]];
        const l = Math.hypot(...t) || 1;
        const flip = side === 'upper' ? 1 : -1;
        const n = [(t[1] / l) * flip, (-t[0] / l) * flip];
        const tip = [p[0] + n[0] * Math.abs(c) * scale, p[1] + n[1] * Math.abs(c) * scale];
        svg.append(...(c < 0 ? arrow(p, tip, 'var(--upper)') : arrow(tip, p, 'var(--lower)')));
      }
    }
  }
  for (const y of [0.42, 0.56, 0.7]) svg.append(...arrow([8, H * y], [8 + W * 0.11, H * y], '#4a5665'));
  svg.append(svgEl('text', { x: 8, y: H * 0.42 - 12 }, '相對風'));
}

function renderPressure(d, r) {
  const R = d.diameter / 2;
  const root = rootRadius(d);
  const radius = Math.max(root * 1.1, (R * state.cut) / 100);
  $('cut').value = state.cut;
  $('cut-out').textContent = `離中心 ${fix(radius * 100, 1)} cm`;

  const spots = Array.from({ length: 25 }, (_, i) => root * 1.1 + (R * 0.97 - root * 1.1) * (i / 24));
  const angles = spots.map((s) => ({ x: s * 100, y: bladeSection(d, r, s)?.alpha ?? 0 }));
  const cut = bladeSection(d, r, radius);
  setAlpha({
    xLabel: '離中心 cm', yLabel: '攻角 °', format: (v) => fix(v, 1), signed: true,
    series: [{ name: '攻角', color: 'now', points: angles }],
    mark: cut && { x: radius * 100, y: cut.alpha },
  });
  if (!cut) {
    $('foil').replaceChildren();
    $('press-chart').hidden = $('press-legend').hidden = true;
    $('foil-note').textContent = '這個位置算不出穩定的氣流，換個位置或設定再看。';
    return;
  }
  const cp = pressure(cut.alpha, cut.re);
  drawFoil(cut, cp);
  $('press-chart').hidden = $('press-legend').hidden = !cp;
  const facts = `相對風速 ${fix(cut.speed, 1)} m/s，攻角 ${fix(cut.alpha, 1)}°，升力係數 ${fix(cut.cl, 2)}，阻力係數 ${fix(cut.cd, 3)}。`;
  let warning = '';
  if (!cp) warning = '攻角超出能計算的範圍，氣流已經完全脫離葉面，所以不畫壓力。降低齒輪比讓葉片轉快，或往葉尖切，再看看。';
  else if (cut.alpha > 12) warning = '攻角偏大，上表面的氣流開始脫離，葉片正在失速。';
  $('foil-note').textContent = facts + warning;
  if (cp) {
    const q = 0.5 * RHO * cut.speed ** 2;
    const line = (side) => cp[side].map((p) => ({ x: p.x * 100, y: p.cp * q }));
    setPress({
      xLabel: '從前緣算起，弦長的 %', yLabel: '帕 Pa', format: (v) => fix(v, 1), signed: true,
      series: [
        { name: '上表面', color: 'upper', points: line('upper') },
        { name: '下表面', color: 'lower', points: line('lower') },
      ],
    });
  }
}

// ── 電解產氫 ──
const CELL_FIELDS = [
  { key: 'volt', name: '起始電壓', unit: 'V', min: 1.5, max: 3, step: 0.1, digits: 1 },
  { key: 'ohm', name: '電解槽內阻', unit: 'Ω', min: 1, max: 100, step: 1, digits: 0 },
  { key: 'eff', name: '電流效率', unit: '%', min: 50, max: 100, step: 1, digits: 0 },
];
let setHydrogen;

function setupHydrogen() {
  setHydrogen = makeChart($('h2-chart'), { title: '產氫速率和風速' });
  $('minutes').addEventListener('input', () => { state.minutes = +$('minutes').value; update(); });
  for (const f of CELL_FIELDS) {
    const field = document.createElement('div');
    field.className = 'field';
    const label = document.createElement('label');
    label.htmlFor = `c-${f.key}`;
    const out = document.createElement('output');
    out.id = `c-${f.key}-out`;
    label.append(f.name, out);
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', id: `c-${f.key}`, min: f.min, max: f.max, step: f.step });
    input.addEventListener('input', () => { state.cell[f.key] = +input.value; update(); });
    field.append(label, input);
    $('cell-set').append(field);
  }
}

function drawTubes(h2, o2) {
  const svg = $('tubes');
  const full = Math.max(10, Math.ceil(h2 / 10) * 10);
  svg.replaceChildren();
  for (const [x, name, ml] of [[30, '氫氣', h2], [140, '氧氣', o2]]) {
    const gas = 180 * (ml / full);
    svg.append(
      svgEl('path', { d: `M${x} 215V37a35 17 0 0 1 70 0V215Z`, fill: '#a9d3e2' }),
      svgEl('path', { d: `M${x} ${20 + 17 + gas * 0.98}V37a35 17 0 0 1 70 0V${20 + 17 + gas * 0.98}Z`, fill: ml > 0 ? '#fff6d8' : '#a9d3e2' }),
      svgEl('path', { d: `M${x} 215V37a35 17 0 0 1 70 0V215`, fill: 'none', stroke: '#2b5563', 'stroke-width': 2.5 }),
      svgEl('text', { x: x + 35, y: 240, 'text-anchor': 'middle' }, `${name} ${fix(ml, ml < 10 ? 1 : 0)} mL`),
    );
  }
  svg.setAttribute('aria-label', `氫氣 ${fix(h2, 1)} 毫升，氧氣 ${fix(o2, 1)} 毫升`);
}

function renderHydrogen(d) {
  const h = hydrogen(d, state.cell);
  const total = h.rate * state.minutes;
  for (const f of CELL_FIELDS) {
    $(`c-${f.key}`).value = state.cell[f.key];
    $(`c-${f.key}-out`).textContent = `${fix(state.cell[f.key], f.digits)} ${f.unit}`;
  }
  $('minutes').value = state.minutes;
  $('minutes-out').textContent = `${state.minutes} 分鐘`;
  const need = fix(state.cell.volt, 1);
  const msg = $('h2-msg');
  msg.className = h.rate > 0 ? '' : 'warn';
  if (!h.starts) msg.textContent = '風機起動不了，沒有電可以分解水。';
  else if (h.rate <= 0) msg.textContent = `發電機只有 ${fix(h.emf, 1)} V，不到起始電壓 ${need} V，水不會分解。試試提高齒輪比或風速。`;
  else msg.textContent = `每分鐘約產生 ${fix(h.rate, 2)} mL 氫氣。收滿 10 mL 要 ${fix(10 / h.rate, 0)} 分鐘。`;
  drawTubes(total, total / 2);
  $('h2-data').replaceChildren(...[
    ['葉輪轉速', `${fix(h.rpm, 0)} rpm`],
    ['電解槽電壓', h.rate > 0 ? `${fix(h.volt, 2)} V` : '未導通'],
    ['電流', `${fix(h.amp * 1000, 0)} mA`],
    ['電解槽用掉的電', watt(h.power)],
    ['存進氫氣的能量', watt(h.chemical)],
  ].map(([a, b]) => {
    const row = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = a;
    const dd = document.createElement('dd');
    dd.textContent = b;
    row.append(dt, dd);
    return row;
  }));
  const [lo, hi] = ENVS[d.env].wind;
  const curve = (design) => Array.from({ length: 41 }, (_, i) => {
    const wind = lo + ((hi - lo) * i) / 40;
    return { x: wind, y: hydrogen({ ...design, wind }, state.cell).rate };
  });
  const series = [{ name: '目前', color: 'now', points: curve(d) }];
  if (state.kept) series.push({ name: '記住的', color: 'old', points: curve(state.kept) });
  setHydrogen({
    xLabel: '風速 m/s', yLabel: 'mL/分', format: (v) => fix(v, 2), series, mark: { x: d.wind, y: h.rate },
  });
}

// ── 匯出 ──
function report() {
  const d = state.design;
  const r = solve(d);
  const h = hydrogen(d, state.cell);
  return [
    ['環境', ENVS[d.env].label, ''],
    ['葉片', BLADES[d.blade].label, ''],
    ...FIELDS.filter((f) => f.only !== 'tunnel' || d.env !== 'open').map((f) => [f.name, showValue(f, d[f.key]), f.unit]),
    ['起動', r.starts ? '可以' : '不行', ''],
    ['葉輪轉速', fix(r.rpm, 1), 'rpm'],
    ['發電機轉速', fix(r.genRpm, 0), 'rpm'],
    ['葉尖速比', fix(r.lam, 2), ''],
    ['葉輪扭力', fix(r.torque * 1000, 1), 'mN·m'],
    ['負載電壓', fix(r.volt, 3), 'V'],
    ['電流', fix(r.amp * 1000, 1), 'mA'],
    ['發電功率', fix(r.power, 4), 'W'],
    ['總效率', fix(r.total * 100, 2), '%'],
    ...CELL_FIELDS.map((f) => [`電解槽 ${f.name}`, fix(state.cell[f.key], f.digits), f.unit]),
    ['改接電解槽的電流', fix(h.amp * 1000, 1), 'mA'],
    ['產氫速率', fix(h.rate, 3), 'mL/分'],
  ];
}

function setupExport() {
  $('csv').addEventListener('click', () => {
    const d = state.design;
    const lines = [['項目', '數值', '單位'], ...report()];
    for (const c of CHARTS.filter((x) => x.range && !x.host.hidden)) {
      lines.push([], [c.x, '功率 W']);
      for (const p of sweep(d, c.id, ...c.range(d), c.n)) lines.push([+p.x.toFixed(3), p.y.toFixed(4)]);
    }
    const real = complete();
    if (real.length) {
      lines.push([], [state.demo ? '示範數據 風速 m/s' : '實測 風速 m/s', '電阻 Ω', '電壓 V', '實測功率 W', '預測功率 W']);
      for (const m of real) {
        lines.push([m.wind, m.load, m.volt, ((m.volt ** 2) / m.load).toFixed(4), solve({ ...d, wind: m.wind, load: m.load }).power.toFixed(4)]);
      }
    }
    const url = URL.createObjectURL(new Blob([`\ufeff${lines.map((l) => l.join(',')).join('\r\n')}`], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = '風機模擬結果.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('export-note').textContent = '已開始下載。沒看到檔案的話，請用「複製結果文字」。';
  });
  $('copy').addEventListener('click', async () => {
    const text = report().map(([a, b, c]) => `${a}：${b} ${c}`.trim()).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      $('export-note').textContent = '已複製，可以貼到報告裡。';
    } catch {
      $('export-note').textContent = '瀏覽器不允許複製，請改用下載。';
    }
  });
}

// ── 更新 ──
let setScene;
let pending = 0;

function update() {
  const d = state.design;
  const r = solve(d);
  renderControls();
  renderResult(d, r, state.kept && solve(state.kept));
  setScene(d, r);
  save();
  // 曲線要算幾百個點，拖拉時合併成每個畫面最多一次。
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => {
    renderFlow(r);
    renderCharts(d, r);
    renderReal();
    renderPressure(d, r);
    renderHydrogen(d);
  });
}

buildControls();
buildCharts();
setupTasks();
setupReal();
setupPressure();
setupHydrogen();
new ResizeObserver(() => renderPressure(state.design, solve(state.design))).observe($('foil'));
setupExport();
setScene = makeScene($('scene'), $('view'));
$('mode-basic').addEventListener('click', () => { state.mode = 'basic'; update(); });
$('mode-pro').addEventListener('click', () => { state.mode = 'pro'; update(); });
$('keep').addEventListener('click', () => { state.kept = { ...state.design }; update(); });
$('reset').addEventListener('click', () => { state.design = { ...DEFAULTS }; update(); });
update();
