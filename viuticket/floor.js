import { sections, sides, stages, rowLabel } from "./functions/layout.js";
import { interpolate } from "./functions/drawing.js";
import {
  projectObstacle,
  stageSamples,
  stageTargetHeight,
  visibility,
  warnings,
} from "./sight.js";

// Unidades de uma cadeira. X cresce para a direita e Y para baixo na planta.
const vectors = [
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 0],
];
function aisle(col, n) {
  // Um bloco central de dez cadeiras e corredores a cada dez.
  const middle = Math.floor(n / 2);
  return n <= 12 ? 0 : Math.floor((col - middle + 5) / 10) * 1.15;
}
function lateral(col, n) {
  return (
    col - (n - 1) / 2 + aisle(col, n) - (aisle(0, n) + aisle(n - 1, n)) / 2
  );
}
export function point(block, row, x) {
  if (block.corners)
    return interpolate(
      block.corners,
      0.5 + x / (2 * block.half),
      (row + 0.5) / block.rows,
    );
  const distance = block.depth + row,
    angle = block.round ? x / distance : 0;
  const across = block.round ? Math.sin(angle) * distance : x - block.shift;
  const away = block.round ? Math.cos(angle) * distance : distance;
  return {
    x: block.v * across + block.u * away,
    y: block.v * away - block.u * across,
  };
}
export function outline(b, front = -0.48, back = b.rows - 0.52) {
  const points = [];
  const n = b.round ? 32 : 1;
  for (let i = 0; i <= n; i++)
    points.push(point(b, front, b.half * ((i * 2) / n - 1)));
  for (let i = n; i >= 0; i--)
    points.push(point(b, back, b.half * ((i * 2) / n - 1)));
  return points;
}
// Conserve proporções e distâncias da imagem. Use a menor distância entre
// fileiras ou cadeiras como unidade, inclusive em setores em forma de leque.
function fromDrawing(blocks, drawing) {
  const origin = interpolate(drawing.stage, 0.5, 0.5);
  let pitch = Infinity;
  for (const b of blocks) {
    b.half = lateral(b.columns - 1, b.columns) + 0.5;
    const points = drawing.areas[b.zone].corners;
    for (let i = 0; i < 4; i++) {
      const a = points[i],
        next = points[(i + 1) % 4],
        prev = points[(i + 3) % 4];
      const x = next.x - a.x,
        y = next.y - a.y,
        u = prev.x - a.x,
        v = prev.y - a.y;
      const cross = x * v - y * u;
      const width = cross / Math.hypot(u, v),
        height = cross / Math.hypot(x, y);
      pitch = Math.min(
        pitch,
        (i % 2 ? height : width) / (2 * b.half),
        (i % 2 ? width : height) / b.rows,
      );
    }
  }
  const project = (points) =>
    points.map((p) => ({
      x: (p.x - origin.x) / pitch,
      y: (p.y - origin.y) / pitch,
    }));
  const stageCorners = project(drawing.stage);
  let count = 0;
  for (const b of blocks) {
    const area = drawing.areas[b.zone];
    b.corners = project(area.corners);
    b.elevation = area.elevation;
    b.rise = area.rise / 100;
    count += b.count;
  }
  const obstacles = (drawing.obstacles ?? []).map((o) =>
    projectObstacle(o, pitch, origin),
  );
  const all = [...stageCorners, ...blocks.flatMap((b) => b.corners)];
  for (const o of obstacles)
    all.push({ x: o.left, y: o.minY }, { x: o.right, y: o.maxY });
  const xs = all.map((p) => p.x),
    ys = all.map((p) => p.y);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  const length = (i) => {
    const a = stageCorners[i],
      b = stageCorners[(i + 1) % 4];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const stageW = (length(0) + length(2)) / 4,
    stageH = (length(1) + length(3)) / 4;
  const deck = obstacles.length ? (drawing.deck ?? 1) : undefined;
  const sx = stageCorners.map((p) => p.x),
    sy = stageCorners.map((p) => p.y);
  return {
    blocks,
    stageCorners,
    stageW,
    stageH,
    pitch,
    obstacles,
    samples: stageSamples(stageCorners),
    stageBounds: {
      left: Math.min(...sx),
      right: Math.max(...sx),
      minY: Math.min(...sy),
      maxY: Math.max(...sy),
    },
    deck,
    targetHeight: stageTargetHeight({ stageW, stageH, deck }),
    count,
    width: right - left + 4,
    height: bottom - top + 4,
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
  };
}
export function makePlan(event) {
  const blocks = sections(event),
    round = event.stage === "center";
  if (event.drawing) return fromDrawing(blocks, event.drawing);
  const stage = event.stage ?? "top",
    horizontal = stage === "top" || stage === "bottom";
  const half = Math.max(
    ...blocks.map((b) => lateral(b.columns - 1, b.columns) + 0.5),
  );
  const radius = round
    ? Math.max(4.5, half * 0.2)
    : Math.min(Math.max(2.5, half * 0.68), Math.max(7, half * 0.35));
  const shift = round ? 0 : (half * (event.offset ?? 0)) / 100;
  const depths = new Map();
  const first = round
    ? Math.max(radius + 2.5, half / 0.745)
    : Math.max(3.5, half * 0.13 + 2);
  let count = 0;
  for (const b of blocks) {
    const direction = round ? sides.indexOf(b.side) : stages.indexOf(stage);
    const [u, v] = vectors[direction];
    const depth = depths.get(direction) ?? first;
    Object.assign(b, {
      round,
      u,
      v,
      shift,
      depth,
      level: depth - first,
      elevation: (depth - first) * 0.18,
      rise: 0.18,
      half: lateral(b.columns - 1, b.columns) + 0.5,
    });
    depths.set(direction, depth + b.rows + 1.25);
    count += b.count;
  }
  const stageW = round || horizontal ? radius : Math.max(0.85, first * 0.34);
  const stageH = round || !horizontal ? radius : Math.max(0.85, first * 0.34);
  const bounds = blocks.flatMap((b) => outline(b));
  const room = round ? Math.max(...depths.values()) : 0;
  let left = -Math.max(room, stageW),
    right = -left,
    top = -Math.max(room, stageH),
    bottom = -top;
  for (const p of bounds) {
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y);
  }
  const width = right - left + 4,
    height = bottom - top + 3;
  return {
    blocks,
    stage,
    stageW,
    stageH,
    round,
    count,
    width,
    height,
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
    first,
  };
}
export function place(b, row, col) {
  const x = lateral(col, b.columns),
    { x: mx, y: my } = point(b, row, x),
    r = b.first + row;
  return {
    i: b.start + row * b.columns + col,
    zone: b.zone,
    r,
    column: col,
    id: rowLabel(r) + (col + 1),
    x,
    y: b.elevation + row * b.rise,
    mx,
    my,
  };
}
export function makeSeats(plan) {
  const seats = new Array(plan.count);
  for (const b of plan.blocks)
    for (let r = 0; r < b.rows; r++)
      for (let c = 0; c < b.columns; c++) {
        const s = place(b, r, c);
        seats[s.i] = s;
      }
  return seats;
}
// Para comprovantes antigos, reprojete apenas os assentos do pedido.
export function orderSight(event) {
  if (!event.drawing?.obstacles?.length) return () => "";
  const plan = makePlan(event);
  return (i, eye) => {
    const b = plan.blocks.find((b) => i >= b.start && i < b.start + b.count);
    if (!b) return "";
    const offset = i - b.start;
    return warnings[
      visibility(
        plan,
        place(b, Math.floor(offset / b.columns), offset % b.columns),
        undefined,
        eye,
      )
    ];
  };
}
export const middleSeat = (b) =>
  b.start +
  Math.floor((b.rows - 1) / 2) * b.columns +
  Math.floor((b.columns - 1) / 2);
export function frame(plan, aspect, zoom = 1, x = plan.cx, y = plan.cy) {
  const w = Math.max(plan.width, plan.height * aspect) / zoom,
    h = w / aspect;
  return { x, y, w, h, box: [x - w / 2, y - h / 2, w, h].join(" ") };
}
function sectorShape(b, color) {
  const boundary = outline(b)
    .map((p) => p.x.toFixed(3) + "," + p.y.toFixed(3))
    .join(" ");
  const p = point(b, (b.rows - 1) / 2, 0);
  const size = Math.min(
    b.rows * 0.62,
    b.columns * 0.6,
    Math.max(0.8, Math.min(b.columns, b.rows) * 0.25),
  );
  return `<g data-block="${b.zone}"><polygon points="${boundary}" fill="${color}" fill-opacity=".58" stroke="${color}" stroke-width=".06"/><text x="${p.x}" y="${p.y}" font-size="${size}" dy=".35em" fill="var(--text)">${b.zone + 1}</text></g>`;
}
function stageShape(plan) {
  const { stageW: w, stageH: h, round, stage } = plan;
  if (plan.stageCorners) {
    const [a, b] = plan.stageCorners;
    const points = plan.stageCorners.map((p) => p.x + "," + p.y).join(" ");
    const rotation =
      (((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 270) % 180) - 90;
    const font = Math.min(w * 0.36, h * 0.92);
    return `<polygon points="${points}" fill="var(--accent)" opacity=".9"/><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="var(--text)" stroke-width="${font * 0.14}"/><text transform="rotate(${rotation})" fill="var(--base)" font-size="${font}" dy=".35em">PALCO</text>`;
  }
  const rotate = stage === "left" ? -90 : stage === "right" ? 90 : 0;
  const size = round
    ? w * 0.42
    : Math.min(Math.max(w, h) * 0.4, Math.min(w, h) * 1.1);
  return `<g><rect x="${-w}" y="${-h}" width="${w * 2}" height="${h * 2}" rx="${round ? w : Math.min(0.6, h)}" fill="var(--accent)" opacity=".92"/><text transform="rotate(${rotate})" fill="var(--base)" font-size="${size}" dy=".35em" letter-spacing=".1em">PALCO</text></g>`;
}
export function visible(s, f, pad = 1) {
  return (
    Math.abs(s.mx - f.x) < f.w / 2 + pad && Math.abs(s.my - f.y) < f.h / 2 + pad
  );
}
export function floorSVG(
  plan,
  f,
  colors,
  { seats, cart, unavailable, prices, target } = {},
) {
  const large = f.w > 48 || f.h > 48;
  let result =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f.box}" text-anchor="middle" font-weight="800" data-detail="${!large}">` +
    stageShape(plan);
  if (large) {
    for (const b of plan.blocks) result += sectorShape(b, colors[b.zone]);
    for (const index of cart?.keys() ?? []) {
      const s = seats[index];
      result += `<circle cx="${s.mx}" cy="${s.my}" r="${f.w / 130}" fill="var(--accent)" stroke="var(--base)" stroke-width="${f.w / 520}" pointer-events="none"/>`;
    }
  } else {
    if (plan.stageCorners)
      for (const b of plan.blocks)
        result += `<polygon points="${b.corners.map((p) => p.x + "," + p.y).join(" ")}" stroke="${colors[b.zone]}" stroke-width=".04" fill="${colors[b.zone]}" fill-opacity=".08"/>`;
    const append = (s) => {
      const { i, id, r, zone, mx, my, column } = s;
      const b = plan.blocks[zone],
        off = unavailable?.(i),
        selected = cart?.has(i);
      const fill = off
        ? "var(--off)"
        : selected
          ? "var(--accent)"
          : colors[zone];
      const x = mx.toFixed(3),
        y = my.toFixed(3);
      if (column === 0 || column === b.columns - 1) {
        const side = column === 0 ? -1 : 1;
        const p = point(b, r - b.first, s.x + side * 1.15);
        result += `<text x="${p.x}" y="${p.y}" dy=".34em" font-size=".43" fill="var(--muted)">${rowLabel(r)}</text>`;
      }
      const risk = off ? 0 : visibility(plan, s);
      const note = risk ? " · " + warnings[risk] : "";
      const button =
        seats && !off
          ? `class="seat" role="button" tabindex="0" data-i="${i}" aria-label="${id}${note}" aria-pressed="${!!selected}"`
          : "";
      result += `<circle cx="${x}" cy="${y}" r=".38" fill="${fill}" ${button}><title>${id}${off ? " · Indisponível" : prices ? " · " + prices[zone] : ""}${note}</title></circle>`;
      if (risk)
        result += `<circle data-sight="${risk}" cx="${x}" cy="${y}" r=".39" fill="none" stroke="${risk === 2 ? "#ff616d" : "#ffb343"}" stroke-width=".105" ${risk === 1 ? 'stroke-dasharray=".26 .14"' : ""} pointer-events="none"/>`;
      if (i === target)
        result += `<circle cx="${x}" cy="${y}" r=".48" fill="none" stroke="var(--text)" stroke-width=".07" pointer-events="none"/>`;
      if (selected || f.w < 21) {
        const code = String(column + 1),
          row = rowLabel(r);
        const twoLines = !selected && b.columns > 20;
        const label = selected
          ? "✓"
          : twoLines
            ? `<tspan x="${x}" dy="-.12em">${row}</tspan><tspan x="${x}" dy="1em">${code}</tspan>`
            : code;
        result += `<text x="${x}" y="${y}" dy="${twoLines ? 0 : ".35em"}" pointer-events="none" font-size="${twoLines ? (code.length > 3 ? ".2" : ".24") : ".30"}" fill="var(--base)">${label}</text>`;
      }
    };
    if (seats) {
      for (const s of seats) if (visible(s, f, 1.6)) append(s);
    } else
      for (const b of plan.blocks)
        for (let r = 0; r < b.rows; r++)
          for (let c = 0; c < b.columns; c++) append(place(b, r, c));
  }
  for (const o of plan.obstacles ?? []) {
    const stroke = Math.max(0.02, Math.min(o.r * 0.15, f.w / 700));
    const shape = o.wall
      ? `rect x="${-o.half}" y="${-o.r}" width="${o.half * 2}" height="${o.r * 2}" transform="translate(${o.cx} ${o.cy}) rotate(${(Math.atan2(o.v, o.u) * 180) / Math.PI})"`
      : `circle cx="${o.cx}" cy="${o.cy}" r="${o.r}"`;
    result += `<${shape} fill="#60414e" fill-opacity=".77" stroke="#ff9e7f" stroke-width="${stroke}" pointer-events="none"/>`;
  }
  return result + "</svg>";
}
