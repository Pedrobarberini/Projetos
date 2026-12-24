import { stageFront, stageWidth, stageTarget, plan, clamp } from "./venue.js";

const { sin, cos, PI, abs } = Math;
const ink = [13, 15, 29],
  brass = [246, 196, 126],
  white = [255, 243, 212];
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * clamp(t, 0, 1));
const mul = (a, t) => a.map((x) => Math.min(255, x * t));
const rgb = (a) => a.map((x) => x / 255);
const lit = (x, y, z, c) => [x, y, z, ...rgb(c)];

export function builder() {
  const data = [];
  const tri = (a, b, c) => data.push(...a, ...b, ...c);
  function quad(a, b, c, d) {
    tri(a, b, c);
    tri(c, d, a);
  }
  function box(x, y, z, w, h, d, c, angle = 0) {
    const sx = cos(angle),
      sz = sin(angle);
    function v(i, j, k, t) {
      return lit(
        x + (sx * i * w + sz * k * d) * 0.5,
        y + j * h * 0.5,
        z + (sx * k * d - sz * i * w) * 0.5,
        mul(c, t),
      );
    }
    const a = v(-1, 1, 1, 1.1),
      b = v(1, 1, 1, 1),
      e = v(-1, 1, -1, 1.22),
      f = v(1, 1, -1, 1.17);
    quad(a, b, f, e);
    for (const [i, k, l, n, shade] of [
      [-1, 1, 1, 1, 0.83],
      [1, 1, 1, -1, 0.56],
      [1, -1, -1, -1, 0.81],
      [-1, -1, -1, 1, 0.64],
    ]) {
      quad(
        v(i, -1, k, shade * 0.63),
        v(l, -1, n, shade * 0.63),
        v(l, 1, n, shade),
        v(i, 1, k, shade),
      );
    }
  }
  function disk(x, y, z, rx, ry, c, count = 28) {
    let prev = lit(x + rx, y, z, c);
    for (let i = 1; i <= count; i++) {
      const t = (i * 2 * PI) / count,
        next = lit(x + rx * cos(t), y + ry * sin(t), z, c);
      tri(lit(x, y, z, c), prev, next);
      prev = next;
    }
  }
  return { data, quad, tri, box, disk };
}

// Cúpula de luz e paisagem do painel de LED, sempre em coordenadas do palco.
function backdrop({ quad, tri, disk }) {
  const z = -4.28,
    cy = 2.56;
  const glow = (x, y) => {
    const r = Math.hypot(x, y - cy);
    const c = mix([23, 17, 58], [131, 73, 175], 1 - abs(y - 2.4) * 0.44);
    const haze = mix(
      c,
      [244, 131, 133],
      Math.exp(-0.21 * x * x - 1.4 * (y - 2.15) ** 2),
    );
    return mix(haze, [255, 199, 142], Math.exp(-3 * abs(r - 1.28)) * 0.76);
  };
  const pt = (i, j) => {
    const x = (i - 42) / 8,
      y = 0.69 + j * 0.125;
    return lit(x, y, z, glow(x, y));
  };
  for (let j = 0; j < 32; j++)
    for (let i = 0; i < 84; i++)
      quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1));
  const ring = (i, r, c) =>
    lit(cos((i * PI) / 72) * r, cy + sin((i * PI) / 72) * r, z + 0.015, c);
  for (let i = 0; i < 144; i++) {
    for (const [r1, r2, color] of [
      [1.256, 1.304, white],
      [1.322, 1.33, brass],
      [1.4, 1.407, [245, 161, 147]],
    ]) {
      quad(
        ring(i, r1, color),
        ring(i + 1, r1, color),
        ring(i + 1, r2, color),
        ring(i, r2, color),
      );
    }
  }
  for (let i = 0; i < 185; i++) {
    const x = sin(i * 78.53) * 5.16,
      y = 2.1 + 1.2 * (1 + cos(i * 8.22)),
      r = 0.003 + 0.0015 * (i % 7);
    if (x * x + (y - cy) ** 2 > 2.1)
      disk(x, y, z + 0.019, r, r, [235, 202, 232], 5);
  }
  for (let layer = 0; layer < 5; layer++) {
    const high = [
      [177, 100, 164],
      [130, 76, 154],
      [83, 56, 137],
      [49, 37, 104],
      [28, 26, 72],
    ][layer];
    const edge = (i, onTop) => {
      const x = (i - 105) / 20;
      const y =
        1.83 -
        layer * 0.246 +
        abs(x) * 0.195 +
        sin(x * 1.5 + layer * 3) * 0.18 +
        sin(x * 3.6 + layer) * 0.082 +
        sin(i * 7.8) * 0.039 +
        sin(i * 15) * 0.021;
      return lit(
        x,
        onTop ? y : 0.685,
        z + 0.026 + layer * 0.016,
        onTop ? high : mul(high, 0.5),
      );
    };
    for (let i = 0; i < 210; i++)
      quad(edge(i, 0), edge(i + 1, 0), edge(i + 1, 1), edge(i, 1));
  }
}

export function stage(mesh) {
  const { box, quad, disk } = mesh;
  backdrop(mesh);
  box(0, 2.65, -4.45, 12.12, 4.28, 0.23, [17, 16, 33]);
  const strip = (x, h, offset, c) => lit(x, h, stageFront(x) + offset, c);
  for (let i = 0; i < 72; i++) {
    const a = stageWidth * (i / 36 - 1),
      b = stageWidth * ((i + 1) / 36 - 1);
    const top = (x) => strip(x, 0.65, 0, [42, 37, 57]);
    const back = (x) =>
      lit(
        x,
        0.65,
        -4.45,
        mix([70, 45, 100], [184, 100, 118], Math.exp(-x * x * 0.2)),
      );
    quad(top(a), top(b), back(b), back(a));
    for (const [h1, h2, c] of [
      [-0.12, 0.55, [23, 20, 34]],
      [0.55, 0.581, brass],
      [0.581, 0.65, [57, 44, 65]],
    ])
      quad(
        strip(a, h1, 0, c),
        strip(b, h1, 0, c),
        strip(b, h2, 0, c),
        strip(a, h2, 0, c),
      );
  }
  for (let i = -8; i <= 8; i++) {
    const x = i * 0.635;
    box(x, 4.74, -4.04, 0.31, 0.16, 0.24, [45, 39, 66]);
    disk(x, 4.74, -3.915, 0.091, 0.065, i % 2 ? white : [199, 177, 255], 12);
    box(x, 0.691, stageFront(x) - 0.11, 0.16, 0.067, 0.08, [36, 31, 47]);
    box(x, 0.7, stageFront(x) - 0.062, 0.107, 0.022, 0.02, white);
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 5; j++) {
      const x = (5.33 + j * 0.16) * side;
      box(
        x,
        2.67,
        -4.09,
        0.066,
        4.05,
        0.18,
        j % 2 ? [111, 78, 172] : [243, 184, 142],
      );
    }
    for (let j = 0; j < 5; j++) {
      const x = side * 5.55;
      box(x, 0.868 + j * 0.451, -3.69, 0.625, 0.436, 0.54, [34, 32, 48]);
      disk(x, 0.868 + j * 0.451, -3.412, 0.172, 0.17, ink);
      disk(x, 0.868 + j * 0.451, -3.406, 0.089, 0.088, [35, 33, 47]);
    }
    for (let i = 0; i < 2; i++) {
      const x = side * (1.7 + 1.18 * i);
      box(
        x,
        0.78,
        stageFront(x) - 0.41,
        0.66,
        0.26,
        0.32,
        [29, 26, 45],
        side * 0.19,
      );
    }
  }
  const z = stageTarget.z;
  box(0, 0.673, z, 0.38, 0.045, 0.27, ink);
  box(0, 1.415, z, 0.022, 1.48, 0.022, [35, 29, 45]);
  box(-0.042, 2.15, z, 0.19, 0.042, 0.05, [17, 17, 31]);
  disk(0.046, 2.15, z + 0.032, 0.047, 0.041, ink);
}

function hall(mesh, places) {
  const { quad, box } = mesh;
  // Escadas e patamares seguem as bordas de cada fileira, inclusive os vãos maiores.
  const rows = [];
  for (const s of places) (rows[s.r] ??= []).push(s);
  const half = (plan.pitchY * plan.unit) / 2;
  function edge(r, j) {
    const p = rows[r][j],
      prev = rows[r - 1]?.[j];
    return prev ? (p.z + prev.z) / 2 : p.z - half;
  }
  for (const row of rows) {
    for (let j = -1; j < row.length; j++) {
      const at = (j, back, up, c) => {
        const ix = clamp(j, 0, row.length - 1),
          s = row[ix];
        const x = j < 0 ? -9.43 : j === row.length ? 9.43 : s.x;
        const z = back
          ? rows[s.r + 1]
            ? edge(s.r + 1, ix)
            : s.z + 1.34
          : edge(s.r, ix);
        return lit(x, s.y + up, z, c);
      };
      const a = [45, 46, 65],
        b = [21, 23, 39];
      quad(
        at(j, 0, 0, a),
        at(j + 1, 0, 0, a),
        at(j + 1, 1, 0, b),
        at(j, 1, 0, b),
      );
      quad(
        at(j, 0, 0, b),
        at(j + 1, 0, 0, b),
        at(j + 1, 0, -plan.rise, ink),
        at(j, 0, -plan.rise, ink),
      );
      const gap =
        j < 0 || j === row.length - 1 || row[j + 1].x - row[j].x > 1.18;
      if (gap) {
        const l = at(j, 0, 0, brass),
          r = at(j + 1, 0, 0, brass);
        box(
          (l[0] + r[0]) / 2,
          l[1] + 0.01,
          (l[2] + r[2]) / 2,
          0.72,
          0.018,
          0.035,
          brass,
          Math.atan2(l[2] - r[2], r[0] - l[0]),
        );
      }
    }
  }
  box(0, -0.25, 2.4, 19.1, 0.2, 16.6, [35, 33, 52]);
  for (const row of rows) {
    const r = row[0].r;
    for (const j of [0, row.length - 1]) {
      const s = row[j],
        x = Math.sign(s.x) * 9.43;
      const z1 = edge(r, j),
        z2 = rows[r + 1] ? edge(r + 1, j) : s.z + 1.34;
      quad(
        lit(x, s.y, z1, [40, 39, 60]),
        lit(x, s.y, z2, [42, 41, 60]),
        lit(x, -0.15, z2, ink),
        lit(x, -0.15, z1, ink),
      );
    }
  }
  const last = rows.at(-1);
  for (let j = -1; j < last.length; j++) {
    const v = (j, floor) => {
      const s = last[clamp(j, 0, last.length - 1)];
      const x = j < 0 ? -9.43 : j === last.length ? 9.43 : s.x;
      return lit(
        x,
        floor ? -0.15 : s.y,
        s.z + 1.34,
        floor ? ink : [34, 36, 55],
      );
    };
    quad(v(j, true), v(j, false), v(j + 1, false), v(j + 1, true));
  }
  stage(mesh);
}
function walls(mesh) {
  const { box } = mesh;
  box(0, 4, -4.8, 19.25, 9.2, 0.3, [28, 23, 49]);
  box(0, 4.2, 10.9, 19.25, 9.2, 0.25, [27, 30, 50]);
  box(0, 8.1, 2.9, 19.5, 0.24, 16.3, ink);
  for (let i = 0; i < 11; i++) {
    const z = -3.82 + i * 1.42;
    box(0, 7.8, z, 19.5, 0.35, 0.27, [41, 38, 61]);
    for (const side of [-1, 1]) {
      box(side * 9.57, 3.86, z, 0.25, 8.4, 1.405, [49, 40, 70]);
      box(side * 9.385, 3.86, z - 0.49, 0.15, 8.3, 0.21, [79, 53, 75]);
      box(side * 9.3, 3.4, z - 0.49, 0.028, 6.7, 0.037, [255, 179, 110]);
      for (let j = 0; j < 8; j++)
        box(
          side * 9.421,
          4,
          z - 0.3 + 0.126 * j,
          0.086,
          8,
          0.052,
          [88, 59, 80],
        );
    }
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < 13; j++) {
      box((6.3 + j * 0.245) * s, 3, -4.48, 0.214, 6.6, 0.26, [55, 35, 66]);
      box(
        (6.26 + j * 0.245) * s,
        2.8,
        -4.33,
        0.027,
        5.6,
        0.024,
        j % 3 ? [121, 75, 142] : [243, 166, 115],
      );
    }
  }
  for (let j = 0; j < 3; j++)
    box(0, 5.12 + j * 0.19, -4.3, 12.2, 0.07, 0.16, [137, 98, 174]);
}

export function chair(mesh, p, color) {
  const { box, quad } = mesh;
  const cs = cos(p.yaw),
    sn = sin(p.yaw);
  const v = (x, y, z, c) =>
    lit(p.x + x * cs + z * sn, p.y + y, p.z + z * cs - x * sn, c);
  const block = (x, y, z, w, h, d, c) =>
    box(
      p.x + x * cs + z * sn,
      p.y + y,
      p.z + z * cs - x * sn,
      w,
      h,
      d,
      c,
      p.yaw,
    );
  block(0, 0.21, 0.05, 0.28, 0.42, 0.28, [27, 29, 43]);
  block(0, 0.42, -0.046, 0.54, 0.129, 0.45, mul(color, 0.84));
  for (const side of [-1, 1]) {
    block(side * 0.307, 0.37, 0.04, 0.062, 0.48, 0.29, [41, 39, 55]);
    block(side * 0.307, 0.612, -0.007, 0.087, 0.066, 0.43, [79, 72, 87]);
  }
  // Encosto estofado, curvado transversalmente e inclinado para trás.
  const profile = [
    [-0.265, 0.36],
    [-0.278, 0.64],
    [-0.26, 0.87],
    [-0.247, 0.932],
    [-0.207, 0.974],
    [-0.145, 0.991],
    [0, 0.997],
    [0.145, 0.991],
    [0.207, 0.974],
    [0.247, 0.932],
    [0.26, 0.87],
    [0.278, 0.64],
    [0.265, 0.36],
  ];
  const upper = (x, y, offset) =>
    0.108 + 0.115 * (y - 0.36) - 0.76 * x * x + offset;
  function edge([x, y], offset, scale, lum) {
    const X = x * scale,
      Y = 0.681 + (y - 0.681) * scale;
    return v(
      X,
      Y + (Y - 0.36) * 0.17,
      upper(X, Y, offset),
      mul(color, lum * (0.85 + (y - 0.36) * 0.21)),
    );
  }
  profile.push(profile[0]);
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1],
      b = profile[i];
    const back1 = edge(a, 0.058, 0.89, 0.64),
      back2 = edge(b, 0.058, 0.89, 0.64);
    const rim1 = edge(a, 0.032, 1, 1.15),
      rim2 = edge(b, 0.032, 1, 1.15);
    const front1 = edge(a, -0.063, 0.95, 0.82),
      front2 = edge(b, -0.063, 0.95, 0.82);
    mesh.tri(back1, back2, v(0, 0.735, 0.225, mul(color, 0.39)));
    quad(back1, back2, rim2, rim1);
    quad(rim1, rim2, front2, front1);
    mesh.tri(front1, front2, v(0, 0.735, 0.08, mul(color, 0.63)));
  }
  block(0, 0.931, 0.234, 0.116, 0.039, 0.015, [43, 37, 54]);
  block(0, 0.931, 0.244, 0.087, 0.014, 0.007, brass);
}

export function createAuditorium(places) {
  const room = builder(),
    shell = builder();
  hall(room, places);
  walls(shell);
  const cache = new Map();
  let model;
  return (colors) => {
    const dirty = [];
    for (const s of places) {
      const key = colors[s.i].join(",");
      if (cache.get(s.i)?.key === key) continue;
      const mesh = builder();
      chair(mesh, s, colors[s.i]);
      cache.set(s.i, { key, vertices: Float32Array.from(mesh.data) });
      dirty.push(s.i);
    }
    if (!dirty.length) return model;
    const seatSize = cache.get(0).vertices.length;
    const cutaway = room.data.length + seatSize * places.length;
    const full = model?.full ?? new Float32Array(cutaway + shell.data.length);
    if (!model) {
      full.set(room.data);
      full.set(shell.data, cutaway);
    }
    for (const i of dirty)
      full.set(cache.get(i).vertices, room.data.length + i * seatSize);
    model = { full: full.subarray(), overview: full.subarray(0, cutaway) };
    return model;
  };
}
