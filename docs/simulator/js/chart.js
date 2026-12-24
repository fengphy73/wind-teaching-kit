// 折線圖：一條 y 軸，滑過或觸碰顯示數值，附數據表。
const NS = 'http://www.w3.org/2000/svg';
const M = { l: 48, r: 16, t: 26, b: 42 };

function el(tag, attrs = {}, text) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
}

function niceStep(span, n) {
  const raw = span / n;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw);
}

const trim = (v) => String(+v.toFixed(3));

export function makeChart(host, { title, table = true }) {
  const heading = document.createElement('h3');
  heading.textContent = title;
  const plot = document.createElement('div');
  plot.className = 'plot';
  const svg = el('svg', { role: 'img', 'aria-label': title, tabindex: 0 });
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  plot.append(svg, tip);
  host.append(heading, plot);
  let body;
  let details;
  if (table) {
    details = document.createElement('details');
    const s = document.createElement('summary');
    s.textContent = '看數據表';
    body = document.createElement('div');
    body.className = 'scroll';
    details.append(s, body);
    details.addEventListener('toggle', fillTable);
    host.append(details);
  }

  let data = null;
  let index = null;
  let scale = null;

  function fillTable() {
    if (!details?.open || !data) return;
    const t = document.createElement('table');
    const head = t.insertRow();
    for (const h of [data.xLabel, ...data.series.map((s) => `${s.name} ${data.yLabel}`)]) {
      const th = document.createElement('th');
      th.textContent = h;
      head.append(th);
    }
    data.series[0].points.forEach((p, i) => {
      const r = t.insertRow();
      r.insertCell().textContent = trim(p.x);
      for (const s of data.series) r.insertCell().textContent = s.points[i] ? data.format(s.points[i].y) : '';
    });
    body.replaceChildren(t);
  }

  function draw() {
    if (!data) return;
    const W = svg.clientWidth;
    const H = svg.clientHeight;
    if (!W) return;
    const xs = data.series[0].points.map((p) => p.x);
    const x0 = xs[0];
    const x1 = xs.at(-1);
    const top = Math.max(1e-3, ...data.series.flatMap((s) => s.points.map((p) => p.y)), ...(data.dots || []).map((p) => p.y));
    const low = data.signed ? Math.min(0, ...data.series.flatMap((s) => s.points.map((p) => p.y))) : 0;
    const stepY = niceStep((top - low) * 1.05, 4);
    const y1 = Math.ceil((top * 1.05) / stepY) * stepY;
    const y0 = Math.floor(low / stepY) * stepY;
    const X = (x) => M.l + ((x - x0) / (x1 - x0)) * (W - M.l - M.r);
    const Y = (y) => H - M.b - ((Math.max(y0, y) - y0) / (y1 - y0)) * (H - M.t - M.b);
    scale = { X, Y, W, H, x0, x1 };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.replaceChildren();
    for (let y = y0; y <= y1 + 1e-9; y += stepY) {
      svg.append(el('line', { x1: M.l, x2: W - M.r, y1: Y(y), y2: Y(y), stroke: Math.abs(y) > 1e-9 ? '#e8e2d6' : '#8a97a5' }));
      svg.append(el('text', { x: M.l - 8, y: Y(y) + 4, 'text-anchor': 'end' }, trim(y)));
    }
    const stepX = niceStep(x1 - x0, 6);
    for (let x = Math.ceil(x0 / stepX) * stepX; x <= x1 + 1e-9; x += stepX) {
      svg.append(el('text', { x: X(x), y: H - M.b + 18, 'text-anchor': 'middle' }, trim(x)));
    }
    svg.append(el('text', { x: M.l - 8, y: 14 }, data.yLabel));
    svg.append(el('text', { x: W - M.r, y: H - 5, 'text-anchor': 'end' }, data.xLabel));
    for (const s of [...data.series].reverse()) {
      svg.append(el('path', {
        d: s.points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(''),
        fill: 'none', stroke: `var(--${s.color})`, 'stroke-width': 2.5, 'stroke-linejoin': 'round',
        ...(s.color === 'old' ? { 'stroke-dasharray': '7 5' } : {}),
      }));
    }
    for (const p of data.dots || []) {
      svg.append(el('circle', { cx: X(p.x), cy: Y(p.y), r: 6, fill: 'var(--real)', stroke: '#fff', 'stroke-width': 2 }));
    }
    const m = data.mark;
    if (m && m.x >= x0 && m.x <= x1) {
      svg.append(el('circle', { cx: X(m.x), cy: Y(m.y), r: 6, fill: 'var(--now)', stroke: '#fff', 'stroke-width': 2 }));
    }
    hover();
  }

  function hover() {
    svg.querySelector('.cross')?.remove();
    tip.hidden = index === null;
    if (index === null || !scale) return;
    const p = data.series[0].points[index];
    const x = scale.X(p.x);
    svg.append(el('line', { class: 'cross', x1: x, x2: x, y1: M.t, y2: scale.H - M.b, stroke: '#4a5665' }));
    tip.replaceChildren();
    const head = document.createElement('div');
    head.textContent = `${data.xLabel}：${trim(p.x)}`;
    tip.append(head);
    for (const s of data.series) {
      const line = document.createElement('div');
      const key = document.createElement('span');
      key.className = `key ${s.color}`;
      key.style.display = 'inline-block';
      key.style.verticalAlign = 'middle';
      const b = document.createElement('b');
      b.textContent = data.format(s.points[index].y);
      line.append(key, b, ` ${data.yLabel}　${s.name}`);
      tip.append(line);
    }
    const w = tip.offsetWidth;
    tip.style.left = `${x + 12 + w > scale.W ? Math.max(0, x - 12 - w) : x + 12}px`;
  }

  function point(e) {
    if (!scale) return;
    const box = svg.getBoundingClientRect();
    const n = data.series[0].points.length - 1;
    const f = (e.clientX - box.left - M.l) / (scale.W - M.l - M.r);
    index = Math.round(Math.min(1, Math.max(0, f)) * n);
    hover();
  }
  svg.addEventListener('pointermove', point);
  svg.addEventListener('pointerdown', point);
  const leave = () => { index = null; hover(); };
  svg.addEventListener('pointerleave', leave);
  svg.addEventListener('blur', leave);
  svg.addEventListener('keydown', (e) => {
    if (!data || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const n = data.series[0].points.length - 1;
    index = Math.min(n, Math.max(0, (index ?? 0) + (e.key === 'ArrowRight' ? 1 : -1)));
    hover();
  });
  new ResizeObserver(draw).observe(svg);

  return (next) => { data = next; draw(); fillTable(); };
}
