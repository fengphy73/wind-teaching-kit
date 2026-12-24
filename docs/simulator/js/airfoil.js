// NACA 2412 在低雷諾數的升力、阻力係數。
// 由 NeuralFoil 0.3.3（以 XFoil 資料訓練的模型，xxxlarge）算出，n_crit = 5（氣流帶一點亂流）。
// 這是光滑標準翼型的計算值，不是老師實際做出來那片葉片的量測值。
export const POLAR = {
  alphaMin: -10,
  alphaStep: 2,
  re: [12500, 25000, 50000, 100000, 200000],
  cl: [
    [-0.484, -0.502, -0.502, -0.408, -0.115, -0.038, 0.079, 0.271, 0.505, 0.665, 0.744, 0.775, 0.804, 0.846, 0.878, 0.948, 1.013, 1.076],
    [-0.507, -0.59, -0.532, -0.381, -0.209, -0.029, 0.282, 0.526, 0.744, 0.914, 1.005, 0.944, 0.838, 0.857, 0.895, 0.948, 1.011, 1.069],
    [-0.579, -0.673, -0.548, -0.388, -0.15, 0.211, 0.444, 0.652, 0.839, 0.968, 1.045, 1.129, 1.072, 0.881, 0.911, 0.95, 1.011, 1.069],
    [-0.806, -0.713, -0.56, -0.295, -0.031, 0.242, 0.488, 0.679, 0.861, 1.008, 1.11, 1.18, 1.214, 1.142, 0.926, 0.962, 1.016, 1.074],
    [-0.872, -0.733, -0.475, -0.217, 0.013, 0.219, 0.495, 0.684, 0.866, 1.029, 1.164, 1.245, 1.282, 1.275, 1.221, 0.98, 1.025, 1.083],
  ],
  cd: [
    [0.1239, 0.0941, 0.0661, 0.047, 0.0371, 0.0375, 0.0429, 0.054, 0.0707, 0.089, 0.111, 0.1412, 0.1724, 0.2021, 0.2321, 0.2544, 0.2765, 0.2971],
    [0.1073, 0.0683, 0.0439, 0.0328, 0.0277, 0.0294, 0.0348, 0.0396, 0.0435, 0.0459, 0.057, 0.0929, 0.1516, 0.187, 0.2202, 0.2435, 0.2654, 0.287],
    [0.0812, 0.0434, 0.0304, 0.0242, 0.0212, 0.0209, 0.0211, 0.0223, 0.0247, 0.0295, 0.0409, 0.0568, 0.0885, 0.1718, 0.2079, 0.2378, 0.2612, 0.2839],
    [0.0408, 0.0285, 0.0222, 0.018, 0.0147, 0.0135, 0.0136, 0.0151, 0.0175, 0.0227, 0.0312, 0.043, 0.0613, 0.0985, 0.1972, 0.232, 0.2599, 0.2838],
    [0.0266, 0.0207, 0.0163, 0.0131, 0.0108, 0.0094, 0.0102, 0.0115, 0.014, 0.0188, 0.0245, 0.0336, 0.0496, 0.0751, 0.1141, 0.2244, 0.2563, 0.2835],
  ],
};

const RAD = Math.PI / 180;
const BLEND_FROM = 20;
const BLEND_TO = 24;

// 大攻角時葉片幾乎像一塊平板，表格外改用平板公式。
function flatPlate(alphaDeg) {
  const a = alphaDeg * RAD;
  return { cl: 1.1 * Math.sin(2 * a), cd: 0.03 + 1.25 * Math.sin(a) ** 2 };
}

export function liftDrag(alphaDeg, re) {
  const plate = flatPlate(alphaDeg);
  const last = POLAR.alphaMin + POLAR.alphaStep * (POLAR.cl[0].length - 1);
  if (alphaDeg >= BLEND_TO || alphaDeg <= -16) return plate;

  const a = Math.min(last, Math.max(POLAR.alphaMin, alphaDeg));
  const x = (a - POLAR.alphaMin) / POLAR.alphaStep;
  const i = Math.min(POLAR.cl[0].length - 2, Math.floor(x));
  const fa = x - i;

  const r = Math.min(POLAR.re.at(-1), Math.max(POLAR.re[0], re));
  let j = 0;
  while (j < POLAR.re.length - 2 && r > POLAR.re[j + 1]) j++;
  const fr = Math.log(r / POLAR.re[j]) / Math.log(POLAR.re[j + 1] / POLAR.re[j]);

  const pick = (t) => (1 - fr) * ((1 - fa) * t[j][i] + fa * t[j][i + 1])
    + fr * ((1 - fa) * t[j + 1][i] + fa * t[j + 1][i + 1]);
  const cl = pick(POLAR.cl);
  const cd = pick(POLAR.cd);

  let w = 0;
  if (alphaDeg > BLEND_FROM) w = (alphaDeg - BLEND_FROM) / (BLEND_TO - BLEND_FROM);
  if (alphaDeg < POLAR.alphaMin) w = (POLAR.alphaMin - alphaDeg) / 6;
  return { cl: cl * (1 - w) + plate.cl * w, cd: cd * (1 - w) + plate.cd * w };
}
