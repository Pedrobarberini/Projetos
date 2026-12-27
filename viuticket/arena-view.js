import { OrthographicCamera, PerspectiveCamera, Vector3 } from "three";
import { builder, stage, chair } from "./auditorium.js";
import { clamp, projection, screenPoint } from "./venue.js";
import { createRenderer, software } from "./raster.js";
import { point } from "./floor.js";
import { interpolate } from "./functions/drawing.js";

import { eyeHeight, lightScale, stageTargetHeight } from "./sight.js";
import { audience, drawAudience } from "./audience.js";
function platform(mesh, p) {
  if (!p.round) {
    // O palco do auditório original é orientado e redimensionado para a nova planta.
    const { u, v } = p.blocks[0],
      data = mesh.data;
    stage(mesh);
    for (let i = 0; i < data.length; i += 6) {
      if (p.stageCorners) {
        const { x, y } = interpolate(
          p.stageCorners,
          0.5 - data[i] / 12.2,
          0.5 - (data[i + 2] + 2.97) / 3.36,
        );
        data[i] = x;
        // Altura real informada para o piso. Acima dele preserve a escala
        // vertical do cenário e da pessoa que está no palco.
        const y0 = data[i + 1];
        data[i + 1] =
          p.deck === undefined
            ? y0 * lightScale(p)
            : y0 > 0.65
              ? p.deck + (y0 - 0.65)
              : y0 * (p.deck / 0.65);
        data[i + 2] = y;
        continue;
      }
      const x = (data[i] * Math.max(p.stageW, p.stageH)) / 6.1;
      const z = ((data[i + 2] + 2.97) * Math.min(p.stageW, p.stageH)) / 1.68;
      data[i] = x * v + z * u;
      data[i + 1] *= lightScale(p);
      data[i + 2] = z * v - x * u;
    }
    return;
  }
  const h = lightScale(p),
    radius = p.stageW;
  // Plataforma e telão panorâmico com faixas de luz visíveis dos quatro lados.
  const at = (i, r, y, c) => [
    Math.cos((i * Math.PI) / 64) * r * radius,
    y * h,
    Math.sin((i * Math.PI) / 64) * r * radius,
    ...c,
  ];
  for (let i = 0; i < 128; i++) {
    const band = (r, low, high, c, d = c) =>
      mesh.quad(
        at(i, r, low, c),
        at(i + 1, r, low, c),
        at(i + 1, r, high, d),
        at(i, r, high, d),
      );
    mesh.tri(
      at(0, 0, 0.69, [0.92, 0.61, 0.46]),
      at(i, 1, 0.69, [0.36, 0.24, 0.56]),
      at(i + 1, 1, 0.69, [0.36, 0.24, 0.56]),
    );
    band(1, 0, 0.57, [0.09, 0.08, 0.19], [0.55, 0.28, 0.59]);
    band(1, 0.57, 0.69, [1, 0.73, 0.55]);
    band(0.53, 2.64, 2.74, [0.95, 0.63, 0.38]);
    band(
      0.53,
      2.74,
      4.2,
      [0.9, 0.31, 0.43],
      [0.21 + 0.13 * Math.sin(i * 0.78), 0.12, 0.57],
    );
    band(0.53, 4.2, 4.36, [0.76, 0.68, 1]);
    if (i % 4 === 0) {
      const [x, y, z] = at(i, 0.86, 0.81, []);
      mesh.box(x, y, z, 0.15 * h, 0.25 * h, 0.15 * h, [253, 228, 183]);
    }
  }
  mesh.box(0, 1.43 * h, 0, 0.038 * h, 1.48 * h, 0.038 * h, [40, 36, 62]);
  mesh.box(0, 2.17 * h, 0, 0.24 * h, 0.066 * h, 0.06 * h, [41, 26, 52]);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    mesh.box(
      Math.sin(a) * radius * 0.71,
      0.813 * h,
      Math.cos(a) * radius * 0.71,
      0.54 * h,
      0.245 * h,
      0.36 * h,
      [48, 39, 69],
      a,
    );
  }
}
// Piso e luz ambiente só na vista da cadeira. A envoltória fica fora do mapa
// e não introduz estruturas entre as cadeiras e o palco.
function surroundings(mesh, p) {
  const extent = Math.max(p.width, p.height, 10);
  const radius = 1.6 * extent;
  const size = Math.max(p.stageW, p.stageH, 1);
  const floor = -0.085;
  const bands = [
    [0, floor, [0.39, 0.19, 0.34]],
    [size * 0.98, floor, [0.23, 0.13, 0.26]],
    [size * 1.55, floor, [0.105, 0.082, 0.164]],
    [size * 2.4, floor, [0.052, 0.055, 0.105]],
    [radius, floor, [0.037, 0.046, 0.091]],
    [radius, radius * 0.07, [0.102, 0.08, 0.185]],
    [radius, radius * 0.32, [0.035, 0.037, 0.091]],
    [radius, radius, [0.031, 0.038, 0.085]],
  ];
  const at = (i, r, h, rgb) => {
    const a = (i * Math.PI) / 80;
    const light = 0.91 + 0.09 * Math.cos(a * 16);
    return [Math.cos(a) * r, h, Math.sin(a) * r, ...rgb.map((v) => v * light)];
  };
  for (let i = 0; i < 160; i++) {
    for (let j = 1; j < bands.length; j++) {
      const a = bands[j - 1],
        b = bands[j];
      mesh.quad(at(i, ...a), at(i + 1, ...a), at(i + 1, ...b), at(i, ...b));
    }
    for (const high of [0.083, 0.16]) {
      const light = i % 5 === 0 ? [0.96, 0.77, 0.63] : [0.41, 0.35, 0.72];
      const rim = (k, h) =>
        at(i + k, radius * 0.99, radius * (high + h), light);
      mesh.quad(rim(0, 0), rim(0.32, 0), rim(0.32, 0.003), rim(0, 0.003));
    }
  }
}
const position = (s) => ({ x: s.mx, y: s.y + 0.66, z: s.my });
export function arenaCamera(
  p,
  seat,
  aspect,
  overview,
  turn = 0,
  tilt = 0,
  eye = eyeHeight,
) {
  const height = Math.max(
    ...(p.obstacles ?? []).map((o) => o.top),
    ...p.blocks.map((b) => b.elevation + b.rows * b.rise + 1),
    p.deck === undefined ? 5 * lightScale(p) : p.deck + 4.35,
  );
  const size = Math.max(p.width, p.height, height, 10);
  let cam;
  if (overview) {
    const elevation = clamp(1.17 + tilt, 0.72, 1.56);
    const cx = Math.sin(turn),
      cz = Math.cos(turn);
    const w = Math.abs(cz) * p.width + Math.abs(cx) * p.height;
    const h = Math.abs(cx) * p.width + Math.abs(cz) * p.height;
    const extent =
      0.53 *
      Math.max(
        w / aspect,
        h * Math.sin(elevation) + height * Math.cos(elevation),
      );
    cam = new OrthographicCamera(
      -extent * aspect,
      extent * aspect,
      extent,
      -extent,
      0.05,
      size * 6,
    );
    const center = new Vector3(p.cx, height / 2, p.cy);
    cam.position
      .set(
        cx * Math.cos(elevation),
        Math.sin(elevation),
        cz * Math.cos(elevation),
      )
      .multiplyScalar(3 * size)
      .add(center);
    cam.lookAt(center);
  } else {
    cam = new PerspectiveCamera(61, aspect, 0.08, size * 4);
    cam.position.set(seat.mx, seat.y + eye, seat.my);
    cam.rotation.order = "YXZ";
    cam.lookAt(0, stageTargetHeight(p), 0);
    cam.rotation.y += turn;
    cam.rotation.x = clamp(cam.rotation.x + tilt, -1.25, 1.25);
  }
  cam.updateMatrixWorld();
  return cam;
}

function structures(mesh, obstacles) {
  for (const o of obstacles) {
    if (o.wall) {
      const angle = -Math.atan2(o.v, o.u);
      mesh.box(
        o.cx,
        (o.top + o.base) / 2,
        o.cy,
        o.half * 2,
        o.top - o.base,
        o.r * 2,
        [173, 116, 106],
        angle,
      );
      // Feche também a face inferior de uma parede elevada.
      const corner = (i, j) => [
        o.cx + i * o.u * o.half - j * o.v * o.r,
        o.base,
        o.cy + i * o.v * o.half + j * o.u * o.r,
        0.27,
        0.16,
        0.14,
      ];
      mesh.quad(corner(1, 1), corner(-1, 1), corner(-1, -1), corner(1, -1));
    } else {
      const ring = (i, h) => {
        const t = (i * Math.PI) / 16;
        const k = 0.67 + 0.24 * Math.cos(t + 0.7) + (h === o.top ? 0.1 : 0);
        return [
          o.cx + Math.cos(t) * o.r,
          h,
          o.cy + Math.sin(t) * o.r,
          k,
          k * 0.66,
          k * 0.48,
        ];
      };
      for (let i = 0; i < 32; i++) {
        const a = ring(i, o.base),
          b = ring(i + 1, o.base),
          c = ring(i + 1, o.top),
          d = ring(i, o.top);
        mesh.quad(a, b, c, d);
        mesh.tri(a, b, [o.cx, o.base, o.cy, 0.25, 0.17, 0.12]);
        mesh.tri(c, d, [o.cx, o.top, o.cy, 0.98, 0.8, 0.62]);
      }
    }
  }
}
export function arenaMesh(
  p,
  seats,
  palette,
  unavailable,
  cart,
  focus,
  people = [],
) {
  const mesh = builder(),
    from = seats[focus];
  platform(mesh, p);
  if (from) surroundings(mesh, p);
  structures(mesh, p.obstacles ?? []);
  // Superfície de cada setor. Limite de subdivisões independente da capacidade.
  for (const b of p.blocks) {
    const segments = p.round ? Math.min(22, b.columns) : 1;
    const bands = Math.min(44, b.rows);
    const vertex = (r, i, brightness) => {
      const a = point(b, r, b.half * ((i * 2) / segments - 1));
      return [
        a.x,
        b.elevation + r * b.rise - 0.02,
        a.y,
        ...palette[b.zone].map((v) => (v * brightness) / 255),
      ];
    };
    if (b.corners) {
      const top = [
        vertex(-0.48, 0, 0.38),
        vertex(-0.48, 1, 0.38),
        vertex(b.rows - 0.52, 1, 0.38),
        vertex(b.rows - 0.52, 0, 0.38),
      ];
      const ground = (v) => [v[0], -0.2, v[2], 0.045, 0.054, 0.1];
      for (let i = 0; i < 4; i++) {
        const a = top[i],
          c = top[(i + 1) % 4];
        mesh.quad(a, c, ground(c), ground(a));
      }
    }
    for (let n = 0; n < bands; n++) {
      const r = (n * b.rows) / bands - 0.48,
        end = ((n + 1) * b.rows) / bands - 0.48;
      const k = p.count <= 1000 ? 0.21 : 0.7;
      for (let i = 0; i < segments; i++) {
        mesh.quad(
          vertex(r, i, k * 0.65),
          vertex(r, i + 1, k * 0.65),
          vertex(end, i + 1, k),
          vertex(end, i, k),
        );
      }
    }
  }
  // A vista individual concentra os detalhes nas cadeiras vizinhas.
  for (const s of seats) {
    const selected = cart.has(s.i);
    const dist = from
      ? (s.mx - from.mx) ** 2 + (s.my - from.my) ** 2
      : Infinity;
    if (s === from || (p.count > 1000 && !selected && dist > 190)) continue;
    const color =
      palette[
        unavailable(s.i)
          ? palette.length - 1
          : selected
            ? palette.length - 2
            : s.zone
      ];
    const yaw = Math.atan2(s.mx, s.my),
      y = s.y;
    if (dist < 17) chair(mesh, { x: s.mx, y, z: s.my, yaw }, color);
    else if (from) {
      // Encosto e assento simplificados à distância, mantendo o espaço para o tronco.
      const shade = color.map((v) => v * 0.7);
      mesh.box(s.mx, y + 0.425, s.my, 0.55, 0.14, 0.45, shade, yaw);
      mesh.box(
        s.mx + 0.17 * Math.sin(yaw),
        y + 0.74,
        s.my + 0.17 * Math.cos(yaw),
        0.54,
        0.57,
        0.105,
        shade,
        yaw,
      );
    } else {
      const size =
        !from && selected
          ? Math.max(0.68, Math.max(p.width, p.height) / 85)
          : 0.68;
      mesh.box(s.mx, y + 0.57, s.my, size, 0.78, size * 0.87, color, yaw);
    }
  }
  drawAudience(mesh, people);
  return new Float32Array(mesh.data);
}

let renderer;
export function createArenaView(plan) {
  let seats,
    colors,
    unavailable,
    selection,
    overviewMesh,
    prefs,
    details,
    matrix;
  function update(
    list,
    cart,
    off,
    palette,
    settings = { mode: "none", eye: eyeHeight },
  ) {
    seats = list;
    colors = palette;
    unavailable = off;
    selection = cart;
    prefs = settings;
    overviewMesh = null;
    details = new Map();
  }
  function draw(canvas, focus, cart, overview, turn, tilt, small, moving) {
    if (!canvas?.clientWidth || !canvas.clientHeight) return;
    if (!renderer) {
      try {
        renderer = createRenderer();
      } catch {
        renderer = software;
      }
    }
    const ratio = moving
      ? 0.85
      : Math.min(2, window.devicePixelRatio || 1, 1600 / canvas.clientWidth);
    const w = (canvas.width = Math.round(canvas.clientWidth * ratio));
    const h = (canvas.height = Math.round(canvas.clientHeight * ratio));
    const eye = prefs.eyeAt?.(focus) ?? prefs.eye;
    const view = projection(
      arenaCamera(plan, seats[focus], w / h, overview, turn, tilt, eye),
    );
    let detail = details.get(focus);
    if (overview) {
      matrix = view;
      overviewMesh ??= arenaMesh(plan, seats, colors, unavailable, selection);
    } else if (!detail) {
      const { people, impact } = audience(
        plan,
        seats,
        focus,
        unavailable,
        prefs.mode,
        eye,
      );
      detail = {
        impact,
        mesh: arenaMesh(
          plan,
          seats,
          colors,
          unavailable,
          selection,
          focus,
          people,
        ),
      };
      // Guarde só a câmera e a miniatura entre os quadros de uma rotação.
      if (details.size >= 2) details.clear();
      details.set(focus, detail);
    }
    const ctx = canvas.getContext("2d");
    renderer(ctx, overview ? overviewMesh : detail.mesh, view);
    if (overview) {
      const pt = screenPoint(position(seats[focus]), matrix, w, h);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 6 * ratio, 0, Math.PI * 2);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2 * ratio;
      ctx.stroke();
    }
    return overview ? undefined : detail.impact;
  }
  function pick(canvas, x, y) {
    if (!matrix) return;
    const rect = canvas.getBoundingClientRect();
    let nearest = null,
      distance = Math.max(10, rect.width / 32) ** 2;
    for (const s of seats) {
      const pt = screenPoint(position(s), matrix, rect.width, rect.height);
      const d = (x - rect.left - pt.x) ** 2 + (y - rect.top - pt.y) ** 2;
      if (d < distance) {
        nearest = s.i;
        distance = d;
      }
    }
    return nearest;
  }
  return { draw, update, pick };
}
