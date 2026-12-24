// 立體示意圖：葉片外形用真的弦長和扭角畫，風洞照 120 cm 比例畫。
import { section, rootRadius, TUNNEL_SIDE } from './model.js';

const HUB = 0.507; // 輪轂中心離地高（m），支架設計器 DEFAULTS.hubZ
const AHEAD = 0.17; // 葉輪在偏航軸前方多遠（m），支架設計器 OVERHANG
const SLOW = 0.25; // 畫面用慢動作，免得轉太快看起來像倒轉
const SIDE_VIEW = { az: -0.95, el: 0.16 };
const FRONT_VIEW = { az: 0, el: 0 };

export function makeScene(canvas, button) {
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let view = { ...SIDE_VIEW };
  let state = null;
  let theta = 0.3;
  let last = 0;
  let onScreen = true;
  let flakes = [];

  const seed = () => Array.from({ length: 70 }, () => ({
    x: Math.random() * 2.4 - 1.1, y: Math.random() - 0.5, z: Math.random() - 0.5,
  }));

  function draw() {
    if (!state) return;
    const { design: d, result } = state;
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const ca = Math.cos(view.az);
    const sa = Math.sin(view.az);
    const ce = Math.cos(view.el);
    const se = Math.sin(view.el);
    const zoom = Math.min(W / 1.45, H / (d.env === 'open' ? 1.15 : 1.42));
    // 世界座標：x 順風、y 橫向、z 向上，原點在輪轂高度的偏航軸。
    const cam = (p) => {
      const x = p[0] * ca - p[1] * sa;
      const y = p[0] * sa + p[1] * ca;
      return { side: y, up: p[2] * ce + x * se, depth: x * ce - p[2] * se };
    };
    const to = (p) => {
      const c = cam(p);
      const k = (zoom * 4) / (4 + c.depth);
      return [W / 2 + c.side * k, H * 0.5 - (c.up + (d.env === 'open' ? 0.03 : -0.03)) * k, c.depth];
    };
    const yaw = (d.yaw * Math.PI) / 180;
    const turn = (p) => [p[0] * Math.cos(yaw) - p[1] * Math.sin(yaw), p[0] * Math.sin(yaw) + p[1] * Math.cos(yaw), p[2]];

    const faces = [];
    const face = (pts, rgb, edge) => {
      const q = pts.map(to);
      const a = [0, 1, 2].map((i) => pts[1][i] - pts[0][i]);
      const b = [0, 1, 2].map((i) => pts[2][i] - pts[0][i]);
      const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const len = Math.hypot(...n) || 1;
      const light = 0.68 + 0.32 * Math.abs((n[0] * -0.5 + n[1] * 0.35 + n[2] * 0.79) / len);
      faces.push({ q, z: q.reduce((s, v) => s + v[2], 0) / q.length, fill: `rgb(${rgb.map((v) => Math.round(v * light))})`, edge });
    };
    const box = (x0, x1, y0, y1, z0, z1, rgb, move = (p) => p) => {
      const v = (x, y, z) => move([x, y, z]);
      face([v(x0, y0, z0), v(x0, y1, z0), v(x0, y1, z1), v(x0, y0, z1)], rgb);
      face([v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x1, y0, z1)], rgb);
      face([v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1)], rgb);
      face([v(x0, y1, z0), v(x1, y1, z0), v(x1, y1, z1), v(x0, y1, z1)], rgb);
      face([v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)], rgb);
    };

    const wood = [214, 170, 112];
    box(-0.22, 0.22, -0.22, 0.22, -HUB, -HUB + 0.012, wood);
    for (let i = 0; i < 4; i++) {
      box(-0.025, 0.025, -0.025, 0.025, -HUB + 0.012 + i * 0.1, -HUB + 0.112 + i * 0.1, wood);
    }
    box(-0.1, 0.09, -0.06, 0.06, -0.09, -0.075, wood, turn);
    box(-0.09, -0.02, -0.035, 0.035, -0.075, 0.03, [240, 240, 236], turn);
    box(0.01, 0.07, -0.016, 0.016, -0.075, -0.04, [70, 78, 88], turn);
    box(0.09, 0.3, -0.003, 0.003, -0.09, -0.06, wood, turn);
    face([[0.25, 0, -0.14], [0.47, 0, -0.14], [0.47, 0, -0.01], [0.25, 0, -0.01]].map(turn), [217, 115, 13]);
    box(-AHEAD, -0.09, -0.006, 0.006, -0.006, 0.006, [120, 128, 136], turn);

    const R = d.diameter / 2;
    const hub = rootRadius(d);
    for (let b = 0; b < d.count; b++) {
      const t = theta + (b * 2 * Math.PI) / d.count;
      const radial = [0, Math.sin(t), Math.cos(t)];
      const tangent = [0, Math.cos(t), -Math.sin(t)];
      const at = (r) => {
        const { chord, beta } = section(d, r);
        const p = (s) => turn([
          -AHEAD - s * chord * Math.sin(beta),
          radial[1] * r + tangent[1] * s * chord * Math.cos(beta),
          radial[2] * r + tangent[2] * s * chord * Math.cos(beta),
        ]);
        return [p(0.25), p(-0.75)];
      };
      const n = 9;
      let a = at(hub);
      for (let i = 1; i <= n; i++) {
        const c = at(hub + ((R - hub) * i) / n);
        face([a[0], a[1], c[1], c[0]], b === 0 ? [255, 214, 120] : [250, 248, 240], i === n);
        a = c;
      }
      const rod = (r, s) => turn([-AHEAD, radial[1] * r + tangent[1] * s, radial[2] * r + tangent[2] * s]);
      face([rod(0.012, -0.007), rod(0.012, 0.007), rod(hub + 0.02, 0.007), rod(hub + 0.02, -0.007)], [200, 205, 208]);
    }

    const tunnel = d.env !== 'open';
    if (tunnel) {
      const h = TUNNEL_SIDE / 2;
      const zc = TUNNEL_SIDE / 2 - HUB - 0.05;
      const path = (pts, close) => {
        ctx.beginPath();
        pts.map(to).forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
        if (close) ctx.closePath();
      };
      const ring = (x) => [[x, -h, zc - h], [x, h, zc - h], [x, h, zc + h], [x, -h, zc + h]];
      ctx.strokeStyle = '#2b5563';
      ctx.lineWidth = 1.5;
      path([ring(-h)[0], ring(-h)[1], ring(h)[1], ring(h)[0]], true);
      ctx.fillStyle = '#a9c9d3';
      ctx.fill();
      for (const x of [-h, h]) { path(ring(x), true); ctx.stroke(); }
      for (let i = 0; i < 4; i++) { path([ring(-h)[i], ring(h)[i]]); ctx.stroke(); }
    }

    const span = tunnel ? 1.14 : 1.4;
    const streaks = flakes.map((f) => {
      const p = [f.x, f.y * span, f.z * span + 0.04];
      const c = cam(p);
      return { f, p, z: c.depth };
    });
    const items = [...faces, ...streaks].sort((a, b) => b.z - a.z);
    for (const it of items) {
      if (it.q) {
        ctx.beginPath();
        it.q.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
        ctx.closePath();
        ctx.fillStyle = it.fill;
        ctx.strokeStyle = it.fill;
        ctx.lineWidth = 0.8;
        ctx.fill();
        ctx.stroke();
      } else {
        const a = to(it.p);
        const b = to([it.p[0] - 0.03 * d.wind, it.p[1], it.p[2]]);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.strokeStyle = 'rgba(255,255,255,.85)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    canvas.setAttribute('aria-label', `${d.count} 片葉片的風機立體圖，每分鐘 ${Math.round(result.rpm)} 轉`);
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state && onScreen && !document.hidden) {
      const { design: d, result } = state;
      theta = (theta + result.omega * SLOW * dt) % (2 * Math.PI);
      const R = d.diameter / 2;
      for (const f of flakes) {
        const inWake = f.x > -AHEAD && Math.hypot(f.y * 1.2, f.z * 1.2) < R;
        f.x += d.wind * SLOW * dt * (inWake && result.omega > 0 ? 0.55 : 1);
        if (f.x > 1.3) { f.x = -1.1; f.y = Math.random() - 0.5; f.z = Math.random() - 0.5; }
      }
      draw();
    }
    requestAnimationFrame(frame);
  }

  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = [e.clientX, e.clientY, view.az, view.el];
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    view.az = drag[2] - (e.clientX - drag[0]) * 0.008;
    view.el = Math.min(1.2, Math.max(-0.1, drag[3] + (e.clientY - drag[1]) * 0.006));
    label();
    if (still) draw();
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { drag = null; });
  const isFront = () => Math.abs(view.az) < 0.05 && Math.abs(view.el) < 0.05;
  const label = () => { button.textContent = isFront() ? '斜面看' : '正面看'; };
  button.addEventListener('click', () => {
    view = { ...(isFront() ? SIDE_VIEW : FRONT_VIEW) };
    label();
    draw();
  });

  flakes = seed();
  new ResizeObserver(draw).observe(canvas);
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(canvas);
  if (!still) requestAnimationFrame(frame);

  return (design, result) => { state = { design, result }; if (still) draw(); };
}
