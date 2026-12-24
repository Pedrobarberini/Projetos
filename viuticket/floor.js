import { sections, sides, stages, rowLabel } from "./functions/layout.js";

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
export function makePlan(event) {
  const blocks = sections(event),
    round = event.stage === "center";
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
    y: b.level + row,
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
      const button =
        seats && !off
          ? `class="seat" role="button" tabindex="0" data-i="${i}" aria-label="${id}" aria-pressed="${!!selected}"`
          : "";
      result += `<circle cx="${x}" cy="${y}" r=".38" fill="${fill}" ${button}><title>${id}${off ? " · Indisponível" : prices ? " · " + prices[zone] : ""}</title></circle>`;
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
  return result + "</svg>";
}
