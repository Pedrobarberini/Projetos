import { test } from "node:test";
import assert from "node:assert/strict";
import {
  capacity,
  seatName,
  seatIndex,
  rowLabel,
  validateLayout,
  sameLayout,
  stages,
  sides,
} from "../functions/layout.js";
import { initial, validateEvent, ticketCents } from "../functions/program.js";
import { makePlan, makeSeats, frame, floorSVG } from "../floor.js";
import { arenaMesh, arenaCamera } from "../arena-view.js";
import { projection, screenPoint } from "../venue.js";
import { software } from "../raster.js";

const event = {
  stage: "center",
  sectors: sides.map((side, i) => ({
    name: side,
    rows: 100,
    columns: 400,
    cents: (i + 1) * 1001,
    side,
  })),
};
const colors = [
  [241, 116, 99],
  [72, 141, 242],
  [69, 183, 122],
  [238, 198, 90],
  [255, 220, 123],
  [75, 82, 94],
];
test("Compatibilidade com reservas anteriores e limites do editor", () => {
  const legacy = initial[0],
    current = validateEvent(legacy);
  assert.ok(sameLayout(legacy, current));
  assert.equal(seatName(legacy, 239), "L20");
  assert.equal(seatName(current, 109), "F10");
  assert.equal(capacity(current), 240);
  assert.deepEqual([25, 26, 51, 52, 701, 702].map(rowLabel), [
    "Z",
    "AA",
    "AZ",
    "BA",
    "ZZ",
    "AAA",
  ]);
  for (const invalid of [
    { stage: "other" },
    { offset: 101 },
    { offset: 1.5 },
    { sectors: [{ rows: 0, columns: 1 }] },
    { sectors: [{ rows: 1001, columns: 1 }] },
    { sectors: [{ rows: 1, columns: 1.5 }] },
    { sectors: [{ rows: 501, columns: 500 }] },
  ])
    assert.throws(() => validateLayout({ ...event, ...invalid }));
  const max = { sectors: [{ rows: 250, columns: 1000 }] };
  assert.doesNotThrow(() => validateLayout(max));
  assert.equal(seatIndex(max, seatName(max, 249999)), 249999);
  assert.equal(seatIndex(max, "A1001"), -1);
  assert.equal(seatIndex(max, "A0"), -1);
});
test("Setores com tamanhos diferentes e palco em todas as posições", () => {
  for (const stage of stages)
    for (const offset of [-100, 0, 100]) {
      const e = {
        stage,
        offset,
        sectors: sides.map((side, i) => ({
          side,
          rows: i + 1,
          columns: (i + 1) * 11,
        })),
      };
      const plan = makePlan(e),
        seats = makeSeats(plan);
      assert.equal(plan.count, 330);
      assert.equal(new Set(seats.map((s) => s.id)).size, 330);
      for (const s of seats) {
        assert.equal(seatIndex(e, s.id), s.i);
        assert.equal(seatName(e, s.i), s.id);
        assert.ok(
          Math.abs(s.mx - plan.cx) < plan.width / 2 &&
            Math.abs(s.my - plan.cy) < plan.height / 2,
        );
        assert.ok(Math.abs(s.mx) > plan.stageW || Math.abs(s.my) > plan.stageH);
        if (stage === "center")
          assert.ok(
            s.mx * plan.blocks[s.zone].u + s.my * plan.blocks[s.zone].v > 0,
          );
        else if (stage === "top") assert.ok(s.my > 0);
        else if (stage === "bottom") assert.ok(s.my < 0);
        else if (stage === "right") assert.ok(s.mx < 0);
        else assert.ok(s.mx > 0);
      }
    }
});
test("160 mil cadeiras com detalhe limitado à área visível e projeção 3D", () => {
  const plan = makePlan(event),
    seats = makeSeats(plan);
  assert.equal(seats.length, 160000);
  const last = seats.at(-1);
  assert.equal(seatIndex(event, last.id.toLowerCase()), 159999);
  assert.equal(ticketCents(event, last.i, 0.5), 2002);
  const opts = {
    seats,
    cart: new Map([[last.i, 1]]),
    unavailable: () => false,
  };
  const full = frame(plan, 1.6);
  const overview = floorSVG(plan, full, colors, opts);
  assert.ok(overview.length < 10000);
  assert.equal(overview.match(/data-block=/g).length, 4);
  const close = frame(plan, 1.6, full.w / 18, last.mx, last.my);
  const detail = floorSVG(plan, close, colors, opts);
  assert.ok(detail.match(/data-i=/g).length < 400);
  assert.ok(detail.includes('data-i="159999"'));
  const mesh = arenaMesh(
    plan,
    seats,
    colors,
    opts.unavailable,
    opts.cart,
    last.i,
  );
  assert.ok(mesh.byteLength < 6000000);
  const camera = arenaCamera(plan, last, 1.6, false);
  const matrix = projection(camera);
  const screen = screenPoint(
    { x: 0, y: 2.1 * Math.max(1, plan.stageW / 9), z: 0 },
    matrix,
    192,
    120,
  );
  assert.ok(
    Math.abs(screen.x - 96) < 0.01 &&
      Math.abs(screen.y - 60) < 0.01 &&
      screen.depth < 1,
  );
  const ctx = {
    canvas: { width: 192, height: 120 },
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData(frame) {
      this.image = new Uint32Array(frame.data.buffer);
    },
  };
  software(ctx, mesh, matrix);
  assert.ok(new Set(ctx.image).size > 30);
  const wide = arenaMesh(plan, seats, colors, opts.unavailable, opts.cart);
  software(ctx, wide, projection(arenaCamera(plan, last, 1.6, true)));
  assert.ok(new Set(ctx.image).size > 30);
});
