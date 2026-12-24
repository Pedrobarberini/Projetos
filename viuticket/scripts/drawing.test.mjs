import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanvas, PDFDocument } from "@napi-rs/canvas";
import {
  validateDrawing,
  turnCorners,
  rectangle,
} from "../functions/drawing.js";
import { capacity, sameLayout, seatIndex } from "../functions/layout.js";
import { validateEvent, initial } from "../functions/program.js";
import { makePlan, makeSeats, frame, floorSVG } from "../floor.js";
import { arenaCamera, arenaMesh } from "../arena-view.js";
import { software } from "../raster.js";
import { projection } from "../venue.js";
import { rasterPage } from "../read-pdf.js";
const stage = rectangle({ x: 200, y: 20 }, { x: 600, y: 100 });
const drawing = {
  width: 800,
  height: 600,
  stage,
  areas: [
    {
      corners: rectangle({ x: 100, y: 130 }, { x: 700, y: 280 }, stage),
      rise: 0,
      elevation: 0,
    },
    {
      corners: [
        { x: 90, y: 320 },
        { x: 700, y: 310 },
        { x: 750, y: 550 },
        { x: 40, y: 540 },
      ],
      rise: 25,
      elevation: 4,
    },
  ],
};
const event = validateEvent({
  ...initial[0],
  drawing,
  sectors: [
    { name: "Frente", cents: 123, rows: 4, columns: 18 },
    { name: "Fundo", cents: 234, rows: 8, columns: 24 },
  ],
});
const palette = [
  [145, 162, 249],
  [32, 185, 190],
  [239, 165, 112],
  [50, 60, 70],
];
test("Os cantos e a altura controlam a planta, a posição das cadeiras e a câmera", () => {
  const plan = makePlan(event),
    seats = makeSeats(plan);
  assert.equal(capacity(event), 264);
  assert.equal(seats[72].id, "E1");
  assert.equal(seats[71].y, 0);
  assert.equal(seats[72].y, 4);
  assert.equal(seats.at(-1).y, 5.75);
  assert.ok(seats[0].my > plan.stageH);
  assert.ok(seats[72].mx > seats.at(-24).mx);
  const scene = arenaMesh(plan, seats, palette, () => false, new Map(), 72);
  assert.ok(scene.every(Number.isFinite));
  const canvas = createCanvas(240, 140);
  const camera = arenaCamera(plan, seats[72], 240 / 140, false);
  assert.equal(camera.position.y, 5.23);
  software(canvas.getContext("2d"), scene, projection(camera));
  const pixels = canvas.getContext("2d").getImageData(0, 0, 240, 140).data;
  assert.ok(new Set(new Uint32Array(pixels.buffer)).size > 30);
  const turned = structuredClone(event);
  turned.drawing.areas[0].corners = turnCorners(
    turned.drawing.areas[0].corners,
    2,
  );
  assert.ok(!sameLayout(event, turned));
  const reversed = makeSeats(makePlan(turned));
  assert.ok(reversed[0].my > seats[0].my);
  assert.equal(reversed[0].id, seats[0].id);
});
test("Recusa plantas incompletas, cruzadas, fora dos limites ou sobrepostas", () => {
  for (const change of [
    (d) => (d.stage = null),
    (d) => d.areas.pop(),
    (d) => (d.areas[0].rise = -1),
    (d) => (d.areas[1].elevation = Infinity),
    (d) => (d.stage[0].x = 801),
    (d) => d.areas[0].corners.reverse(),
    (d) => (d.stage = d.areas[1].corners),
    (d) => (d.areas[1].corners[0].y = 220),
  ]) {
    const bad = structuredClone(drawing);
    change(bad);
    assert.throws(() => validateDrawing(bad, 2));
  }
  const shared = structuredClone(drawing);
  shared.areas[0].corners[0].y = shared.areas[0].corners[1].y = 100;
  assert.doesNotThrow(() => validateDrawing(shared, 2));
});
test("100 mil lugares em setores marcados mantêm a numeração e o zoom", () => {
  const big = {
    ...event,
    sectors: event.sectors.map((s) => ({ ...s, rows: 200, columns: 250 })),
  };
  const plan = makePlan(big),
    seats = makeSeats(plan);
  const last = seats.at(-1);
  assert.equal(seatIndex(big, last.id), 99999);
  const full = frame(plan, 1.7);
  const svg = floorSVG(
    plan,
    frame(plan, 1.7, full.w / 18, last.mx, last.my),
    ["red", "blue"],
    { seats },
  );
  assert.ok(svg.includes('data-i="99999"'));
  assert.ok(svg.match(/<circle/g).length < 400);
});
test("Lê a primeira página de um PDF de planta e mantém suas proporções", async () => {
  const source = new PDFDocument();
  const page = source.beginPage(800, 400);
  page.fillStyle = "#000";
  page.fillRect(100, 50, 600, 100);
  source.endPage();
  source.beginPage(300, 300);
  source.endPage();
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const image = await rasterPage(
    getDocument,
    new Uint8Array(source.close()),
    () => createCanvas(10, 10),
  );
  assert.equal(image.width, 2200);
  assert.equal(image.height, 1100);
  assert.equal(image.getContext("2d").getImageData(500, 200, 1, 1).data[0], 0);
});
