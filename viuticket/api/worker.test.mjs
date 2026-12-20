import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { emulate } from "../scripts/emulator.mjs";
import { seats, blocked } from "../functions/catalog.js";

let mf;
const origin = "https://vibra-example.web.app";
const alice = crypto.randomUUID(),
  bob = crypto.randomUUID();
before(async () => {
  mf = await emulate({ origins: [origin] });
});
after(async () => {
  await mf?.dispose();
});
function api(path, token, body) {
  return mf.dispatchFetch("https://worker.test/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
const order = (...numbers) => ({
  id: crypto.randomUUID(),
  show: 0,
  items: numbers.map((seat) => ({ seat, rate: 0.5 })),
});
test("R2 fornece a planta e a foto, sem expor outros objetos", async () => {
  const layout = await api("layout");
  assert.equal(layout.headers.get("Access-Control-Allow-Origin"), origin);
  assert.deepEqual(await layout.json(), seats);
  assert.deepEqual(
    Buffer.from(await (await api("stage")).arrayBuffer()),
    await readFile("show.jpg"),
  );
  assert.equal((await api("outro")).status, 404);
});
test("Origem, sessão, tipo de ingresso e assento são validados", async () => {
  assert.equal(
    (
      await mf.dispatchFetch("https://worker.test/api/orders", {
        headers: { Origin: "https://outro.test" },
      })
    ).status,
    403,
  );
  assert.equal((await api("orders")).status, 401);
  for (const payload of [
    order(109, 109),
    order(-1),
    order(240),
    order(seats.find((s) => blocked(0, s.i)).i),
    { ...order(109), items: [{ seat: 109, rate: 0 }] },
    order(),
  ]) {
    assert.equal((await api("orders", bob, payload)).status, 400);
  }
});
test("D1 impede duplicação concorrente e desfaz o pedido inteiro em caso de conflito", async () => {
  const a = order(109),
    b = order(109);
  a.total = b.total = 0.01;
  const responses = await Promise.all([
    api("orders", alice, a),
    api("orders", bob, b),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
  const won = responses[0].status === 201;
  const winner = won ? alice : bob,
    other = won ? bob : alice;
  const receipt = await responses[won ? 0 : 1].json();
  assert.equal(receipt.total, 120);
  assert.deepEqual(
    await (await api("orders", winner, won ? a : b)).json(),
    receipt,
  );
  assert.equal((await api("orders", other, order(110, 109))).status, 409);
  assert.deepEqual(await (await api("orders", other)).json(), []);
  assert.deepEqual(await (await api("orders", winner)).json(), [receipt]);
  assert.deepEqual(await (await api("availability")).json(), [
    { seat: 109, show: 0 },
  ]);
  assert.equal(
    (await api("orders", other, { ...order(109), show: 1 })).status,
    201,
  );
  const db = await mf.getD1Database("DB");
  await db.prepare("UPDATE seat_holds SET expires_at=0 WHERE event_id=0").run();
  assert.equal((await api("orders", other, order(109))).status, 201);
});
