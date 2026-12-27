import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { validateDrawing, rectangle } from "../functions/drawing.js";
import { sameLayout } from "../functions/layout.js";
import { makePlan, makeSeats, frame, floorSVG, orderSight } from "../floor.js";
import { arenaMesh, arenaCamera } from "../arena-view.js";
import { software } from "../raster.js";
import { projection } from "../venue.js";
import { visibility, intercept, projectObstacle } from "../sight.js";
import {
  audience,
  seatedEye,
  drawAudience,
  indexAudience,
} from "../audience.js";
import { suggestSeats } from "../recommendations.js";
import { builder } from "../auditorium.js";
import { positions, cameraFor } from "../venue.js";
import { seats as demo } from "../functions/catalog.js";

const stage = rectangle({ x: 200, y: 20 }, { x: 600, y: 100 });
const corners = rectangle({ x: 100, y: 180 }, { x: 700, y: 480 }, stage);
const event = (obstacles = [], deck = 1) => ({
  drawing: validateDrawing(
    {
      width: 800,
      height: 600,
      stage,
      deck,
      areas: [{ corners, elevation: 0, rise: 0 }],
      obstacles,
    },
    1,
  ),
  sectors: [{ rows: 11, columns: 21, name: "Pista", cents: 4000 }],
});
const wall = {
  kind: "wall",
  x: 10,
  y: 150,
  endX: 790,
  endY: 150,
  size: 25,
  base: 0,
  height: 4,
};
const pillar = { kind: "pillar", x: 400, y: 160, size: 60, base: 0, height: 4 };
test("Sugestões reagem à altura, ao público e às estruturas sem ocultar o único lugar livre", async () => {
  const rank = async (obstacles, cm, occupied = () => false) => {
    const plan = makePlan(event(obstacles)),
      seats = makeSeats(plan);
    const results = await suggestSeats({
      plan,
      seats,
      eye: seatedEye(cm),
      unavailable: occupied,
    });
    for (const { items } of results)
      for (const s of items) {
        assert.ok(!occupied(s.i));
        assert.equal(
          s.structure,
          visibility(plan, seats[s.i], undefined, seatedEye(cm)),
        );
      }
    return results.map((g) => g.items[0]);
  };
  const [best] = await rank([], 140);
  assert.equal(best.i, 94);
  const [short] = await rank([], 140, (i) => i === 10);
  const [tall] = await rank([], 220, (i) => i === 10);
  assert.notEqual(short.i, best.i);
  assert.equal(tall.i, best.i);
  const [side] = await rank([pillar], 140);
  assert.notEqual(side.i, best.i);
  assert.equal(side.severity, 0);
  const [limited] = await rank([pillar], 140, (i) => i !== best.i);
  assert.deepEqual(limited.causes, ["Pilar 1"]);
  assert.ok(limited.severity > 0);
  const [blocked] = await rank([wall], 140);
  assert.deepEqual(blocked.causes, ["Parede 1"]);
  assert.equal(blocked.severity, 3);
  assert.deepEqual(await rank([], 140, () => true), []);
});
test("O grupo troca de ordem para evitar o público, uma parede ou um pilar conforme a altura", async () => {
  for (const obstacle of [
    null,
    { ...pillar, x: 370, y: 250, height: 1.4 },
    { ...wall, endX: 370, y: 250, endY: 250, height: 1.4 },
  ]) {
    const plan = makePlan(event(obstacle ? [obstacle] : []));
    const seats = makeSeats(plan);
    const unavailable = (i) => !obstacle && i === 10;
    const rank = (cm) =>
      suggestSeats({
        plan,
        seats,
        unavailable,
        count: cm.length,
        eyes: cm.map(seatedEye),
      });
    const [best] = await rank([190, 145]);
    const [swapped] = await rank([145, 190]);
    const [bothShort] = await rank([145, 145]);
    assert.deepEqual(
      best.items.map((s) => s.i),
      swapped.items.map((s) => s.i),
    );
    assert.notDeepEqual(
      best.items.map((s) => s.i),
      bothShort.items.map((s) => s.i),
    );
    assert.deepEqual(
      best.items.map((s) => s.member),
      obstacle ? [0, 1] : [1, 0],
    );
    for (const [j, s] of best.items.entries()) {
      assert.equal(s.member, 1 - swapped.items[j].member);
      assert.equal(s.eye, seatedEye([190, 145][s.member]));
      assert.equal(s.severity, 0);
      assert.equal(visibility(plan, seats[s.i], undefined, s.eye), 0);
      assert.equal(
        audience(plan, seats, s.i, unavailable, "occupied", s.eye).impact,
        s.publicView,
      );
    }
    const tall = best.items.find((s) => s.member === 0);
    if (obstacle) {
      assert.equal(
        visibility(plan, seats[tall.i], undefined, seatedEye(145)),
        1,
      );
    } else {
      assert.equal(
        audience(plan, seats, tall.i, unavailable, "occupied", seatedEye(145))
          .impact,
        "partial",
      );
    }
  }
});

test("Cada pessoa recebe uma cadeira, mesmo com alturas repetidas ou bloqueio total", async () => {
  const plan = makePlan(event([wall])),
    seats = makeSeats(plan);
  const eyes = [150, 200, 150, 170, 180, 150, 160, 160, 185, 190].map(
    seatedEye,
  );
  const groups = await suggestSeats({
    plan,
    seats,
    count: 10,
    eyes,
    unavailable: () => false,
  });
  assert.equal(groups.length, 3);
  for (const { items } of groups) {
    assert.equal(new Set(items.map((s) => s.member)).size, 10);
    assert.deepEqual(
      items.filter((s) => s.eye === eyes[0]).map((s) => s.member),
      [0, 2, 5],
    );
    for (const s of items) {
      assert.equal(s.eye, eyes[s.member]);
      assert.equal(s.severity, 3);
      assert.deepEqual(s.causes, ["Parede 1"]);
    }
  }
  assert.deepEqual(
    await suggestSeats({
      plan,
      seats,
      count: 3,
      eyes,
      unavailable: () => false,
    }),
    [],
  );
});

test("Grupo com dez alturas distintas em arena de 250 mil lugares", async () => {
  const plan = makePlan({
      stage: "top",
      sectors: [{ rows: 500, columns: 500 }],
    }),
    seats = makeSeats(plan);
  const eyes = [164, 158, 177, 159, 175, 167, 190, 154, 180, 200].map(
    seatedEye,
  );
  const unavailable = (i) => i % 71 === 0;
  const groups = await suggestSeats({
    plan,
    seats,
    count: 10,
    eyes,
    unavailable,
    full: true,
  });
  assert.equal(groups.length, 3);
  assert.equal(
    new Set(groups.flatMap((g) => g.items.map((s) => s.i))).size,
    30,
  );
  for (const { items } of groups) {
    assert.equal(new Set(items.map((s) => s.member)).size, 10);
    for (const [j, s] of items.entries()) {
      assert.ok(!unavailable(s.i));
      assert.equal(s.i, items[0].i + j);
      assert.equal(s.eye, eyes[s.member]);
      assert.equal(seats[s.i].r, seats[items[0].i].r);
      assert.equal(seats[s.i].x, seats[items[0].i].x + j);
    }
  }
});

test("Grupos preservam a fileira, o setor e o corredor e não repetem cadeiras", async () => {
  const plan = makePlan({
      stage: "left",
      sectors: [
        { rows: 2, columns: 20 },
        { rows: 3, columns: 20 },
      ],
    }),
    seats = makeSeats(plan);
  const available = new Set([
    4, 5, 19, 20, 39, 40, 41, 42, 51, 52, 73, 74, 80, 81,
  ]);
  const rank = (zone) =>
    suggestSeats({
      plan,
      seats,
      zone,
      count: 2,
      unavailable: (i) => !available.has(i),
    });
  assert.deepEqual(await rank(0), []);
  const groups = await rank(1);
  assert.equal(groups.length, 3);
  const unique = new Set();
  for (const { items, zone } of groups) {
    assert.equal(zone, 1);
    const [a, b] = items.map((s) => seats[s.i]);
    assert.equal(a.r, b.r);
    assert.equal(b.x - a.x, 1);
    for (const { i } of items) {
      assert.ok(available.has(i));
      unique.add(i);
    }
  }
  assert.equal(unique.size, 6);
});
test("A busca usa a mesma obstrução pelo público da câmera em plantas grandes, centrais e antigas", () => {
  const eye = seatedEye(148);
  for (const stage of ["top", "left", "center", "drawing", "legacy"]) {
    const plan =
      stage === "legacy"
        ? null
        : makePlan(
            stage === "drawing"
              ? event([pillar])
              : { stage, sectors: [{ rows: 37, columns: 40 }] },
          );
    const seats = plan ? makeSeats(plan) : positions(demo);
    const occupied = (i) => i % 3 !== 0;
    const lookup = indexAudience(plan, seats, eye);
    for (const s of seats) if (occupied(s.i)) lookup.add(s.i);
    const risk = (v) => (v === "empty" ? "clear" : v);
    for (let i = 0; i < seats.length; i += 39) {
      assert.equal(
        risk(lookup.impact(i)),
        risk(audience(plan, seats, i, occupied, "occupied", eye).impact),
        stage + " " + i,
      );
    }
  }
});
const risk = (items, deck) => {
  const plan = makePlan(event(items, deck));
  return visibility(plan, makeSeats(plan)[115]);
};
test("O teste considera a altura, a direção, o fim do segmento e a largura real", () => {
  assert.equal(risk([]), 0);
  assert.equal(risk([wall]), 2);
  assert.equal(risk([pillar]), 1);
  assert.equal(risk([{ ...pillar, x: 421, size: 1 }]), 1);
  assert.equal(risk([{ ...pillar, x: 5 }]), 0);
  assert.equal(risk([{ ...wall, y: 500, endY: 500 }]), 0);
  assert.equal(risk([{ ...wall, y: 10, endY: 10 }]), 0);
  assert.equal(risk([{ ...wall, height: 1 }]), 0);
  assert.equal(risk([{ ...wall, base: 3 }]), 0);
  assert.equal(risk([wall], 9), 0);
  const elevated = event([wall]);
  elevated.drawing.areas[0].rise = 100;
  const p = makePlan(elevated),
    rows = makeSeats(p);
  assert.equal(visibility(p, rows[10]), 2);
  // A fileira mais alta enxerga o centro, mas a borda da frente ainda fica atrás da parede.
  assert.equal(visibility(p, rows.at(-11)), 1);
  elevated.drawing.obstacles[0].height = 3;
  const low = makePlan(elevated);
  assert.equal(visibility(low, makeSeats(low).at(-11)), 0);
  const center = projectObstacle({ ...wall, x: 0, y: 0, endX: 8, endY: 8 }, 1, {
    x: 0,
    y: 0,
  });
  assert.ok(intercept(center, 1, 5, 1, 6, 0, 0));
  assert.ok(!intercept(center, 1, 5, 1, 2, 0, 0));
  const post = projectObstacle({ ...pillar, x: 3, y: 3, size: 200 }, 1, {
    x: 0,
    y: 0,
  });
  assert.ok(intercept(post, 3, 3, 1, 0, 0, 5));
  assert.ok(!intercept(post, 3, 3, 5, 0, 0, 5));
});
test("Combina barreiras, identifica as causas e mantém a cadeira selecionável", () => {
  const a = { ...wall, endX: 400 },
    b = { ...wall, x: 400 };
  const p = makePlan(event([a, b, pillar])),
    seats = makeSeats(p),
    causes = [];
  assert.equal(visibility(p, seats[115], causes), 2);
  assert.deepEqual(causes, ["Parede 1", "Parede 2", "Pilar 3"]);
  assert.equal(orderSight(event([a, b]))(115), "Visão obstruída");
  assert.equal(orderSight(event([]))(115), "");
  const svg = floorSVG(p, frame(p, 1.6), ["blue"], { seats, cart: new Map() });
  assert.match(svg, /data-i="115" aria-label="F11 · Visão obstruída"/);
  assert.ok(svg.includes('data-sight="2"'));
  assert.equal(seats[115].id, "F11");
});
test("A câmera e a malha renderizam paredes e pilares nas coordenadas do diagnóstico", () => {
  const pixels = (list) => {
    const plan = makePlan(event(list)),
      seats = makeSeats(plan);
    const canvas = createCanvas(260, 160);
    const mesh = arenaMesh(
      plan,
      seats,
      [
        [70, 160, 232],
        [201, 158, 116],
        [65, 70, 96],
      ],
      () => false,
      new Map(),
      115,
    );
    assert.ok(mesh.every(Number.isFinite));
    const cam = arenaCamera(plan, seats[115], 260 / 160, false);
    software(canvas.getContext("2d"), mesh, projection(cam));
    return canvas.getContext("2d").getImageData(130, 80, 1, 1).data;
  };
  const clear = pixels([{ ...wall, height: 0.5 }]);
  const blocked = pixels([wall]),
    partial = pixels([pillar]);
  assert.notDeepEqual(blocked, clear);
  assert.notDeepEqual(partial, clear);
  assert.notDeepEqual(partial, blocked);
});
test("As medidas e os limites são validados e as mudanças entram na revisão da planta", () => {
  for (const bad of [
    { kind: "x" },
    { base: -1 },
    { height: 0 },
    { size: Infinity },
    { x: -2 },
    { endX: 900 },
    { endX: 10 },
  ]) {
    assert.throws(() => event([{ ...wall, ...bad }]));
  }
  assert.throws(() => event([wall], -1));
  assert.throws(() => event(Array(65).fill(wall)));
  assert.ok(!sameLayout(event([pillar]), event([wall])));
  assert.ok(!sameLayout(event([wall]), event([wall], 3)));
  const old = event();
  delete old.drawing.obstacles;
  assert.ok(sameLayout(old, event()));
});
test("Diagnóstico de 100 mil lugares sem mudar códigos ou capacidade", () => {
  const large = event([wall, pillar]);
  large.sectors[0].rows = 200;
  large.sectors[0].columns = 500;
  const p = makePlan(large),
    seats = makeSeats(p);
  assert.equal(seats.length, 100000);
  assert.ok(seats.every((s) => visibility(p, s) === 2));
  assert.equal(p.targetHeight, 2.45);
  const scene = audience(p, seats, 50000, () => true, "full", seatedEye(175));
  assert.ok(scene.people.length > 0 && scene.people.length < 1000);
});

test("A altura só altera a câmera do cliente e não muda o diagnóstico padrão da planta", () => {
  const eye = seatedEye(151);
  const legacy = positions(demo);
  assert.equal(
    cameraFor(legacy, 109, 1.6, false, 0, 0, eye).position.y,
    legacy[109].y + eye,
  );
  const plan = makePlan(event([{ ...wall, height: 1.82 }]));
  const seat = makeSeats(plan)[115];
  const original = visibility(plan, seat);
  assert.equal(
    arenaCamera(plan, seat, 1.6, false, 0, 0, eye).position.y,
    seat.y + eye,
  );
  const low = visibility(plan, seat, undefined, seatedEye(100));
  const high = visibility(plan, seat, undefined, seatedEye(225));
  assert.ok(low > high);
  assert.equal(visibility(plan, seat), original);
});

test("Só um espectador à frente bloqueia a vista e a estatura altera a linha de visão", () => {
  const plan = makePlan({ stage: "top", sectors: [{ rows: 30, columns: 5 }] }),
    seats = makeSeats(plan);
  const scene = (occupied, cm = 150, mode = "occupied") =>
    audience(plan, seats, 72, (i) => occupied.includes(i), mode, seatedEye(cm));
  assert.deepEqual(scene([72]), { people: [], impact: "empty" });
  assert.equal(scene([77]).impact, "empty");
  const front = scene([67, 72]);
  assert.deepEqual(
    front.people.map((s) => s.i),
    [67],
  );
  assert.equal(front.impact, "center");
  assert.equal(scene([67], 220).impact, "clear");
  assert.deepEqual(scene([67], 220).people, front.people);
  assert.equal(scene([], 150, "full").people.length, 149);
  assert.equal(scene([67], 150, "none").people.length, 0);
  const mesh = builder();
  drawAudience(mesh, front.people);
  assert.ok(mesh.data.length > 100 && mesh.data.every(Number.isFinite));
  const pixels = createCanvas(250, 150);
  const ctx = pixels.getContext("2d");
  const image = (cm) => {
    software(
      ctx,
      Float32Array.from(mesh.data),
      projection(
        arenaCamera(plan, seats[72], 250 / 150, false, 0, 0, seatedEye(cm)),
      ),
    );
    return ctx.getImageData(125, 75, 1, 1).data;
  };
  assert.notDeepEqual(image(150), image(220));
});
