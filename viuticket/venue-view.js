import {
  plan,
  stageFront,
  stageWidth,
  positions,
  cameraFor,
  projection,
  screenPoint,
  clamp,
} from "./venue.js";
import { createAuditorium, builder } from "./auditorium.js";
import { audience, drawAudience } from "./audience.js";
import { createRenderer, software } from "./raster.js";

export function seatCenters(places, matrix, w, h) {
  return places.map((s) => ({
    ...screenPoint({ ...s, y: s.y + 0.75, z: s.z + 0.115 }, matrix, w, h),
    i: s.i,
    id: s.id,
    r: s.r,
  }));
}
function overviewLabels(ctx, points, focus, cart, ratio) {
  const { width: w, height: h } = ctx.canvas;
  const size = Math.min(w / 28, h / 18);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const labelSize = Math.min(13 * ratio, size * 0.52);
  ctx.font = "700 " + labelSize + "px Manrope Variable, sans-serif";
  const rows = new Map();
  for (const p of points) {
    if (!rows.has(p.r)) rows.set(p.r, []);
    rows.get(p.r).push(p);
  }
  for (const row of rows.values()) {
    for (const side of [-1, 1]) {
      const p = side === -1 ? row[0] : row.at(-1);
      const x = clamp(
        p.x + side * size * 1.03,
        labelSize * 0.7,
        w - labelSize * 0.7,
      );
      ctx.fillStyle = "#13172a";
      ctx.beginPath();
      ctx.arc(x, p.y, labelSize * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f3f1ff";
      ctx.fillText(p.id[0], x, p.y);
    }
  }
  for (const p of points) {
    if (!cart.has(p.i) && p.i !== focus) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.shadowColor = "#101023";
    ctx.shadowBlur = 3 * ratio;
    ctx.lineWidth = Math.max(1.5, size * 0.075);
    ctx.strokeStyle = "#fff";
    ctx.lineCap = "round";
    if (p.i === focus) {
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.34, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (cart.has(p.i)) {
      ctx.beginPath();
      ctx.moveTo(-size * 0.17, 0);
      ctx.lineTo(-size * 0.04, size * 0.13);
      ctx.lineTo(size * 0.18, -size * 0.13);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Norte fixo na planta. O leque indica a orientação da câmera da cadeira.
function locator(ctx, places, focus, camera, ratio) {
  const width = clamp((ctx.canvas.width / ratio) * 0.18, 82, 136) * ratio;
  const k = width / (plan.unit * 726);
  const h = width * 0.64,
    pad = 10 * ratio;
  ctx.save();
  ctx.translate(ctx.canvas.width - width - pad, pad);
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(0, 0, width, h, 9 * ratio);
  else ctx.rect(0, 0, width, h);
  ctx.fillStyle = "#090d1de8";
  ctx.fill();
  ctx.clip();
  ctx.translate(width / 2, plan.rowA * plan.unit * k);
  ctx.strokeStyle = "#ffd89b";
  ctx.lineWidth = 1.5 * ratio;
  ctx.beginPath();
  for (let i = -24; i <= 24; i++) {
    const x = (stageWidth * i) / 24;
    ctx.lineTo(x * k, stageFront(x) * k);
  }
  ctx.stroke();
  ctx.fillStyle = "#c7d4f896";
  for (const s of places) {
    ctx.beginPath();
    ctx.arc(s.x * k, s.z * k, k * 0.128, 0, Math.PI * 2);
    ctx.fill();
  }
  const seat = places[focus];
  ctx.translate(seat.x * k, seat.z * k);
  const direction = -Math.PI / 2 - camera.rotation.y;
  const half = Math.atan(
    Math.tan((camera.fov * Math.PI) / 360) * camera.aspect,
  );
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, width, direction - half, direction + half);
  ctx.closePath();
  ctx.fillStyle = "#f9c36a52";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 3.2 * ratio, 0, Math.PI * 2);
  ctx.fillStyle = "#ffc76d";
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  ctx.restore();
}

export function nearestSeat(points, x, y, tolerance) {
  let closest;
  for (const p of points) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < tolerance) {
      closest = p.i;
      tolerance = d;
    }
  }
  return closest;
}

export function createView() {
  let render,
    source,
    places,
    geometry,
    model,
    prefs,
    occupied,
    details,
    points = [],
    preview,
    previewKey;
  function update(
    seats,
    cart,
    unavailable,
    palette,
    settings = { mode: "none", eye: plan.eye },
  ) {
    prefs = settings;
    occupied = unavailable;
    details = new Map();
    previewKey = null;
    if (source !== seats) {
      source = seats;
      places = positions(seats);
      geometry = createAuditorium(places);
    }
    const colors = seats.map(
      (s) =>
        palette[
          unavailable(s.i)
            ? palette.length - 1
            : cart.has(s.i)
              ? palette.length - 2
              : s.zone
        ],
    );
    model = geometry(colors);
  }
  function draw(
    canvas,
    focus,
    cart,
    overview,
    turn,
    tilt,
    small = false,
    moving = false,
  ) {
    if (!canvas?.clientWidth || !canvas.clientHeight) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!render) {
      try {
        render = createRenderer();
      } catch {
        render = software;
      }
    }
    const ratio = moving
      ? render === software
        ? 0.7
        : 1
      : Math.min(2, Math.max(1.35, window.devicePixelRatio || 1), 1750 / w);
    const width = Math.round(w * ratio),
      height = Math.round(h * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext("2d");
    if (
      small &&
      previewKey?.focus === focus &&
      previewKey?.model === model &&
      preview.width === width &&
      preview.height === height
    ) {
      ctx.drawImage(preview, 0, 0);
      return;
    }
    let detail = details.get(focus);
    if (!overview && !detail) {
      const { people, impact } = audience(
        null,
        places,
        focus,
        occupied,
        prefs.mode,
        prefs.eye,
      );
      const crowd = builder();
      drawAudience(crowd, people);
      let vertices = model.full;
      if (people.length) {
        vertices = new Float32Array(model.full.length + crowd.data.length);
        vertices.set(model.full);
        vertices.set(crowd.data, model.full.length);
      }
      detail = { vertices, impact };
      if (details.size >= 2) details.clear();
      details.set(focus, detail);
    }
    const camera = cameraFor(
      places,
      focus,
      w / h,
      overview,
      turn,
      tilt,
      prefs.eye,
    );
    const matrix = projection(camera);
    render(ctx, overview ? model.overview : detail.vertices, matrix);
    if (overview) {
      points = seatCenters(places, matrix, w, h);
      overviewLabels(
        ctx,
        seatCenters(places, matrix, width, height),
        focus,
        cart,
        ratio,
      );
    }
    if (!overview && !small) locator(ctx, places, focus, camera, ratio);
    if (small) {
      preview = document.createElement("canvas");
      preview.width = width;
      preview.height = height;
      preview.getContext("2d").drawImage(canvas, 0, 0);
      previewKey = { focus, model };
    }
    return overview ? undefined : detail.impact;
  }
  return {
    draw,
    update,
    pick(canvas, x, y) {
      const rect = canvas.getBoundingClientRect();
      return nearestSeat(
        points,
        x - rect.left,
        y - rect.top,
        clamp(rect.width / 38, 10, 36),
      );
    },
  };
}
