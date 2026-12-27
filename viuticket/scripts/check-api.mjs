import assert from "node:assert/strict";
import { checkPanel } from "./check-panel.mjs";
import { readFile } from "node:fs/promises";
import { seats } from "../functions/catalog.js";
import { initializeApp, deleteApp } from "firebase/app";
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signOut,
} from "firebase/auth";

assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8086");
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
const docs =
  "http://127.0.0.1:8086/v1/projects/demo-viuticket/databases/(default)/documents";
const origin = "http://127.0.0.1:5010";
function api(route, token, body) {
  return fetch(origin + "/api/" + route, {
    headers: {
      Origin: origin,
      ...(token && { Authorization: "Bearer " + token }),
      ...(body && { "Content-Type": "application/json" }),
    },
    method: body ? "POST" : "GET",
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  });
}
assert.equal((await fetch(origin)).status, 200);
const layout = await api("layout");
assert.equal(layout.status, 200);
assert.deepEqual(await layout.json(), seats);
assert.deepEqual(
  Buffer.from(await (await api("stage")).arrayBuffer()),
  await readFile("show.jpg"),
);
assert.equal((await api("orders")).status, 401);
assert.equal(
  (
    await fetch(origin + "/api/orders", {
      headers: { Origin: "https://example.org" },
    })
  ).status,
  403,
);
const sessions = [crypto.randomUUID(), crypto.randomUUID()];
const orders = sessions.map(() => ({
  id: crypto.randomUUID(),
  show: 0,
  items: [{ seat: 109, rate: 0.5 }],
  total: 0.01,
}));
assert.equal(
  (await api("orders", sessions[0], { ...orders[0], items: [] })).status,
  400,
);
const result = await Promise.all(
  sessions.map((token, i) => api("orders", token, orders[i])),
);
assert.deepEqual(result.map((r) => r.status).sort(), [201, 409]);
const winner = result.findIndex((r) => r.status === 201);
const receipt = await result[winner].json();
assert.equal(receipt.total, 120);
assert.deepEqual(
  await (await api("orders", sessions[winner], orders[winner])).json(),
  receipt,
);
assert.deepEqual(await (await api("orders", sessions[winner])).json(), [
  receipt,
]);
assert.deepEqual(await (await api("orders", sessions[1 - winner])).json(), []);
const availability = await api("availability");
assert.match(availability.headers.get("Cache-Control"), /no-store/);
assert.deepEqual(await availability.json(), [{ show: 0, seat: 109 }]);
for (const method of ["GET", "PATCH", "DELETE"]) {
  const res = await fetch(docs + "/events/0", {
    method,
    headers: { "Content-Type": "application/json" },
    body: method === "PATCH" ? JSON.stringify({ fields: {} }) : undefined,
  });
  assert.equal(res.status, 403, "Acesso direto ao banco: " + method);
}
assert.equal((await fetch(docs + "/events")).status, 403);
const other = sessions[1 - winner];
const book = (token, show, ...ids) =>
  api("orders", token, {
    id: crypto.randomUUID(),
    show,
    items: ids.map((seat) => ({ seat, rate: 1 })),
  });
assert.equal((await book(other, 0, 110, 109)).status, 409);
assert.deepEqual(await (await api("availability")).json(), [
  { show: 0, seat: 109 },
]);
assert.equal((await book(other, 1, 109)).status, 201);
assert.equal(
  (
    await api("orders", sessions[winner], {
      ...orders[winner],
      items: [{ seat: 110, rate: 1 }],
    })
  ).status,
  409,
);

// Admin local apenas no emulador. Antecipe a expiração sem esperar 15 minutos.
const admin = {
  Authorization: "Bearer owner",
  "Content-Type": "application/json",
};
const event = await (
  await fetch(docs + "/events/0", { headers: admin })
).json();
assert.equal(
  Number(event.fields.holds.mapValue.fields["109"].integerValue) -
    receipt.createdAt,
  15 * 60000,
);
event.fields.holds.mapValue.fields["109"].integerValue = "0";
const expire = await fetch(docs + "/events/0", {
  method: "PATCH",
  headers: admin,
  body: JSON.stringify({ fields: event.fields }),
});
assert.equal(expire.status, 200);
assert.deepEqual(await (await api("availability")).json(), [
  { show: 1, seat: 109 },
]);
assert.equal((await book(other, 0, 109)).status, 201);
assert.deepEqual(await (await api("orders", sessions[winner])).json(), [
  receipt,
]);
console.log(
  "Hosting, Functions, Firestore, regras, concorrência e expiração verificados.",
);

// Dois dispositivos independentes e uma segunda conta no Auth Emulator.
const devices = ["computador", "celular", "outra-conta"].map((name) => {
  const app = initializeApp(
    { projectId: "demo-viuticket", apiKey: "demo-key" },
    name,
  );
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  return auth;
});
async function login(auth, sub) {
  const credential = GoogleAuthProvider.credential(
    JSON.stringify({ sub, email: sub + "@example.com", email_verified: true }),
  );
  const result = await signInWithCredential(auth, credential);
  return result.user.getIdToken();
}
try {
  const [pc, phone, otherUser] = await Promise.all([
    login(devices[0], "cliente"),
    login(devices[1], "cliente"),
    login(devices[2], "outra"),
  ]);
  assert.equal(devices[0].currentUser.uid, devices[1].currentUser.uid);
  assert.notEqual(devices[0].currentUser.uid, devices[2].currentUser.uid);
  for (const token of [undefined, sessions[0], "invalido"]) {
    assert.equal((await api("profile", token)).status, 401);
    assert.equal((await api("profile", token, { heightCm: 170 })).status, 401);
  }
  const readHeight = async (token) => {
    const res = await api("profile", token);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("Cache-Control"), /no-store/);
    return res.json();
  };
  assert.deepEqual(await readHeight(pc), { heightCm: null });
  for (const input of [
    {},
    { heightCm: 89 },
    { heightCm: 241 },
    { heightCm: 170.5 },
    { heightCm: "170" },
    { heightCm: 165, owner: "outra" },
  ])
    assert.equal((await api("profile", pc, input)).status, 400);
  assert.equal((await api("profile", pc, { heightCm: 154 })).status, 200);
  assert.deepEqual(await readHeight(phone), { heightCm: 154 });
  assert.deepEqual(await readHeight(otherUser), { heightCm: null });
  assert.equal((await api("profile", phone, { heightCm: null })).status, 200);
  assert.deepEqual(await readHeight(pc), { heightCm: null });
  console.log(
    "Altura opcional privada, sincronizada entre dispositivos e removível.",
  );
  assert.equal((await api("orders", "invalido")).status, 401);
  const saved = await book(pc, 2, 110);
  assert.equal(saved.status, 201, "A reserva com login Google deve funcionar");
  const loggedReceipt = await saved.json();
  const history = async (token) => {
    const res = await api("orders", token);
    assert.equal(res.status, 200);
    return res.json();
  };
  assert.deepEqual(await history(phone), [loggedReceipt]);
  assert.deepEqual(await history(otherUser), []);
  assert.equal((await book(otherUser, 2, 110)).status, 409);
  const session = sessions[winner];
  assert.equal((await api("orders/import", other, { session })).status, 403);
  assert.equal(
    (await api("orders/import", phone, { session: "bad" })).status,
    400,
  );
  assert.deepEqual(await history(session), [receipt]);
  const before = await (await api("availability")).json();
  const transfer = { session, ids: [receipt.id] };
  assert.equal(
    (await api("orders/import", phone, { session, ids: [crypto.randomUUID()] }))
      .status,
    409,
  );
  const move = await api("orders/import", phone, transfer);
  assert.equal(move.status, 200);
  assert.deepEqual(await move.json(), { imported: 1 });
  assert.deepEqual(await history(session), []);
  assert.deepEqual(
    await (await api("orders/import", otherUser, transfer)).json(),
    { imported: 0 },
  );
  assert.deepEqual(await history(otherUser), []);
  assert.deepEqual(await (await api("availability")).json(), before);
  await signOut(devices[0]);
  assert.equal(devices[0].currentUser, null);
  assert.deepEqual(await history(await login(devices[0], "cliente")), [
    loggedReceipt,
    receipt,
  ]);
  const direct = await fetch(docs + "/events/2", {
    headers: { Authorization: "Bearer " + pc },
  });
  assert.equal(direct.status, 403);
  // O catálogo usa a mesma identidade Google, sem conceder acesso a visitantes.
  const manager = await login(devices[2], "gestor");
  assert.equal((await api("admin/events")).status, 401);
  for (const token of [pc, sessions[0]]) {
    assert.equal((await api("admin/events", token, {})).status, 403);
    assert.equal((await api("admin/reservations", token)).status, 403);
  }
  const defaults = await (await api("catalog")).json();
  assert.equal(defaults.length, 3);
  const draft = {
    ...defaults[0],
    id: null,
    title: "São Paulo & Jazz",
    published: false,
    sectors: [
      { name: "Pista", end: 6, cents: 12345 },
      { name: "Superior", end: 12, cents: 6500 },
    ],
  };
  const save = (body) => api("admin/events", manager, body);
  assert.equal(
    (await save({ ...draft, sectors: [draft.sectors[0]] })).status,
    400,
  );
  assert.equal((await save({ ...draft, title: "<img>" })).status, 400);
  assert.equal((await save({ ...draft, published: true })).status, 400);
  const jpeg = await readFile("shows/aurora.jpg");
  const created = await save({
    ...draft,
    images: { cover: jpeg.toString("base64") },
  });
  assert.equal(created.status, 201);
  const show = await created.json();
  assert.equal(show.id, 3);
  assert.equal((await api("art/3/cover")).status, 404);
  assert.equal((await api("admin/art/3/cover", manager)).status, 200);
  assert.equal((await (await api("catalog")).json()).length, 3);
  const publish = await save({ ...show, published: true });
  assert.equal(publish.status, 200);
  assert.equal((await save(show)).status, 409);
  const live = await publish.json();
  assert.equal((await (await api("catalog")).json()).at(-1).title, show.title);
  assert.deepEqual(
    Buffer.from(await (await api("art/3/cover")).arrayBuffer()),
    jpeg,
  );
  const request = {
    ...orders[0],
    id: crypto.randomUUID(),
    show: 3,
    revision: live.revision,
    items: [
      { seat: 2, rate: 0.5 },
      { seat: 239, rate: 1 },
    ],
  };
  const bookShow = (body) => api("orders", pc, body);
  assert.equal((await bookShow({ ...request, revision: 1 })).status, 412);
  const sale = await bookShow(request);
  assert.equal(sale.status, 201);
  const ticket = await sale.json();
  assert.equal(ticket.total, 126.73);
  assert.equal((await (await api("availability/3")).json()).length, 2);
  const report = await api("admin/reservations", manager);
  assert.equal(report.status, 200);
  const rows = await report.json();
  assert.ok(rows.length > 1 && rows.some((o) => o.id === ticket.id));
  assert.ok(rows.every((o) => !o.owner && !o.email));
  assert.equal(
    (await save({ ...live, title: "Outro nome", published: false })).status,
    200,
  );
  assert.equal(
    (await bookShow({ ...request, id: crypto.randomUUID() })).status,
    412,
  );
  assert.deepEqual(await (await bookShow(request)).json(), ticket);
  assert.equal(
    (await history(pc)).find((o) => o.id === ticket.id).event.title,
    show.title,
  );
  console.log(
    "Admin, imagens, preços por setor, revisão, publicação e reservas verificados.",
  );
  const large = await save({
    ...draft,
    title: "Arena dos quatro lados",
    stage: "center",
    published: true,
    images: { cover: jpeg.toString("base64") },
    sectors: ["bottom", "left", "top", "right"].map((side, index) => ({
      name: "Arquibancada " + (index + 1),
      side,
      rows: 100,
      columns: 400,
      cents: 1000 * (index + 1),
    })),
  });
  assert.equal(large.status, 201);
  const arena = await large.json();
  assert.equal(arena.id, 4);
  assert.equal(arena.stage, "center");
  assert.deepEqual(
    (await (await api("catalog")).json()).find((e) => e.id === 4),
    arena,
  );
  const payload = (...ids) => ({
    id: crypto.randomUUID(),
    show: 4,
    revision: arena.revision,
    items: ids.map((seat) => ({ seat, rate: 1 })),
  });
  for (const seat of [-1, 160000, 1.5])
    assert.equal((await bookShow(payload(seat))).status, 400);
  const multi = payload(120123, 2047, 2048, 80123);
  const saleLarge = await bookShow(multi);
  assert.equal(saleLarge.status, 201);
  const largeReceipt = await saleLarge.json();
  assert.equal(largeReceipt.total, 90);
  assert.deepEqual(await (await bookShow(multi)).json(), largeReceipt);
  const conflict = await bookShow(payload(45, 120123));
  assert.equal(conflict.status, 409);
  const occupied = async () =>
    (await (await api("availability/4")).json())
      .map((t) => t.seat)
      .sort((a, b) => a - b);
  assert.deepEqual(await occupied(), [2047, 2048, 80123, 120123]);
  const compact = await (await api("availability/4/compact")).json();
  const bytes = Buffer.from(compact.bits, "base64");
  assert.equal(bytes.length, Math.floor(120123 / 8) + 1);
  for (const seat of [2047, 2048, 80123, 120123])
    assert.ok(bytes[seat >> 3] & (1 << (seat & 7)));
  const simultaneous = await Promise.all([
    bookShow(payload(123456)),
    api("orders", otherUser, payload(123456)),
  ]);
  assert.deepEqual(simultaneous.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await save({ ...arena, stage: "left" })).status, 409);
  const resize = structuredClone(arena);
  resize.sectors[0].rows--;
  assert.equal((await save(resize)).status, 409);
  const planDraft = await save({
    ...draft,
    title: "Teatro com planta",
    images: { cover: jpeg.toString("base64") },
  });
  assert.equal(planDraft.status, 201);
  assert.equal((await planDraft.json()).id, 5);
  await checkPanel(origin, manager, pc, arena);
  const custom = (await (await api("catalog")).json()).find((e) => e.id === 5);
  assert.equal(custom.drawing.areas[1].corners[0].x, 80);
  assert.equal(custom.drawing.areas[1].elevation, 2);
  assert.equal(custom.drawing.obstacles[0].height, 6);
  assert.equal(custom.drawing.deck, 1.5);
  assert.equal(custom.drawing.obstacles[1].x, 400);
  const malformed = structuredClone(custom);
  malformed.drawing.obstacles[0].height = -3;
  assert.equal((await save(malformed)).status, 400);
  const relocated = structuredClone(custom);
  relocated.drawing.obstacles[1].x = 350;
  assert.equal((await save(relocated)).status, 409);
  assert.ok(!JSON.stringify(custom).includes("/9j/"));
  assert.equal((await api("art/5/plan")).status, 404);
  assert.equal((await api("admin/art/5/plan", pc)).status, 403);
  const image = await api("admin/art/5/plan", manager);
  assert.equal(image.status, 200);
  assert.match(image.headers.get("cache-control"), /no-store/);
  const duplicate = structuredClone(custom);
  duplicate.drawing.areas[0].corners = duplicate.drawing.stage;
  assert.equal((await save(duplicate)).status, 400);
  const sold = await bookShow({
    ...payload(239),
    show: 5,
    revision: custom.revision,
  });
  assert.equal(sold.status, 201);
  assert.deepEqual((await sold.json()).event.drawing, custom.drawing);
  const moved = structuredClone(custom);
  moved.drawing.stage[0].x -= 5;
  assert.equal((await save(moved)).status, 409);
  assert.equal((await save({ ...custom, drawing: null })).status, 409);
  assert.equal(
    (await save({ ...custom, title: "Teatro atualizado" })).status,
    200,
  );
  console.log(
    "Planta privada, marcações, reabertura, 3D, reservas e proteção de alterações verificados.",
  );
  assert.deepEqual(
    await occupied(),
    [2047, 2048, 80123, 120123, 123456, 159999],
  );
  console.log(
    "Arena com 160.000 lugares, conflitos entre blocos e alteração de planta verificados.",
  );
  console.log(
    "Login Google em dois dispositivos, isolamento, importação e saída verificados no emulador.",
  );
} finally {
  await Promise.all(devices.map((a) => deleteApp(a.app)));
}
