import test from "node:test";
import assert from "node:assert/strict";
import { seats } from "../functions/catalog.js";
import {
  cameraFor,
  mapSeat,
  plan,
  positions,
  projection,
  screenPoint,
  stageFront,
  stageTarget,
  stageWidth,
} from "../venue.js";
import { seatCenters, nearestSeat } from "../venue-view.js";
import { createAuditorium } from "../auditorium.js";
import { software } from "../raster.js";

const points = positions(seats);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + " ≠ " + b);
test("240 cadeiras mantêm ID, setor, coordenadas e desnível da fileira", () => {
  assert.equal(points.length, 240);
  assert.equal(new Set(points.map((s) => s.id)).size, 240);
  for (const s of points) {
    const flat = mapSeat(seats[s.i]);
    assert.equal(s.id, "ABCDEFGHIJKL"[s.r] + ((s.i % 20) + 1));
    assert.equal(s.zone, Math.floor(s.r / 4));
    close(s.x / plan.unit + 400, flat.x);
    close(s.z / plan.unit + 112, flat.y);
    close(s.y, s.r * plan.rise);
    const left = s.i % 20;
    if (left)
      close(
        (s.x - points[s.i - 1].x) / plan.unit,
        [5, 15].includes(left) ? 64.4 : 28,
      );
    if (s.r > 0)
      close(
        (s.z - points[s.i - 20].z) / plan.unit,
        [4, 8].includes(s.r) ? 41.85 : 27,
      );
  }
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    // Mesma curva quadrática do SVG com extremos em 54 e controle em 6.
    close(
      stageFront((2 * t - 1) * stageWidth) / plan.unit + 112,
      54 * (1 - t) ** 2 + 12 * (1 - t) * t + 54 * t * t,
    );
  }
});
test("cada câmera parte da cadeira e mira o centro do palco sem espelhamento", () => {
  for (const s of points) {
    const c = cameraFor(points, s.i, 1.68, false);
    close(c.position.x, s.x);
    close(c.position.y, s.y + plan.eye);
    close(c.position.z, s.z);
    const matrix = projection(c);
    const center = screenPoint(stageTarget, matrix, 840, 500);
    close(center.x, 420);
    close(center.y, 250);
    assert.ok(screenPoint({ ...stageTarget, x: -1 }, matrix, 840, 500).x < 420);
    assert.ok(screenPoint({ ...stageTarget, x: 1 }, matrix, 840, 500).x > 420);
  }
});
test("seleção na vista geral retorna a mesma cadeira no celular e no computador", () => {
  for (const [w, h] of [
    [350, 318],
    [840, 500],
  ]) {
    for (const [turn, tilt] of [
      [0, 0],
      [0.63, -0.25],
      [-0.93, -0.445],
      [0, 0.466],
    ]) {
      const camera = cameraFor(points, 109, w / h, true, turn, tilt);
      const pixels = seatCenters(points, projection(camera), w, h);
      for (const p of pixels) {
        assert.ok(p.x > 0 && p.x < w && p.y > 0 && p.y < h);
        assert.equal(nearestSeat(pixels, p.x, p.y, 10), p.i);
      }
      assert.equal(nearestSeat(pixels, 0, 0, 10), undefined);
    }
  }
});
test("visualização sem WebGL tem profundidade e distingue extremos e centro", () => {
  const model = createAuditorium(points)(points.map(() => [153, 132, 235]));
  const ctx = {
    canvas: { width: 192, height: 120 },
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData(frame) {
      this.frame = frame.data;
    },
  };
  const images = [];
  for (const i of [0, 19, 109, 229]) {
    software(ctx, model.full, projection(cameraFor(points, i, 1.6, false)));
    assert.ok(new Set(new Uint32Array(ctx.frame.buffer)).size > 200);
    images.push(ctx.frame);
  }
  for (let i = 1; i < images.length; i++)
    assert.notDeepEqual(images[i - 1], images[i]);
});
