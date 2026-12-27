import { eyeHeight, stageTargetHeight } from "./sight.js";
import { stageTarget, stageWidth } from "./venue.js";
import { validHeight } from "./functions/height.js";

// Modelo aproximado: assento a 47 cm + fração da estatura até os olhos.
// Sem preferência, preserve a altura da câmera usada na análise do painel.
export const seatedEye = (cm) =>
  validHeight(cm) ? 0.47 + 0.0044 * cm : eyeHeight;

const shirts = [
  [57, 83, 130],
  [147, 68, 84],
  [66, 121, 122],
  [108, 81, 142],
  [171, 115, 71],
  [54, 57, 81],
  [127, 140, 164],
  [54, 86, 99],
];
const hair = [
  [60, 40, 38],
  [27, 23, 32],
  [87, 57, 45],
  [157, 110, 66],
  [47, 31, 27],
  [116, 98, 90],
];
const skin = [
  [201, 139, 105],
  [126, 76, 58],
  [229, 172, 128],
  [164, 102, 78],
  [93, 58, 50],
];

// A aparência depende só do índice do lugar. Não usa dados de outros perfis.
function spectator(i, x, y, z, yaw, d2) {
  let state = ((i + 1) * 2654435761) >>> 0;
  const rand = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const eye = seatedEye(155 + Math.floor(44 * rand()));
  const lean = (rand() - 0.5) * 0.1;
  const style = Math.floor(rand() * 4);
  const top = style === 1 ? 0.155 : 0.135;
  return {
    i,
    x,
    y,
    z,
    yaw,
    d2,
    eye,
    lean,
    top,
    style,
    shirt: pick(shirts),
    skin: pick(skin),
    hair: pick(hair),
  };
}

// O segmento entre os olhos e o palco é testado no sistema local do corpo.
// Use os centros e as dimensões da cabeça e dos ombros desenhados abaixo.
function intersects(p, origin, target) {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  const ox = origin.x - p.x,
    oz = origin.z - p.z;
  const dx = target.x - origin.x,
    dz = target.z - origin.z;
  function ellipsoid(x, y, z, w, h, d) {
    const a = (c * ox - s * oz - x) / w,
      b = (origin.y - p.y - y) / h,
      f = (s * ox + c * oz - z) / d;
    const u = (c * dx - s * dz) / w,
      v = (target.y - origin.y) / h,
      k = (s * dx + c * dz) / d;
    const t = Math.max(
      0,
      Math.min(1, -(a * u + b * v + f * k) / (u * u + v * v + k * k)),
    );
    return (a + t * u) ** 2 + (b + t * v) ** 2 + (f + t * k) ** 2 <= 1;
  }
  return (
    ellipsoid(p.lean, p.eye, -0.04, 0.11, p.top, 0.125) ||
    ellipsoid(p.lean / 2, p.eye - 0.26, -0.01, 0.253, 0.14, 0.135)
  );
}

function audienceImpact(people, origin, plan) {
  if (!people.length) return "empty";
  const aim = plan ? { x: 0, y: stageTargetHeight(plan), z: 0 } : stageTarget;
  const dx = aim.x - origin.x,
    dz = aim.z - origin.z;
  const targets = [aim];
  // Mesma superfície amostrada das estruturas nas plantas desenhadas.
  // Inclua uma segunda linha, à altura do tronco do artista.
  for (const y of [aim.y, aim.y - 0.65]) {
    if (plan?.samples) {
      for (const t of plan.samples) targets.push({ x: t.x, y, z: t.y });
    } else {
      for (let j = -8; j <= 8; j++) {
        const t = j / 8;
        if (plan?.round) {
          const r = (t * plan.stageW) / Math.hypot(dx, dz);
          targets.push({ x: dz * r, y, z: -dx * r });
        } else {
          const across = !plan || plan.stageW >= plan.stageH;
          targets.push({
            x: across ? t * (plan?.stageW ?? stageWidth) : 0,
            y,
            z: across ? aim.z : t * plan.stageH,
          });
        }
      }
    }
  }
  let partial = false,
    ahead = false;
  for (const p of people) {
    const t = (p.x - origin.x) * dx + (p.z - origin.z) * dz;
    if (t <= 0 || t >= dx * dx + dz * dz) continue;
    ahead = true;
    if (intersects(p, origin, aim)) return "center";
    if (!partial && targets.some((q) => intersects(p, origin, q)))
      partial = true;
  }
  return partial ? "partial" : ahead ? "clear" : "empty";
}

const nearbySquared = 190;
export function audience(plan, seats, focus, occupied, mode, eye) {
  const people = [];
  if (mode === "none") return { people, impact: "off" };
  const from = seats[focus];
  const origin = {
    x: from.mx ?? from.x,
    y: from.y + eye,
    z: from.my ?? from.z,
  };
  for (const seat of seats) {
    if (seat.i === focus) continue;
    const x = seat.mx ?? seat.x,
      z = seat.my ?? seat.z;
    const d2 = (x - origin.x) ** 2 + (z - origin.z) ** 2;
    // Mesmo recorte das cadeiras detalhadas da arena, inclusive com 250 mil lugares.
    if (seats.length > 1000 && d2 > nearbySquared) continue;
    if (mode !== "full" && !occupied(seat.i)) continue;
    people.push(
      spectator(seat.i, x, seat.y, z, seat.yaw ?? Math.atan2(x, z), d2),
    );
  }
  return { people, impact: audienceImpact(people, origin, plan) };
}

// Na busca, indexe o público uma vez por consulta. A malha completa só é
// desenhada quando o cliente abre a vista 3D. O teste final é o da câmera.
export function indexAudience(plan, seats, eye) {
  const large = seats.length > 1000;
  const cells = new Map(),
    step = Math.ceil(Math.sqrt(nearbySquared));
  const key = (x, z) => x + "," + z;
  function add(i) {
    const s = seats[i];
    const id = large
      ? key(Math.floor(s.mx / step), Math.floor(s.my / step))
      : 0;
    if (!cells.has(id)) cells.set(id, []);
    cells.get(id).push(i);
  }
  const aim = plan ? { x: 0, y: stageTargetHeight(plan), z: 0 } : stageTarget;
  const radius = plan?.samples
    ? Math.max(...plan.samples.map((t) => Math.hypot(t.x, t.y)))
    : plan
      ? Math.max(plan.stageW, plan.stageH)
      : stageWidth;
  function impact(i, viewerEye = eye) {
    if (!cells.size) return "empty";
    const seat = seats[i],
      x = seat.mx ?? seat.x,
      z = seat.my ?? seat.z;
    const dx = aim.x - x,
      dz = aim.z - z,
      y = seat.y + viewerEye;
    const distance = Math.hypot(dx, dz),
      minDistance = distance - radius;
    const people = [];
    function visit(cell) {
      if (!cell) return;
      for (const j of cell) {
        if (i === j) continue;
        const p = seats[j],
          px = p.mx ?? p.x,
          pz = p.my ?? p.z;
        const u = px - x,
          v = pz - z,
          d2 = u * u + v * v;
        if (large && d2 > nearbySquared) continue;
        const dot = u * dx + v * dz;
        if (dot <= 0 || dot >= distance * distance) continue;
        // Limite conservador do feixe de raios. Inclua a largura dos ombros.
        if (minDistance > 0) {
          const t = Math.min(1, (Math.sqrt(d2) + 0.4) / minDistance);
          if (Math.abs(dx * v - dz * u) > distance * (0.4 + radius * t))
            continue;
          if (
            p.y + 1.51 < y + Math.min(0, aim.y - 0.65 - y) * t ||
            p.y + 0.74 > y + Math.max(0, aim.y - y) * t
          )
            continue;
        }
        people.push(spectator(j, px, p.y, pz, p.yaw ?? Math.atan2(px, pz), d2));
      }
    }
    if (!large) visit(cells.get(0));
    else {
      const a = Math.floor(x / step),
        b = Math.floor(z / step);
      for (let r = a - 1; r <= a + 1; r++)
        for (let c = b - 1; c <= b + 1; c++) visit(cells.get(key(r, c)));
    }
    return audienceImpact(people, { x, y, z }, plan);
  }
  return { add, impact };
}

// Superfícies de seções elípticas, iluminadas por cima e pelo palco.
// Reduza o número de anéis e de segmentos à distância.
export function drawAudience(mesh, people) {
  for (const p of people) {
    const { x, y, z, yaw, eye, lean, shirt, skin, hair, style, d2 } = p;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const near = d2 < 13,
      close = d2 < 4.1;
    const n = close ? 20 : near ? 12 : d2 < 50 ? 8 : 5;
    function loft(color, rings, steps = n) {
      let prev;
      for (const [cx, h, cz, w, d, light] of rings) {
        const row = [];
        for (let i = 0; i < steps; i++) {
          const a = (i * 2 * Math.PI) / steps,
            u = Math.cos(a),
            v = Math.sin(a);
          const X = cx + w * u,
            Z = cz + d * v;
          const edge = (1 - Math.abs(v)) ** 3;
          const l = light * (0.64 - 0.14 * v + 0.12 * u + 0.18 * edge);
          row.push([
            x + X * c + Z * s,
            y + h,
            z + Z * c - X * s,
            (color[0] * l + light * (13 + 24 * edge)) / 255,
            (color[1] * l + light * 9) / 255,
            (color[2] * l + light * (24 + 34 * edge)) / 255,
          ]);
        }
        if (prev)
          for (let i = 0; i < steps; i++) {
            const j = (i + 1) % steps;
            mesh.quad(prev[i], prev[j], row[j], row[i]);
          }
        prev = row;
      }
    }
    const shoulder = eye - 0.19;
    loft(shirt, [
      [0, 0.47, 0, 0.16, 0.105, 0.48],
      [lean * 0.4, shoulder - 0.08, -0.01, 0.25, 0.13, 0.85],
      [lean * 0.5, shoulder, -0.01, 0.21, 0.105, 1.13],
      [lean * 0.6, shoulder + 0.05, -0.01, 0.065, 0.073, 1.38],
    ]);
    if (near) {
      loft(
        skin,
        [
          [lean * 0.55, shoulder, -0.01, 0.068, 0.07, 0.6],
          [lean, eye - 0.045, -0.04, 0.066, 0.063, 0.86],
        ],
        8,
      );
      for (const sign of [-1, 1]) {
        const arm = sign * 0.22,
          leg = sign * 0.108;
        loft(
          shirt,
          [
            [arm, 0.61, -0.03, 0.066, 0.077, 0.48],
            [arm, shoulder - 0.08, 0, 0.065, 0.09, 0.85],
            [
              arm * 0.83 + lean * 0.5,
              shoulder + 0.01,
              -0.01,
              0.04,
              0.052,
              1.04,
            ],
          ],
          8,
        );
        loft(
          [39, 45, 67],
          [
            [leg, 0.03, -0.4, 0.062, 0.08, 0.43],
            [leg, 0.46, -0.4, 0.078, 0.09, 0.64],
            [leg, 0.54, -0.23, 0.095, 0.25, 0.83],
            [leg, 0.62, -0.2, 0.065, 0.17, 1],
          ],
          8,
        );
        loft(
          skin,
          [
            [arm, 0.6, -0.04, 0.048, 0.063, 0.6],
            [arm, 0.64, -0.17, 0.05, 0.16, 0.94],
            [arm, 0.69, -0.19, 0.016, 0.11, 1.1],
          ],
          8,
        );
      }
    }
    if (near || d2 < 50) {
      loft(skin, [
        [lean, eye - 0.123, -0.084, 0.049, 0.051, 0.6],
        [lean, eye - 0.062, -0.058, 0.085, 0.104, 0.78],
        [lean, eye + 0.027, -0.05, 0.094, 0.119, 1],
        [lean, eye + 0.092, -0.04, 0.078, 0.084, 1.18],
      ]);
      if (close)
        for (const side of [-1, 1]) {
          const ear = lean + side * 0.092;
          loft(
            skin,
            [
              [ear, eye - 0.052, -0.036, 0.006, 0.009, 0.6],
              [ear, eye - 0.02, -0.036, 0.015, 0.023, 0.91],
              [ear, eye + 0.008, -0.036, 0.009, 0.014, 1.15],
            ],
            8,
          );
        }
    }
    const width = style === 1 ? 0.118 : 0.102;
    loft(
      hair,
      near
        ? [
            [
              lean,
              eye - (style === 2 ? 0.184 : 0.096),
              0.022,
              style === 2 ? 0.104 : 0.06,
              0.052,
              0.53,
            ],
            [lean, eye - 0.02, 0.008, width, 0.091, 0.74],
            [lean, eye + 0.042, -0.035, width, 0.126, 0.98],
            [lean, eye + 0.092, -0.038, width * 0.86, 0.106, 1.23],
            [lean, eye + p.top - 0.009, -0.039, width * 0.46, 0.064, 1.54],
            [lean, eye + p.top, -0.04, 0, 0, 1.8],
          ]
        : [
            [lean, eye - 0.14, -0.02, 0.063, 0.064, 0.56],
            [lean, eye + 0.024, -0.032, width, 0.13, 0.98],
            [lean, eye + p.top, -0.04, 0.04, 0.055, 1.52],
          ],
    );
  }
}
