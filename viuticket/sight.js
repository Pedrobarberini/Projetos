import { interpolate } from "./functions/drawing.js";

export const eyeHeight = 1.23;
export const lightScale = (p) =>
  Math.max(1, Math.min(18, Math.max(p.stageW, p.stageH) / 9));
export const stageTargetHeight = (p) =>
  p.deck === undefined ? 2.1 * lightScale(p) : p.deck + 1.45;
export const warnings = ["", "Visão parcialmente obstruída", "Visão obstruída"];
export const obstacleName = (o, i) =>
  (o.kind === "wall" ? "Parede " : "Pilar ") + (i + 1);

// A planta e o ambiente 3D usam a mesma unidade horizontal estimada.
// Espessura e diâmetro vêm do painel em centímetros.
export function projectObstacle(o, pitch, origin) {
  const wall = o.kind === "wall";
  const dx = wall ? (o.endX - o.x) / pitch : 0,
    dy = wall ? (o.endY - o.y) / pitch : 0;
  const length = Math.hypot(dx, dy);
  const cx = (o.x - origin.x) / pitch + dx / 2,
    cy = (o.y - origin.y) / pitch + dy / 2;
  const r = o.size / 200,
    half = length / 2;
  const u = wall ? dx / length : 1,
    v = wall ? dy / length : 0;
  const w = wall ? Math.abs(u) * half + Math.abs(v) * r : r;
  const h = wall ? Math.abs(v) * half + Math.abs(u) * r : r;
  return {
    kind: o.kind,
    wall,
    cx,
    cy,
    r,
    half,
    u,
    v,
    base: o.base,
    top: o.base + o.height,
    left: cx - w,
    right: cx + w,
    minY: cy - h,
    maxY: cy + h,
  };
}
export function stageSamples(corners) {
  const samples = [];
  for (const depth of [0.12, 0.5, 0.88]) {
    for (let i = 0; i < 9; i++)
      samples.push(interpolate(corners, 0.04 + i * 0.115, depth));
  }
  return samples;
}
// Interseção do segmento entre o olho e o alvo com um prisma orientado
// ou cilindro vertical. Recorte primeiro pelo intervalo de alturas.
export function intercept(o, x, y, h, dx, dy, dh) {
  let lo = 0,
    hi = 1;
  if (Math.abs(dh) < 1e-10) {
    if (h < o.base || h > o.top) return false;
  } else {
    const a = (o.base - h) / dh,
      b = (o.top - h) / dh;
    lo = Math.max(0, Math.min(a, b));
    hi = Math.min(1, Math.max(a, b));
    if (hi < lo) return false;
  }
  x -= o.cx;
  y -= o.cy;
  if (!o.wall) {
    const d = dx * dx + dy * dy;
    const t = d ? Math.min(hi, Math.max(lo, -(x * dx + y * dy) / d)) : lo;
    return (x + t * dx) ** 2 + (y + t * dy) ** 2 <= o.r * o.r;
  }
  for (let j = 0; j < 2; j++) {
    const a = j ? -o.v : o.u,
      b = j ? o.u : o.v,
      limit = j ? o.r : o.half;
    const start = x * a + y * b,
      delta = dx * a + dy * b;
    if (Math.abs(delta) < 1e-10) {
      if (Math.abs(start) > limit) return false;
    } else {
      const t1 = (-limit - start) / delta,
        t2 = (limit - start) / delta;
      lo = Math.max(lo, Math.min(t1, t2));
      hi = Math.min(hi, Math.max(t1, t2));
      if (hi < lo) return false;
    }
  }
  return true;
}

// Um pilar estreito pode ficar entre duas amostras da mesma linha.
// Teste também a direção do centro do obstáculo contra as três linhas.
function betweenSamples(samples, o, x, y, h, dh) {
  const vx = o.cx - x,
    vy = o.cy - y;
  for (let i = 0; i < samples.length; i += 9) {
    const a = samples[i],
      b = samples[i + 8];
    const ax = a.x - x,
      ay = a.y - y,
      ux = b.x - a.x,
      uy = b.y - a.y;
    const det = vx * uy - vy * ux;
    if (Math.abs(det) < 1e-10) continue;
    const t = (ax * uy - ay * ux) / det;
    const k = (ax * vy - ay * vx) / det;
    if (t > 0 && k >= 0 && k <= 1 && intercept(o, x, y, h, vx * t, vy * t, dh))
      return true;
  }
  return false;
}
export function visibility(plan, s, causes, eye = eyeHeight, coverage) {
  if (!plan.obstacles?.length) return 0;
  if (
    eye === eyeHeight &&
    !causes &&
    !coverage &&
    s.sightFor === plan.obstacles
  )
    return s.sight;
  const x = s.mx,
    y = s.my,
    h = s.y + eye,
    dh = plan.targetHeight - h;
  const bounds = plan.stageBounds,
    points = plan.samples;
  const left = Math.min(x, bounds.left),
    right = Math.max(x, bounds.right);
  const low = Math.min(y, bounds.minY),
    high = Math.max(y, bounds.maxY);
  const all = (1 << points.length) - 1;
  let hits = 0,
    extra = false;
  for (let i = 0; i < plan.obstacles.length; i++) {
    const o = plan.obstacles[i];
    if (
      o.right < left ||
      o.left > right ||
      o.maxY < low ||
      o.minY > high ||
      o.top < Math.min(h, h + dh) ||
      o.base > Math.max(h, h + dh)
    )
      continue;
    let found = false;
    for (let j = 0; j < points.length; j++) {
      if (!causes && hits & (1 << j)) continue;
      const target = points[j];
      if (intercept(o, x, y, h, target.x - x, target.y - y, dh)) {
        hits |= 1 << j;
        found = true;
      }
    }
    if (
      !found &&
      (causes || (!hits && !extra)) &&
      betweenSamples(points, o, x, y, h, dh)
    ) {
      extra = true;
      found = true;
    }
    if (found && causes) causes.push(obstacleName(o, i));
    if (hits === all && !causes) break;
  }
  const result = hits === all ? 2 : hits || extra ? 1 : 0;
  if (coverage) {
    coverage.center = !!(hits & (1 << Math.floor(points.length / 2)));
    let count = 0;
    for (let mask = hits; mask; mask &= mask - 1) count++;
    coverage.fraction = count / points.length;
  }
  if (eye === eyeHeight) {
    s.sightFor = plan.obstacles;
    s.sight = result;
  }
  return result;
}
